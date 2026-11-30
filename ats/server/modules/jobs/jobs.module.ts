import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { JOB_STATUSES } from '@shared/api.interface';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { MatchScoreService } from '../../common/services/match-score.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';

interface JobBody {
  title?: string;
  categoryId?: string | null;
  companyId?: string;
  location?: string;
  description?: string;
  requirements?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  headcount?: number;
  status?: string;
  skillIds?: string[];
}

@Injectable()
export class JobsService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly matchScore: MatchScoreService,
  ) {}

  async list(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.keyword) {
      where.push('(j.title LIKE ? OR c.name LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`);
    }
    if (query.companyId) {
      where.push('j.company_id = ?');
      params.push(query.companyId);
    }
    if (query.categoryId) {
      where.push('j.category_id = ?');
      params.push(query.categoryId);
    }
    if (query.status) {
      where.push('j.status = ?');
      params.push(query.status);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM jobs j JOIN companies c ON c.id = j.company_id WHERE ${whereSql}`,
      params,
    );
    const items = await this.db.query(
      `SELECT j.*, c.name AS company_name, cat.name AS category_name,
              (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) AS apply_count,
              (SELECT GROUP_CONCAT(s.name ORDER BY s.name SEPARATOR '、')
                 FROM job_skills js JOIN skills s ON s.id = js.skill_id
                WHERE js.job_id = j.id) AS skill_names
         FROM jobs j
         JOIN companies c ON c.id = j.company_id
         LEFT JOIN job_categories cat ON cat.id = j.category_id
        WHERE ${whereSql}
        ORDER BY j.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async get(id: string) {
    const job = await this.db.queryOne<Record<string, unknown>>(
      `SELECT j.*, c.name AS company_name, cat.name AS category_name
         FROM jobs j
         JOIN companies c ON c.id = j.company_id
         LEFT JOIN job_categories cat ON cat.id = j.category_id
        WHERE j.id = ? LIMIT 1`,
      [id],
    );
    if (!job) throw new BadRequestException('职位不存在');
    const skills = await this.db.query<{ id: string; name: string }>(
      `SELECT s.id, s.name FROM job_skills js JOIN skills s ON s.id = js.skill_id WHERE js.job_id = ? ORDER BY s.name`,
      [id],
    );
    return { ...job, skills, skillIds: skills.map((s) => s.id) };
  }

  private validate(body: JobBody) {
    if (body.salaryMin != null && body.salaryMax != null && Number(body.salaryMin) > Number(body.salaryMax)) {
      throw new BadRequestException('最低薪资不能高于最高薪资');
    }
    if (body.status && !(JOB_STATUSES as readonly string[]).includes(body.status)) {
      throw new BadRequestException('非法职位状态');
    }
  }

  private async syncSkills(jobId: string, skillIds: string[]) {
    await this.db.execute(`DELETE FROM job_skills WHERE job_id = ?`, [jobId]);
    for (const skillId of [...new Set(skillIds)].filter(Boolean)) {
      await this.db.execute(`INSERT IGNORE INTO job_skills (job_id, skill_id) VALUES (?, ?)`, [jobId, skillId]);
    }
  }

  async create(body: JobBody, req: Request) {
    if (!body.title?.trim()) throw new BadRequestException('职位名称必填');
    if (!body.companyId) throw new BadRequestException('所属公司必填');
    this.validate(body);
    const company = await this.db.queryOne(`SELECT id FROM companies WHERE id = ?`, [body.companyId]);
    if (!company) throw new BadRequestException('公司不存在');
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO jobs (id, title, category_id, company_id, location, description, requirements,
                         salary_min, salary_max, headcount, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        body.title.trim(),
        body.categoryId || null,
        body.companyId,
        body.location || null,
        body.description || null,
        body.requirements || null,
        body.salaryMin ?? null,
        body.salaryMax ?? null,
        Number(body.headcount) || 1,
        body.status || 'draft',
        req.authz?.platformUserId || null,
        req.authz?.platformUserId || null,
      ],
    );
    if (body.skillIds?.length) await this.syncSkills(id, body.skillIds);
    await this.audit.record(
      { action: 'create', module: 'jobs', objectType: 'job', objectId: id, after: { ...body } },
      req,
    );
    return { id };
  }

  async update(id: string, body: JobBody, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM jobs WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('职位不存在');
    this.validate(body);
    await this.db.execute(
      `UPDATE jobs SET title = ?, category_id = ?, company_id = ?, location = ?, description = ?, requirements = ?,
              salary_min = ?, salary_max = ?, headcount = ?, status = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [
        body.title ?? before.title,
        body.categoryId === undefined ? before.category_id : body.categoryId || null,
        body.companyId ?? before.company_id,
        body.location ?? before.location,
        body.description ?? before.description,
        body.requirements ?? before.requirements,
        body.salaryMin === undefined ? before.salary_min : body.salaryMin,
        body.salaryMax === undefined ? before.salary_max : body.salaryMax,
        body.headcount ?? before.headcount,
        body.status ?? before.status,
        req.authz?.platformUserId || null,
        id,
      ],
    );
    if (body.skillIds) {
      await this.syncSkills(id, body.skillIds);
      await this.matchScore.recomputeForJob(id);
    }
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM jobs WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'jobs', objectType: 'job', objectId: id, before, after }, req);
    return { ok: true };
  }

  async remove(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM jobs WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('职位不存在');
    const apps = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM applications WHERE job_id = ?`,
      [id],
    );
    if (Number(apps?.total || 0) > 0) throw new BadRequestException('该职位已有投递，禁止删除，可改为关闭');
    await this.db.execute(`DELETE FROM job_skills WHERE job_id = ?`, [id]);
    await this.db.execute(`DELETE FROM jobs WHERE id = ?`, [id]);
    await this.audit.record({ action: 'delete', module: 'jobs', objectType: 'job', objectId: id, before }, req);
    return { ok: true };
  }
}

@Controller('api/admin/jobs')
export class JobsController {
  constructor(private readonly service: JobsService) {}

  @Get()
  @RequirePermissions('job.manage')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Get(':id')
  @RequirePermissions('job.manage')
  get(@Param('id') id: string) {
    return this.service.get(id);
  }

  @Post()
  @RequirePermissions('job.manage')
  create(@Body() body: JobBody, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Patch(':id')
  @RequirePermissions('job.manage')
  update(@Param('id') id: string, @Body() body: JobBody, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Delete(':id')
  @RequirePermissions('job.manage')
  remove(@Param('id') id: string, @Req() req: Request) {
    return this.service.remove(id, req);
  }
}

@Module({
  controllers: [JobsController],
  providers: [JobsService],
})
export class JobsModule {}
