import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { actorOf } from '../shared/ats.util';

@Controller('api/admin/job-categories')
@RequirePermissions('category.manage')
export class CategoriesController {
  constructor(private readonly db: MysqlService, private readonly audit: AuditService) {}

  @Get()
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.keyword) { clauses.push('c.name LIKE ?'); params.push(`%${query.keyword}%`); }
    if (query.parentId) { clauses.push('c.parent_id = ?'); params.push(query.parentId); }
    if (query.status) { clauses.push('c.status = ?'); params.push(query.status); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM job_categories c ${where}`, params);
    const items = await this.db.query<any>(
      `SELECT c.*, p.name AS parent_name,
              (SELECT COUNT(*) FROM job_categories ch WHERE ch.parent_id = c.id) AS child_count,
              (SELECT COUNT(*) FROM jobs j WHERE j.category_id = c.id) AS job_count
         FROM job_categories c LEFT JOIN job_categories p ON p.id = c.parent_id
         ${where} ORDER BY c.level ASC, c.sort ASC, c.created_at ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const all = await this.db.query<any>(
      `SELECT c.*, p.name AS parent_name FROM job_categories c LEFT JOIN job_categories p ON p.id = c.parent_id
        ORDER BY c.level ASC, c.sort ASC, c.created_at ASC`,
    );
    const tree = all.filter((n) => !n.parent_id).map((n) => ({ ...n, children: all.filter((c) => c.parent_id === n.id) }));
    return { ...paginated(items, totalRow?.total || 0, page, pageSize), tree };
  }

  @Post()
  async create(@Body() body: any, @Req() req: Request) {
    const name = String(body.name || '').trim();
    if (!name) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '分类名称不能为空' });
    let level = 1;
    if (body.parent_id) {
      const parent = await this.db.queryOne<any>(`SELECT id, level FROM job_categories WHERE id = ?`, [body.parent_id]);
      if (!parent) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '父分类不存在' });
      level = Number(parent.level) + 1;
    }
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO job_categories (id, name, parent_id, level, sort, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, name, body.parent_id || null, level, Number(body.sort) || 0, body.status || 'active',
        actorOf(req).id, actorOf(req).id],
    );
    const row = await this.db.queryOne(`SELECT * FROM job_categories WHERE id = ?`, [id]);
    await this.audit.record({ action: 'create', module: 'job-categories', objectType: 'job_category', objectId: id, after: row as any }, req);
    return row;
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM job_categories WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '分类不存在' });
    let level = before.level;
    if (body.parent_id !== undefined) {
      if (body.parent_id === id) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '父分类不能是自身' });
      if (body.parent_id) {
        const parent = await this.db.queryOne<any>(`SELECT level FROM job_categories WHERE id = ?`, [body.parent_id]);
        if (!parent) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '父分类不存在' });
        level = Number(parent.level) + 1;
      } else level = 1;
    }
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['name', 'parent_id', 'sort', 'status']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    if (body.parent_id !== undefined) { fields.push('level = ?'); params.push(level); }
    if (!fields.length) return before;
    fields.push('updated_by = ?');
    params.push(actorOf(req).id, id);
    await this.db.execute(`UPDATE job_categories SET ${fields.join(', ')} WHERE id = ?`, params);
    const after = await this.db.queryOne(`SELECT * FROM job_categories WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'job-categories', objectType: 'job_category', objectId: id, before, after: after as any }, req);
    return after;
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM job_categories WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '分类不存在' });
    const child = await this.db.queryOne(`SELECT id FROM job_categories WHERE parent_id = ? LIMIT 1`, [id]);
    if (child) throw new BadRequestException({ code: 'HAS_CHILDREN', message: '请先删除子分类' });
    const job = await this.db.queryOne(`SELECT id FROM jobs WHERE category_id = ? LIMIT 1`, [id]);
    if (job) {
      await this.db.execute(`UPDATE job_categories SET status = 'inactive', updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
      await this.audit.record({ action: 'delete', module: 'job-categories', objectType: 'job_category', objectId: id, before, remark: '分类已被职位引用，置为停用' }, req);
      return { ok: true, disabled: true };
    }
    await this.db.execute(`DELETE FROM job_categories WHERE id = ?`, [id]);
    await this.audit.record({ action: 'delete', module: 'job-categories', objectType: 'job_category', objectId: id, before }, req);
    return { ok: true };
  }
}
