import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { MysqlService } from '../../database/mysql.service';

@Injectable()
export class RolesService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const roles = await this.db.query<Record<string, unknown>>(
      `SELECT r.*, (SELECT COUNT(*) FROM user_roles ur WHERE ur.role_id = r.id) AS member_count,
              (SELECT GROUP_CONCAT(p.code) FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
                WHERE rp.role_id = r.id) AS permission_codes
         FROM roles r ORDER BY r.is_system DESC, r.created_at ASC`,
    );
    return roles.map((role) => ({
      ...role,
      permission_codes: role.permission_codes ? String(role.permission_codes).split(',') : [],
    }));
  }

  async permissions() {
    return this.db.query(`SELECT * FROM permissions ORDER BY module ASC, sort ASC`);
  }

  async create(body: { code?: string; name?: string; description?: string }, req: Request) {
    if (!body.code?.trim() || !body.name?.trim()) throw new BadRequestException('角色编码与名称必填');
    const exists = await this.db.queryOne<{ id: string }>(`SELECT id FROM roles WHERE code = ? LIMIT 1`, [
      body.code.trim(),
    ]);
    if (exists) throw new BadRequestException('角色编码已存在');
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO roles (id, code, name, description, is_system, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, 'active', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))`,
      [id, body.code.trim(), body.name.trim(), body.description || null],
    );
    await this.audit.record(
      { action: 'create', module: 'roles', objectType: 'role', objectId: id, after: { ...body } },
      req,
    );
    return { id };
  }

  async update(id: string, body: { name?: string; description?: string; status?: string }, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM roles WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('角色不存在');
    await this.db.execute(
      `UPDATE roles SET name = ?, description = ?, status = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
      [body.name ?? before.name, body.description ?? before.description, body.status ?? before.status, id],
    );
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM roles WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'roles', objectType: 'role', objectId: id, before, after }, req);
    return { ok: true };
  }

  async remove(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM roles WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('角色不存在');
    if (Number(before.is_system)) throw new BadRequestException('系统角色不可删除');
    const members = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM user_roles WHERE role_id = ?`, [
      id,
    ]);
    if (Number(members?.total || 0) > 0) throw new BadRequestException('该角色下仍有成员，禁止删除');
    await this.db.execute(`DELETE FROM role_permissions WHERE role_id = ?`, [id]);
    await this.db.execute(`DELETE FROM roles WHERE id = ?`, [id]);
    await this.audit.record({ action: 'delete', module: 'roles', objectType: 'role', objectId: id, before }, req);
    return { ok: true };
  }

  async setPermissions(id: string, permissionIds: string[], req: Request) {
    const role = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM roles WHERE id = ?`, [id]);
    if (!role) throw new NotFoundException('角色不存在');
    const before = await this.db.query<{ permission_id: string }>(
      `SELECT permission_id FROM role_permissions WHERE role_id = ?`,
      [id],
    );
    await this.db.transaction(async (conn) => {
      await conn.execute(`DELETE FROM role_permissions WHERE role_id = ?`, [id]);
      for (const permissionId of [...new Set(permissionIds)]) {
        await conn.execute(`INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`, [
          id,
          permissionId,
        ]);
      }
    });
    const after = await this.db.query<{ permission_id: string }>(
      `SELECT permission_id FROM role_permissions WHERE role_id = ?`,
      [id],
    );
    await this.audit.record(
      {
        action: 'set_permissions',
        module: 'roles',
        objectType: 'role',
        objectId: id,
        before: { permissionIds: before.map((r) => r.permission_id) },
        after: { permissionIds: after.map((r) => r.permission_id) },
      },
      req,
    );
    return { ok: true };
  }

  async members(id: string) {
    return this.db.query(
      `SELECT ur.id, ur.user_id, ur.role_id, ur.scope_company_id, u.name, u.account, u.miaoda_user_id,
              co.name AS scope_company_name
         FROM user_roles ur
         JOIN app_users u ON u.id = ur.user_id
         LEFT JOIN companies co ON co.id = ur.scope_company_id
        WHERE ur.role_id = ? ORDER BY u.name`,
      [id],
    );
  }

  async addMember(body: { userId?: string; roleId?: string; scopeCompanyId?: string | null }, req: Request) {
    if (!body.userId || !body.roleId) throw new BadRequestException('请选择用户与角色');
    const exists = await this.db.queryOne<{ id: string }>(
      `SELECT id FROM user_roles WHERE user_id = ? AND role_id = ? LIMIT 1`,
      [body.userId, body.roleId],
    );
    if (exists) throw new BadRequestException('该用户已拥有该角色');
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO user_roles (id, user_id, role_id, scope_company_id, created_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
      [id, body.userId, body.roleId, body.scopeCompanyId || null],
    );
    await this.audit.record(
      { action: 'add_member', module: 'roles', objectType: 'user_role', objectId: id, after: { ...body } },
      req,
    );
    return { id };
  }

  async removeMember(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM user_roles WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('成员角色不存在');
    await this.db.execute(`DELETE FROM user_roles WHERE id = ?`, [id]);
    await this.audit.record({ action: 'remove_member', module: 'roles', objectType: 'user_role', objectId: id, before }, req);
    return { ok: true };
  }
}

@Controller('api/admin')
export class RolesController {
  constructor(private readonly service: RolesService) {}

  @Get('roles')
  @RequirePermissions('role.manage')
  list() {
    return this.service.list();
  }

  @Get('permissions')
  @RequirePermissions('role.manage')
  permissions() {
    return this.service.permissions();
  }

  @Post('roles')
  @RequirePermissions('role.manage')
  create(@Body() body: { code?: string; name?: string; description?: string }, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Patch('roles/:id')
  @RequirePermissions('role.manage')
  update(@Param('id') id: string, @Body() body: { name?: string; description?: string; status?: string }, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Delete('roles/:id')
  @RequirePermissions('role.manage')
  remove(@Param('id') id: string, @Req() req: Request) {
    return this.service.remove(id, req);
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('role.manage')
  setPermissions(@Param('id') id: string, @Body() body: { permissionIds?: string[] }, @Req() req: Request) {
    return this.service.setPermissions(id, body.permissionIds || [], req);
  }

  @Get('roles/:id/members')
  @RequirePermissions('role.manage')
  members(@Param('id') id: string) {
    return this.service.members(id);
  }

  @Post('user-roles')
  @RequirePermissions('role.manage')
  addMember(@Body() body: { userId?: string; roleId?: string; scopeCompanyId?: string | null }, @Req() req: Request) {
    return this.service.addMember(body, req);
  }

  @Delete('user-roles/:id')
  @RequirePermissions('role.manage')
  removeMember(@Param('id') id: string, @Req() req: Request) {
    return this.service.removeMember(id, req);
  }
}

@Module({
  controllers: [RolesController],
  providers: [RolesService],
})
export class RolesModule {}
