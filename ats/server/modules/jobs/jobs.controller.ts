import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { MatchScoreService } from '../../common/services/match-score.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { JOB_STATUSES } from '@shared/api.interface';
import { actorOf } from '../shared/ats.util';

@Controller('api/admin/jobs')
@RequirePermissions('job.manage')
export class JobsController {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly match: MatchScoreService,
  ) {}

  @Get()
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.keyword) {
      clauses.push('(j.title LIKE ? OR c.name LIKE ? OR j.location LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    if (query.status) { clauses.push('j.status = ?'); params.push(query.status); }
    if (query.companyId) { clauses.push('j.company_id = ?'); params.push(query.companyId); }
    if (query.categoryId) { clauses.push('j.category_id = ?'); params.push(query.categoryId); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM jobs j JOIN companies c ON c.id = j.company_id ${where}`, params,
    );
    const items = await this.db.query<any>(
      `SELECT j.*, c.name AS company_name, cat.name AS category_name,
              (SELECT GROUP_CONCAT(s.name ORDER BY s.name SEPARATOR ',') FROM job_skills js JOIN skills s ON s.id = js.skill_id WHERE js.job_id = j.id) AS skill_names,
              (SELECT COUNT(*) FROM job_skills js WHERE js.job_id = j.id) AS skill_count,
              (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) AS application_count,
              (SELECT l.token FROM apply_links l WHERE l.job_id = j.id AND l.status = 'active' ORDER BY l.created_at DESC LIMIT 1) AS apply_token
         FROM jobs j JOIN companies c ON c.id = j.company_id LEFT JOIN job_categories cat ON cat.id = j.category_id
         ${where} ORDER BY j.created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, totalRow?.total || 0, page, pageSize);
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const job = await this.db.queryOne<any>(
      `SELECT j.*, c.name AS company_name, cat.name AS category_name
         FROM jobs j JOIN companies c ON c.id = j.company_id LEFT JOIN job_categories cat ON cat.id = j.category_id
        WHERE j.id = ? LIMIT 1`, [id],
    );
    if (!job) throw new NotFoundException({ code: 'NOT_FOUND', message: '职位不存在' });
    const skills = await this.db.query<any>(
      `SELECT s.* FROM job_skills js JOIN skills s ON s.id = js.skill_id WHERE js.job_id = ? ORDER BY s.name`, [id],
    );
    return { ...job, skills, skillIds: skills.map((s) => s.id) };
  }

  private validateStatus(status: unknown) {
    if (status && !(JOB_STATUSES as readonly string[]).includes(String(status))) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '职位状态不合法' });
    }
  }

  @Post()
  async create(@Body() body: any, @Req() req: Request) {
    const title = String(body.title || '').trim();
    if (!title) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '职位名称不能为空' });
    if (!body.company_id) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '请选择所属公司' });
    const company = await this.db.queryOne(`SELECT id FROM companies WHERE id = ?`, [body.company_id]);
    if (!company) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '公司不存在' });
    this.validateStatus(body.status);
    const id = randomUUID();
    const actor = actorOf(req);
    await this.db.transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO jobs (id, title, category_id, company_id, location, description, requirements,
           salary_min, salary_max, headcount, status, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, title, body.category_id || null, body.company_id, body.location || null,
          body.description || null, body.requirements || null,
          body.salary_min ?? null, body.salary_max ?? null, Number(body.headcount) || 1,
          body.status || 'draft', actor.id, actor.id],
      );
      for (const skillId of (body.skillIds || body.skill_ids || [])) {
        await conn.execute(`INSERT IGNORE INTO job_skills (job_id, skill_id) VALUES (?, ?)`, [id, skillId]);
      }
    });
    const row = await this.db.queryOne(`SELECT * FROM jobs WHERE id = ?`, [id]);
    await this.audit.record({ action: 'create', module: 'jobs', objectType: 'job', objectId: id, after: row as any }, req);
    return this.detail(id);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM jobs WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '职位不存在' });
    this.validateStatus(body.status);
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['title', 'category_id', 'company_id', 'location', 'description', 'requirements',
      'salary_min', 'salary_max', 'headcount', 'status']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    const skillIds = body.skillIds ?? body.skill_ids;
    await this.db.transaction(async (conn) => {
      if (fields.length) {
        fields.push('updated_by = ?');
        params.push(actorOf(req).id, id);
        await conn.execute(`UPDATE jobs SET ${fields.join(', ')} WHERE id = ?`, params);
      }
      if (skillIds !== undefined) {
        await conn.execute(`DELETE FROM job_skills WHERE job_id = ?`, [id]);
        for (const skillId of skillIds || []) {
          await conn.execute(`INSERT IGNORE INTO job_skills (job_id, skill_id) VALUES (?, ?)`, [id, skillId]);
        }
      }
    });
    const after = await this.db.queryOne<any>(`SELECT * FROM jobs WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'jobs', objectType: 'job', objectId: id, before, after }, req);
    if (skillIds !== undefined) await this.match.recomputeForJob(id);
    return this.detail(id);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM jobs WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '职位不存在' });
    const app = await this.db.queryOne(`SELECT id FROM applications WHERE job_id = ? LIMIT 1`, [id]);
    if (app) {
      await this.db.execute(`UPDATE jobs SET status = 'closed', updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
      await this.audit.record({ action: 'delete', module: 'jobs', objectType: 'job', objectId: id, before, remark: '职位已有投递，置为关闭' }, req);
      return { ok: true, closed: true };
    }
    await this.db.transaction(async (conn) => {
      await conn.execute(`DELETE FROM job_skills WHERE job_id = ?`, [id]);
      await conn.execute(`DELETE FROM apply_links WHERE job_id = ?`, [id]);
      await conn.execute(`DELETE FROM jobs WHERE id = ?`, [id]);
    });
    await this.audit.record({ action: 'delete', module: 'jobs', objectType: 'job', objectId: id, before }, req);
    return { ok: true };
  }
}
