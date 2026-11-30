import type { MatchWeightKey, MatchWeights } from '@shared/api.interface';
import { DEFAULT_MATCH_WEIGHTS } from '@shared/api.interface';

export const maskName = (name?: string | null) => {
  if (!name) return '';
  if (name.length <= 1) return name;
  return `${name[0]}${'*'.repeat(Math.min(name.length - 1, 2))}`;
};

export const maskPhone = (phone?: string | null) => {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return '****';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
};

export const maskEmail = (email?: string | null) => {
  if (!email) return '';
  const [local, domain] = email.split('@');
  if (!domain) return '****';
  const head = local.slice(0, 1) || '*';
  return `${head}***@${domain}`;
};

export const maskAddress = (province?: string | null, city?: string | null, detail?: string | null) => {
  const base = [province, city].filter(Boolean).join(' ');
  if (detail) return `${base} ${'*'.repeat(Math.min(detail.length, 6))}`.trim();
  return base || '';
};

export const maskCandidate = (row: Record<string, unknown>) => {
  if (!row) return row;
  return {
    ...row,
    name: maskName(row.name as string),
    phone: maskPhone(row.phone as string),
    email: maskEmail(row.email as string),
    address_detail: row.address_detail ? '****' : null,
  };
};

const SENSITIVE_KEYS = ['phone', 'email', 'address_detail', 'password', 'token', 'access_token', 'confirm_token'];

/** 审计前后摘要：只保留变更字段，敏感值脱敏 */
export const sanitizeSummary = (value: unknown): unknown => {
  if (value == null) return null;
  if (Array.isArray(value)) return value.map(sanitizeSummary);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.some((k) => key.toLowerCase().includes(k)) && val) {
        out[key] = '***';
      } else if (typeof val === 'object') {
        out[key] = sanitizeSummary(val);
      } else {
        out[key] = val;
      }
    }
    return out;
  }
  return value;
};

export const diffSummary = (
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
) => {
  if (!before || !after) {
    return { before: sanitizeSummary(before), after: sanitizeSummary(after) };
  }
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changedBefore[key] = before[key];
      changedAfter[key] = after[key];
    }
  }
  return { before: sanitizeSummary(changedBefore), after: sanitizeSummary(changedAfter) };
};

const EDU_SCORE: Record<string, number> = {
  初中及以下: 0.2,
  高中中专: 0.35,
  '高中/中专': 0.4,
  大专: 0.55,
  本科: 0.75,
  硕士: 0.92,
  博士: 1,
};

const EDU_RANK: Record<string, number> = {
  初中及以下: 1,
  '高中/中专': 2,
  大专: 3,
  本科: 4,
  硕士: 5,
  博士: 6,
};

export const educationScore = (level?: string | null) => (level ? EDU_SCORE[level] ?? 0.5 : 0.4);

export interface MatchInput {
  candidate: {
    skill_ids?: string[] | null;
    education_level?: string | null;
    work_experiences?: unknown[] | null;
    expected_salary_min?: number | null;
    expected_salary_max?: number | null;
    city?: string | null;
  };
  job: {
    salary_min?: number | null;
    salary_max?: number | null;
    location?: string | null;
  };
  jobSkillIds: string[];
  weights?: MatchWeights;
}

export const computeMatch = ({ candidate, job, jobSkillIds, weights }: MatchInput) => {
  const w = weights || DEFAULT_MATCH_WEIGHTS;
  const skillIds = (candidate.skill_ids || []).filter(Boolean);
  const hit = jobSkillIds.filter((id) => skillIds.includes(id)).length;
  const skillRatio = jobSkillIds.length ? hit / jobSkillIds.length : 0.5;

  const expCount = Array.isArray(candidate.work_experiences) ? candidate.work_experiences.length : 0;
  const expRatio = expCount >= 2 ? 1 : expCount === 1 ? 0.65 : 0.3;

  const eduRatio = educationScore(candidate.education_level);

  let salaryRatio = 0.7;
  if (job.salary_max && candidate.expected_salary_min) {
    salaryRatio = candidate.expected_salary_min <= job.salary_max ? 1 : 0.35;
  } else if (candidate.expected_salary_min && candidate.expected_salary_max) {
    salaryRatio = 0.8;
  }

  const jobCity = (job.location || '').split(/[ /-]/)[0];
  const locationRatio = candidate.city && jobCity
    ? candidate.city.includes(jobCity) || jobCity.includes(candidate.city)
      ? 1
      : 0.5
    : 0.6;

  const breakdown: Record<MatchWeightKey, { ratio: number; weight: number; score: number }> = {
    skills: { ratio: skillRatio, weight: w.skills, score: Math.round(skillRatio * w.skills) },
    experience: { ratio: expRatio, weight: w.experience, score: Math.round(expRatio * w.experience) },
    education: { ratio: eduRatio, weight: w.education, score: Math.round(eduRatio * w.education) },
    salary: { ratio: salaryRatio, weight: w.salary, score: Math.round(salaryRatio * w.salary) },
    location: { ratio: locationRatio, weight: w.location, score: Math.round(locationRatio * w.location) },
  };

  const total = Object.values(breakdown).reduce((sum, item) => sum + item.score, 0);
  return { total: Math.max(0, Math.min(100, total)), breakdown };
};

export const educationMeets = (candidate: string | null | undefined, required: string | null | undefined) => {
  if (!required) return true;
  return (EDU_RANK[candidate || ''] || 0) >= (EDU_RANK[required] || 0);
};
