import { Injectable } from '@nestjs/common';
import { MysqlService } from '../../database/mysql.service';
import { SettingsService } from './settings.service';
import { computeMatch } from '../utils/mask';

interface CandidateRow {
  id: string;
  skill_ids: unknown;
  education_level: string | null;
  work_experiences: unknown;
  expected_salary_min: number | null;
  expected_salary_max: number | null;
  city: string | null;
}

interface JobRow {
  id: string;
  salary_min: number | null;
  salary_max: number | null;
  location: string | null;
}

const parseJsonArray = <T>(value: unknown): T[] => {
  if (!value) return [];
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

@Injectable()
export class MatchScoreService {
  constructor(
    private readonly db: MysqlService,
    private readonly settings: SettingsService,
  ) {}

  async jobSkillIds(jobId: string): Promise<string[]> {
    const rows = await this.db.query<{ skill_id: string }>(`SELECT skill_id FROM job_skills WHERE job_id = ?`, [jobId]);
    return rows.map((r) => r.skill_id);
  }

  async computeForApplication(applicationId: string, weightsOverride?: Record<string, number>) {
    const row = await this.db.queryOne<{
      application_id: string;
      candidate_id: string;
      job_id: string;
    }>(`SELECT id AS application_id, candidate_id, job_id FROM applications WHERE id = ? LIMIT 1`, [applicationId]);
    if (!row) return null;

    const candidate = await this.db.queryOne<CandidateRow>(
      `SELECT id, skill_ids, education_level, work_experiences, expected_salary_min, expected_salary_max, city
         FROM candidates WHERE id = ? LIMIT 1`,
      [row.candidate_id],
    );
    const job = await this.db.queryOne<JobRow>(
      `SELECT id, salary_min, salary_max, location FROM jobs WHERE id = ? LIMIT 1`,
      [row.job_id],
    );
    if (!candidate || !job) return null;

    const weights = (weightsOverride as never) || (await this.settings.getMatchWeights());
    const result = computeMatch({
      candidate: {
        skill_ids: parseJsonArray<string>(candidate.skill_ids),
        education_level: candidate.education_level,
        work_experiences: parseJsonArray<unknown>(candidate.work_experiences),
        expected_salary_min: candidate.expected_salary_min,
        expected_salary_max: candidate.expected_salary_max,
        city: candidate.city,
      },
      job,
      jobSkillIds: await this.jobSkillIds(job.id),
      weights,
    });
    await this.db.execute(`UPDATE applications SET match_score = ? WHERE id = ?`, [result.total, applicationId]);
    return result;
  }

  async breakdown(applicationId: string) {
    const row = await this.db.queryOne<{
      candidate_id: string;
      job_id: string;
      expected_salary_min: number | null;
      expected_salary_max: number | null;
      skill_ids: unknown;
      education_level: string | null;
      work_experiences: unknown;
      city: string | null;
      salary_min: number | null;
      salary_max: number | null;
      location: string | null;
    }>(
      `SELECT a.candidate_id, a.job_id,
              c.expected_salary_min, c.expected_salary_max, c.skill_ids, c.education_level,
              c.work_experiences, c.city,
              j.salary_min, j.salary_max, j.location
         FROM applications a
         JOIN candidates c ON c.id = a.candidate_id
         JOIN jobs j ON j.id = a.job_id
        WHERE a.id = ? LIMIT 1`,
      [applicationId],
    );
    if (!row) return null;
    const weights = await this.settings.getMatchWeights();
    const result = computeMatch({
      candidate: {
        skill_ids: parseJsonArray<string>(row.skill_ids),
        education_level: row.education_level,
        work_experiences: parseJsonArray<unknown>(row.work_experiences),
        expected_salary_min: row.expected_salary_min,
        expected_salary_max: row.expected_salary_max,
        city: row.city,
      },
      job: { salary_min: row.salary_min, salary_max: row.salary_max, location: row.location },
      jobSkillIds: await this.jobSkillIds(row.job_id),
      weights,
    });
    return { ...result, weights };
  }

  async recomputeForJob(jobId: string) {
    const apps = await this.db.query<{ id: string }>(`SELECT id FROM applications WHERE job_id = ?`, [jobId]);
    for (const app of apps) {
      await this.computeForApplication(app.id);
    }
    return apps.length;
  }

  async recomputeAll(weights?: Record<string, number>) {
    const apps = await this.db.query<{ id: string }>(`SELECT id FROM applications`);
    const effective = weights || (await this.settings.getMatchWeights());
    for (const app of apps) {
      await this.computeForApplication(app.id, effective as unknown as Record<string, number>);
    }
    return apps.length;
  }
}
