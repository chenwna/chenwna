import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { actorOf } from '../shared/ats.util';

const split = (value: unknown): string[] => (value ? String(value).split(',').filter(Boolean) : []);

@Controller('api/admin')
@RequirePermissions('user.manage')
export class UsersController {
  constructor(private readonly db: MysqlService, private readonly audit: AuditService) {}

  @Get('users')
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.keyword) {
      clauses.push('(u.name LIKE ? OR u.account LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    if (query.status) { clauses.push('u.status = ?'); params.push(query.status); }
    if (query.roleId) { clauses.push('EXISTS (SELECT 1 FROM user_roles x WHERE x.user_id = u.id AND x.role_id = ?)'); params.push(query.roleId); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM app_users u ${where}`, params);
    const rows = await this.db.query<any>(
      `SELECT u.*, GROUP_CONCAT(DISTINCT r.id) AS role_ids, GROUP_CONCAT(DISTINCT r.name) AS role_names,
              GROUP_CONCAT(DISTINCT r.code) AS role_codes,
              (SELECT COUNT(*) FROM user_roles ur2 WHERE ur2.user_id = u.id) AS role_count
         FROM app_users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
         ${where} GROUP BY u.id ORDER BY u.created_at ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((r) => ({
      ...r,
      role_ids: split(r.role_ids),
      role_names: split(r.role_names),
      role_codes: split(r.role_codes),
    }));
    return paginated(items, totalRow?.total || 0, page, pageSize);
  }

  @Post('users')
  async create(@Body() body: any, @Req() req: Request) {
    const miaodaUserId = String(body.miaoda_user_id || '').trim();
    const name = String(body.name || '').trim();
    if (!miaodaUserId || !name) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'miaoda_user_id 与姓名不能为空' });
    }
    const exists = await this.db.queryOne(`SELECT id FROM app_users WHERE miaoda_user_id = ? LIMIT 1`, [miaodaUserId]);
    if (exists) throw new BadRequestException({ code: 'CONFLICT', message: '该平台账号已绑定应用用户' });
    const id = randomUUID();
    const actor = actorOf(req);
    const roleIds: string[] = body.role_ids || body.roleIds || [];
    await this.db.transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO app_users (id, miaoda_user_id, name, account, phone, email, company_id, avatar, status, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, miaodaUserId, name, body.account || null, body.phone || null, body.email || null,
          body.company_id || null, body.avatar || null, body.status || 'active', actor.id, actor.id],
      );
      const seen = new Set<string>();
      for (const roleId of roleIds) {
        if (seen.has(roleId)) continue;
        seen.add(roleId);
        await conn.execute(
          `INSERT INTO user_roles (id, user_id, role_id, scope_company_id, created_by) VALUES (?, ?, ?, ?, ?)`,
          [randomUUID(), id, roleId, body.scope_company_id || null, actor.id],
        );
      }
    });
    await this.audit.record({ action: 'create', module: 'users', objectType: 'app_user', objectId: id, after: { name, account: body.account } }, req);
    return this.findOne(id);
  }

  @Patch('users/:id')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM app_users WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '用户不存在' });
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['name', 'account', 'phone', 'email', 'company_id', 'avatar', 'status']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    const roleIds: string[] | undefined = body.role_ids || body.roleIds;
    await this.db.transaction(async (conn) => {
      if (fields.length) {
        fields.push('updated_by = ?');
        params.push(actorOf(req).id, id);
        await conn.execute(`UPDATE app_users SET ${fields.join(', ')} WHERE id = ?`, params);
      }
      if (roleIds !== undefined) {
        await conn.execute(`DELETE FROM user_roles WHERE user_id = ?`, [id]);
        const seen = new Set<string>();
        for (const roleId of roleIds) {
          if (seen.has(roleId)) continue;
          seen.add(roleId);
          await conn.execute(
            `INSERT INTO user_roles (id, user_id, role_id, scope_company_id, created_by) VALUES (?, ?, ?, ?, ?)`,
            [randomUUID(), id, roleId, body.scope_company_id || null, actorOf(req).id],
          );
        }
      }
    });
    await this.audit.record({ action: 'update', module: 'users', objectType: 'app_user', objectId: id, before, after: body }, req);
    return this.findOne(id);
  }

  @Delete('users/:id')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM app_users WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '用户不存在' });
    if (before.miaoda_user_id === 'u-admin') {
      throw new BadRequestException({ code: 'PROTECTED_USER', message: '内置系统管理员不可停用' });
    }
    await this.db.execute(`UPDATE app_users SET status = 'inactive', updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
    await this.audit.record({ action: 'delete', module: 'users', objectType: 'app_user', objectId: id, before, remark: '用户置为停用' }, req);
    return { ok: true };
  }

  private async findOne(id: string) {
    const user = await this.db.queryOne<any>(`SELECT * FROM app_users WHERE id = ?`, [id]);
    const roles = await this.db.query<any>(
      `SELECT r.*, ur.scope_company_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?`, [id],
    );
    return { ...user, roles, role_ids: roles.map((r) => r.id), role_names: roles.map((r) => r.name), role_codes: roles.map((r) => r.code) };
  }

  @Post('user-roles')
  async createUserRole(@Body() body: any, @Req() req: Request) {
    if (!body.user_id || !body.role_id) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'user_id 与 role_id 不能为空' });
    }
    const user = await this.db.queryOne(`SELECT id FROM app_users WHERE id = ?`, [body.user_id]);
    const role = await this.db.queryOne(`SELECT id FROM roles WHERE id = ?`, [body.role_id]);
    if (!user || !role) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '用户或角色不存在' });
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO user_roles (id, user_id, role_id, scope_company_id, created_by) VALUES (?, ?, ?, ?, ?)`,
      [id, body.user_id, body.role_id, body.scope_company_id || null, actorOf(req).id],
    );
    await this.audit.record({ action: 'create', module: 'users', objectType: 'user_role', objectId: id, after: body }, req);
    return { id, ...body };
  }

  @Delete('user-roles/:id')
  async removeUserRole(@Param('id') id: string, @Req() req: Request) {
    const row = await this.db.queryOne<any>(`SELECT * FROM user_roles WHERE id = ?`, [id]);
    if (!row) throw new NotFoundException({ code: 'NOT_FOUND', message: '用户角色关联不存在' });
    await this.db.execute(`DELETE FROM user_roles WHERE id = ?`, [id]);
    await this.audit.record({ action: 'delete', module: 'users', objectType: 'user_role', objectId: id, before: row }, req);
    return { ok: true };
  }
}
