import type { MatchWeightKey, MatchWeights } from '@shared/api.interface';
import { DEFAULT_MATCH_WEIGHTS } from '@shared/api.interface';

export const maskName = (name?: string | null) => {
  if (!name) return '';
  if (name.length <= 1) return name;
  return `${name[0]}${'*'.repeat(Math.min(name.length - 1, 2))}`;
};
export const maskPhone = (phone?: string | null) => {
  if (!phone) return '';
  const d = phone.replace(/\D/g, '');
  return d.length < 7 ? '****' : `${d.slice(0, 3)}****${d.slice(-4)}`;
};
export const maskEmail = (email?: string | null) => {
  if (!email) return '';
  const [local, domain] = email.split('@');
  if (!domain) return '****';
  return `${local.slice(0, 1) || '*'}***@${domain}`;
};
export const maskAddress = (province?: string | null, city?: string | null, detail?: string | null) => {
  const base = [province, city].filter(Boolean).join(' ');
  return detail ? `${base} ${'*'.repeat(Math.min(detail.length, 6))}`.trim() : base;
};

const SENSITIVE = ['phone', 'email', 'address_detail', 'password', 'token', 'access_token', 'confirm_token'];
export const sanitizeSummary = (value: unknown): unknown => {
  if (value == null) return null;
  if (Array.isArray(value)) return value.map(sanitizeSummary);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE.some((s) => k.toLowerCase().includes(s)) && v) out[k] = '***';
      else if (typeof v === 'object') out[k] = sanitizeSummary(v);
      else out[k] = v;
    }
    return out;
  }
  return value;
};

const EDU_SCORE: Record<string, number> = {
  初中及以下: 0.2, '高中/中专': 0.4, 大专: 0.55, 本科: 0.75, 硕士: 0.92, 博士: 1,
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
  job: { salary_min?: number | null; salary_max?: number | null; location?: string | null };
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
  if (job.salary_max && candidate.expected_salary_min) salaryRatio = candidate.expected_salary_min <= job.salary_max ? 1 : 0.35;
  const jobCity = (job.location || '').split(/[ /-]/)[0];
  const locationRatio = candidate.city && jobCity
    ? candidate.city.includes(jobCity) || jobCity.includes(candidate.city) ? 1 : 0.5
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
