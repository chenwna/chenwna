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
  Query,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';

interface UserBody {
  platformUserId?: string;
  name?: string;
  account?: string;
  phone?: string;
  email?: string;
  companyId?: string | null;
  avatar?: string;
  roleIds?: string[];
  scopeCompanyId?: string | null;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
  ) {}

  async list(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.keyword) {
      where.push('(u.name LIKE ? OR u.account LIKE ? OR u.miaoda_user_id LIKE ? OR u.email LIKE ?)');
      const kw = `%${query.keyword}%`;
      params.push(kw, kw, kw, kw);
    }
    if (query.status) {
      where.push('u.status = ?');
      params.push(query.status);
    }
    if (query.companyId) {
      where.push('u.company_id = ?');
      params.push(query.companyId);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM app_users u WHERE ${whereSql}`,
      params,
    );
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT u.*, co.name AS company_name,
              GROUP_CONCAT(DISTINCT r.name) AS role_names,
              GROUP_CONCAT(DISTINCT r.code) AS role_codes,
              GROUP_CONCAT(DISTINCT r.id) AS role_ids
         FROM app_users u
         LEFT JOIN companies co ON co.id = u.company_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
        WHERE ${whereSql}
        GROUP BY u.id
        ORDER BY u.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((row) => ({
      ...row,
      role_names: row.role_names ? String(row.role_names).split(',') : [],
      role_codes: row.role_codes ? String(row.role_codes).split(',') : [],
      role_ids: row.role_ids ? String(row.role_ids).split(',') : [],
    }));
    return paginated(items, count?.total || 0, page, pageSize);
  }

  private async assignRoles(userId: string, roleIds: string[], scopeCompanyId?: string | null) {
    await this.db.execute(`DELETE FROM user_roles WHERE user_id = ?`, [userId]);
    for (const roleId of [...new Set(roleIds)].filter(Boolean)) {
      const role = await this.db.queryOne<{ id: string }>(`SELECT id FROM roles WHERE id = ? AND status = 'active'`, [
        roleId,
      ]);
      if (!role) throw new BadRequestException('角色不存在或已禁用');
      await this.db.execute(
        `INSERT INTO user_roles (id, user_id, role_id, scope_company_id, created_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
        [randomUUID(), userId, roleId, scopeCompanyId || null],
      );
    }
  }

  async create(body: UserBody, req: Request) {
    if (!body.platformUserId?.trim()) throw new BadRequestException('请填写平台用户 ID');
    if (!body.name?.trim()) throw new BadRequestException('请填写姓名');
    const exists = await this.db.queryOne<{ id: string }>(
      `SELECT id FROM app_users WHERE miaoda_user_id = ? LIMIT 1`,
      [body.platformUserId.trim()],
    );
    if (exists) throw new BadRequestException('该平台用户已存在');
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO app_users (id, miaoda_user_id, name, account, phone, email, company_id, avatar, status,
              created_by, updated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))`,
      [
        id,
        body.platformUserId.trim(),
        body.name.trim(),
        body.account || null,
        body.phone || null,
        body.email || null,
        body.companyId || null,
        body.avatar || null,
        req.authz?.platformUserId || null,
        req.authz?.platformUserId || null,
      ],
    );
    await this.assignRoles(id, body.roleIds || [], body.scopeCompanyId);
    await this.audit.record(
      {
        action: 'create',
        module: 'users',
        objectType: 'app_user',
        objectId: id,
        after: { ...body },
      },
      req,
    );
    return { id };
  }

  async update(id: string, body: UserBody, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM app_users WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('用户不存在');
    await this.db.execute(
      `UPDATE app_users SET name = ?, account = ?, phone = ?, email = ?, company_id = ?, avatar = ?, status = ?,
              updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [
        body.name ?? before.name,
        body.account ?? before.account,
        body.phone ?? before.phone,
        body.email ?? before.email,
        body.companyId === undefined ? before.company_id : body.companyId,
        body.avatar ?? before.avatar,
        (body as UserBody & { status?: string }).status ?? before.status,
        req.authz?.platformUserId || null,
        id,
      ],
    );
    if (body.roleIds) {
      await this.assignRoles(id, body.roleIds, body.scopeCompanyId);
    }
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM app_users WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'users', objectType: 'app_user', objectId: id, before, after }, req);
    return { ok: true };
  }

  async remove(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM app_users WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('用户不存在');
    if (before.miaoda_user_id === req.authz?.platformUserId) {
      throw new BadRequestException('不能删除当前登录用户');
    }
    await this.db.execute(
      `UPDATE app_users SET status = 'deleted', updated_by = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
      [req.authz?.platformUserId || null, id],
    );
    await this.audit.record(
      { action: 'delete', module: 'users', objectType: 'app_user', objectId: id, before: { status: before.status }, after: { status: 'deleted' } },
      req,
    );
    return { ok: true };
  }
}

@Controller('api/admin/users')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get()
  @RequirePermissions('user.manage')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Post()
  @RequirePermissions('user.manage')
  create(@Body() body: UserBody, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Patch(':id')
  @RequirePermissions('user.manage')
  update(@Param('id') id: string, @Body() body: UserBody, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Delete(':id')
  @RequirePermissions('user.manage')
  remove(@Param('id') id: string, @Req() req: Request) {
    return this.service.remove(id, req);
  }
}

@Module({
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
