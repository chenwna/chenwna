import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { actorOf } from '../shared/ats.util';

@Controller('api/admin/companies')
@RequirePermissions('company.manage')
export class CompaniesController {
  constructor(private readonly db: MysqlService, private readonly audit: AuditService) {}

  @Get()
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.keyword) {
      clauses.push('(c.name LIKE ? OR c.credit_code LIKE ? OR c.contact_name LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    if (query.status) { clauses.push('c.status = ?'); params.push(query.status); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM companies c ${where}`, params);
    const items = await this.db.query<any>(
      `SELECT c.*, (SELECT COUNT(*) FROM jobs j WHERE j.company_id = c.id) AS job_count,
              (SELECT COUNT(*) FROM applications a WHERE a.company_id = c.id) AS application_count
         FROM companies c ${where}
        ORDER BY c.created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, totalRow?.total || 0, page, pageSize);
  }

  @Post()
  async create(@Body() body: any, @Req() req: Request) {
    const name = String(body.name || '').trim();
    if (!name) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '公司名称不能为空' });
    const exists = await this.db.queryOne(`SELECT id FROM companies WHERE name = ? LIMIT 1`, [name]);
    if (exists) throw new BadRequestException({ code: 'CONFLICT', message: '公司名称已存在' });
    const id = randomUUID();
    const actor = actorOf(req);
    await this.db.execute(
      `INSERT INTO companies (id, name, credit_code, address, contact_name, contact_phone, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, name, body.credit_code || null, body.address || null, body.contact_name || null,
        body.contact_phone || null, body.status || 'active', actor.id, actor.id],
    );
    const row = await this.db.queryOne(`SELECT * FROM companies WHERE id = ?`, [id]);
    await this.audit.record({ action: 'create', module: 'companies', objectType: 'company', objectId: id, after: row as any }, req);
    return row;
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM companies WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '公司不存在' });
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['name', 'credit_code', 'address', 'contact_name', 'contact_phone', 'status']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    if (!fields.length) return before;
    fields.push('updated_by = ?');
    params.push(actorOf(req).id, id);
    await this.db.execute(`UPDATE companies SET ${fields.join(', ')} WHERE id = ?`, params);
    const after = await this.db.queryOne(`SELECT * FROM companies WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'companies', objectType: 'company', objectId: id, before, after: after as any }, req);
    return after;
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM companies WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '公司不存在' });
    await this.db.execute(`UPDATE companies SET status = 'inactive', updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
    await this.audit.record({ action: 'delete', module: 'companies', objectType: 'company', objectId: id, before, remark: '公司置为停用' }, req);
    return { ok: true };
  }
}
