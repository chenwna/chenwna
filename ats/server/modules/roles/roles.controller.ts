import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { actorOf } from '../shared/ats.util';

const split = (value: unknown): string[] => (value ? String(value).split(',').filter(Boolean) : []);

@Controller('api/admin')
@RequirePermissions('role.manage')
export class RolesController {
  constructor(private readonly db: MysqlService, private readonly audit: AuditService) {}

  @Get('roles')
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.keyword) { clauses.push('(r.name LIKE ? OR r.code LIKE ?)'); params.push(`%${query.keyword}%`, `%${query.keyword}%`); }
    if (query.status) { clauses.push('r.status = ?'); params.push(query.status); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM roles r ${where}`, params);
    const rows = await this.db.query<any>(
      `SELECT r.*, GROUP_CONCAT(DISTINCT p.code) AS permission_codes, GROUP_CONCAT(DISTINCT p.id) AS permission_ids,
              (SELECT COUNT(DISTINCT ur.user_id) FROM user_roles ur WHERE ur.role_id = r.id) AS member_count
         FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id LEFT JOIN permissions p ON p.id = rp.permission_id
         ${where} GROUP BY r.id ORDER BY r.is_system DESC, r.created_at ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((r) => ({
      ...r,
      permission_codes: split(r.permission_codes),
      permission_ids: split(r.permission_ids),
      member_count: Number(r.member_count || 0),
    }));
    return paginated(items, totalRow?.total || 0, page, pageSize);
  }

  @Get('permissions')
  async permissions() {
    return this.db.query(`SELECT * FROM permissions ORDER BY module ASC, sort ASC`);
  }

  @Post('roles')
  async create(@Body() body: any, @Req() req: Request) {
    const code = String(body.code || '').trim();
    const name = String(body.name || '').trim();
    if (!code || !name) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '角色编码与名称不能为空' });
    const exists = await this.db.queryOne(`SELECT id FROM roles WHERE code = ? LIMIT 1`, [code]);
    if (exists) throw new BadRequestException({ code: 'CONFLICT', message: '角色编码已存在' });
    const id = randomUUID();
    const permissionIds: string[] = body.permission_ids || body.permissionIds || [];
    await this.db.transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO roles (id, code, name, description, is_system, status) VALUES (?, ?, ?, ?, 0, ?)`,
        [id, code, name, body.description || null, body.status || 'active'],
      );
      for (const pid of new Set(permissionIds)) {
        await conn.execute(`INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`, [id, pid]);
      }
    });
    await this.audit.record({ action: 'create', module: 'roles', objectType: 'role', objectId: id, after: { code, name } }, req);
    return this.findOne(id);
  }

  @Patch('roles/:id')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM roles WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '角色不存在' });
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['name', 'description', 'status']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    if (fields.length) {
      fields.push('updated_at = CURRENT_TIMESTAMP(3)');
      await this.db.execute(`UPDATE roles SET ${fields.join(', ')} WHERE id = ?`, [...params, id]);
    }
    const permissionIds: string[] | undefined = body.permission_ids || body.permissionIds;
    if (permissionIds !== undefined) await this.replacePermissions(id, permissionIds);
    await this.audit.record({ action: 'update', module: 'roles', objectType: 'role', objectId: id, before, after: body }, req);
    return this.findOne(id);
  }

  @Delete('roles/:id')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM roles WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '角色不存在' });
    if (before.is_system) throw new BadRequestException({ code: 'PROTECTED_ROLE', message: '系统内置角色不可删除' });
    const member = await this.db.queryOne(`SELECT id FROM user_roles WHERE role_id = ? LIMIT 1`, [id]);
    if (member) throw new BadRequestException({ code: 'ROLE_IN_USE', message: '角色仍有成员，请先移除成员' });
    await this.db.transaction(async (conn) => {
      await conn.execute(`DELETE FROM role_permissions WHERE role_id = ?`, [id]);
      await conn.execute(`DELETE FROM roles WHERE id = ?`, [id]);
    });
    await this.audit.record({ action: 'delete', module: 'roles', objectType: 'role', objectId: id, before }, req);
    return { ok: true };
  }

  @Put('roles/:id/permissions')
  async updatePermissions(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const role = await this.db.queryOne<any>(`SELECT * FROM roles WHERE id = ?`, [id]);
    if (!role) throw new NotFoundException({ code: 'NOT_FOUND', message: '角色不存在' });
    const permissionIds: string[] = body.permissionIds || body.permission_ids || [];
    await this.replacePermissions(id, permissionIds);
    await this.audit.record({ action: 'update_permissions', module: 'roles', objectType: 'role', objectId: id, after: { permission_ids: permissionIds } }, req);
    return this.findOne(id);
  }

  @Get('roles/:id/members')
  async members(@Param('id') id: string) {
    return this.db.query<any>(
      `SELECT u.id, u.name, u.account, u.email, u.status, ur.scope_company_id, ur.created_at
         FROM user_roles ur JOIN app_users u ON u.id = ur.user_id WHERE ur.role_id = ? ORDER BY u.created_at ASC`, [id],
    );
  }

  private async replacePermissions(roleId: string, permissionIds: string[]) {
    await this.db.transaction(async (conn) => {
      await conn.execute(`DELETE FROM role_permissions WHERE role_id = ?`, [roleId]);
      for (const pid of new Set(permissionIds)) {
        await conn.execute(`INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`, [roleId, pid]);
      }
    });
  }

  private async findOne(id: string) {
    const role = await this.db.queryOne<any>(`SELECT * FROM roles WHERE id = ?`, [id]);
    const permissions = await this.db.query<any>(
      `SELECT p.* FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ?`, [id],
    );
    const memberRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(DISTINCT user_id) AS total FROM user_roles WHERE role_id = ?`, [id]);
    return {
      ...role,
      permissions,
      permission_ids: permissions.map((p) => p.id),
      permission_codes: permissions.map((p) => p.code),
      member_count: Number(memberRow?.total || 0),
    };
  }
}
