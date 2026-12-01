import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { addDays } from '../../common/utils/time';
import { randomToken } from '../../common/utils/token';
import { actorOf } from '../shared/ats.util';

const baseUrl = () => (process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/$/, '');

@Controller('api/admin/links')
@RequirePermissions('link.manage')
export class LinksController {
  constructor(private readonly db: MysqlService, private readonly audit: AuditService) {}

  @Get()
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.jobId) { clauses.push('l.job_id = ?'); params.push(query.jobId); }
    if (query.companyId) { clauses.push('l.company_id = ?'); params.push(query.companyId); }
    if (query.status) { clauses.push('l.status = ?'); params.push(query.status); }
    if (query.keyword) {
      clauses.push('(j.title LIKE ? OR l.channel LIKE ? OR l.campaign LIKE ? OR l.token LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM apply_links l JOIN jobs j ON j.id = l.job_id ${where}`, params,
    );
    const items = await this.db.query<any>(
      `SELECT l.*, j.title AS job_title, c.name AS company_name,
              (SELECT COUNT(*) FROM applications a WHERE a.link_id = l.id) AS application_count
         FROM apply_links l JOIN jobs j ON j.id = l.job_id JOIN companies c ON c.id = l.company_id
         ${where} ORDER BY l.created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return {
      ...paginated(items.map((i) => ({ ...i, url: `${baseUrl()}/apply/${i.token}` })), totalRow?.total || 0, page, pageSize),
    };
  }

  @Post()
  async create(@Body() body: any, @Req() req: Request) {
    const job = await this.db.queryOne<any>(`SELECT id, company_id FROM jobs WHERE id = ?`, [body.job_id]);
    if (!job) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '职位不存在' });
    const days = Math.max(1, Number(body.days) || 90);
    const id = randomUUID();
    const token = randomToken(12);
    const expiresAt = addDays(new Date(), days);
    await this.db.execute(
      `INSERT INTO apply_links (id, token, job_id, company_id, channel, campaign, expires_at, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [id, token, job.id, job.company_id, body.channel || null, body.campaign || null, expiresAt,
        actorOf(req).id, actorOf(req).id],
    );
    const row = await this.db.queryOne<any>(`SELECT * FROM apply_links WHERE id = ?`, [id]);
    await this.audit.record({ action: 'create', module: 'links', objectType: 'apply_link', objectId: id, after: row }, req);
    return { ...row, url: `${baseUrl()}/apply/${token}` };
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM apply_links WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '投递链接不存在' });
    const action = body.action;
    if (action === 'extend') {
      const days = Math.max(1, Number(body.days) || 30);
      const expiresAt = addDays(new Date(), days);
      await this.db.execute(
        `UPDATE apply_links SET expires_at = ?, status = 'active', updated_by = ? WHERE id = ?`,
        [expiresAt, actorOf(req).id, id],
      );
    } else if (action === 'close') {
      await this.db.execute(`UPDATE apply_links SET status = 'closed', updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
    } else if (action) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'action 仅支持 extend/close' });
    } else {
      const fields: string[] = [];
      const params: any[] = [];
      for (const key of ['channel', 'campaign', 'status', 'expires_at']) {
        if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
      }
      if (!fields.length) return before;
      fields.push('updated_by = ?');
      params.push(actorOf(req).id, id);
      await this.db.execute(`UPDATE apply_links SET ${fields.join(', ')} WHERE id = ?`, params);
    }
    const after = await this.db.queryOne<any>(`SELECT * FROM apply_links WHERE id = ?`, [id]);
    await this.audit.record({ action: action === 'extend' ? 'extend' : action === 'close' ? 'close' : 'update', module: 'links', objectType: 'apply_link', objectId: id, before, after }, req);
    return { ...after, url: `${baseUrl()}/apply/${after.token}` };
  }
}
