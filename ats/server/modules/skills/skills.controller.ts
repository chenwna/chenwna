import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { actorOf } from '../shared/ats.util';

@Controller('api/admin/skills')
@RequirePermissions('skill.manage')
export class SkillsController {
  constructor(private readonly db: MysqlService, private readonly audit: AuditService) {}

  @Get()
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.keyword) { clauses.push('(s.name LIKE ? OR s.category LIKE ?)'); params.push(`%${query.keyword}%`, `%${query.keyword}%`); }
    if (query.status) { clauses.push('s.status = ?'); params.push(query.status); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM skills s ${where}`, params);
    const items = await this.db.query<any>(
      `SELECT s.*, (SELECT COUNT(*) FROM job_skills js WHERE js.skill_id = s.id) AS job_count
         FROM skills s ${where} ORDER BY s.created_at ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, totalRow?.total || 0, page, pageSize);
  }

  @Post()
  async create(@Body() body: any, @Req() req: Request) {
    const name = String(body.name || '').trim();
    if (!name) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '技能名称不能为空' });
    const exists = await this.db.queryOne(`SELECT id FROM skills WHERE name = ? LIMIT 1`, [name]);
    if (exists) throw new BadRequestException({ code: 'CONFLICT', message: '技能名称已存在' });
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO skills (id, name, category, status, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, name, body.category || null, body.status || 'active', actorOf(req).id, actorOf(req).id],
    );
    const row = await this.db.queryOne(`SELECT * FROM skills WHERE id = ?`, [id]);
    await this.audit.record({ action: 'create', module: 'skills', objectType: 'skill', objectId: id, after: row as any }, req);
    return row;
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM skills WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '技能不存在' });
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['name', 'category', 'status']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    if (!fields.length) return before;
    fields.push('updated_by = ?');
    params.push(actorOf(req).id, id);
    await this.db.execute(`UPDATE skills SET ${fields.join(', ')} WHERE id = ?`, params);
    const after = await this.db.queryOne(`SELECT * FROM skills WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'skills', objectType: 'skill', objectId: id, before, after: after as any }, req);
    return after;
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM skills WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '技能不存在' });
    const ref = await this.db.queryOne(`SELECT job_id FROM job_skills WHERE skill_id = ? LIMIT 1`, [id]);
    if (ref) {
      await this.db.execute(`UPDATE skills SET status = 'inactive', updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
      await this.audit.record({ action: 'delete', module: 'skills', objectType: 'skill', objectId: id, before, remark: '技能已被职位引用，置为禁用' }, req);
      return { ok: true, disabled: true };
    }
    await this.db.execute(`DELETE FROM skills WHERE id = ?`, [id]);
    await this.audit.record({ action: 'delete', module: 'skills', objectType: 'skill', objectId: id, before }, req);
    return { ok: true };
  }
}
