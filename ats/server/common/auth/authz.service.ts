import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AppUserRow, AuthzContext } from './auth.types';

@Injectable()
export class AuthzService {
  private readonly logger = new Logger(AuthzService.name);

  constructor(private readonly db: MysqlService) {}

  async findAppUser(platformUserId: string): Promise<AppUserRow | null> {
    return this.db.queryOne<AppUserRow>(
      `SELECT * FROM app_users WHERE miaoda_user_id = ? LIMIT 1`,
      [platformUserId],
    );
  }

  async loadAuthz(user: AppUserRow): Promise<AuthzContext> {
    const roleRows = await this.db.query<{
      role_id: string;
      code: string;
      name: string;
      scope_company_id: string | null;
    }>(
      `SELECT r.id AS role_id, r.code, r.name, ur.scope_company_id
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id AND r.status = 'active'
        WHERE ur.user_id = ?`,
      [user.id],
    );

    const permissionRows = await this.db.query<{ code: string }>(
      `SELECT DISTINCT p.code
         FROM user_roles ur
         JOIN role_permissions rp ON rp.role_id = ur.role_id
         JOIN permissions p ON p.id = rp.permission_id
        WHERE ur.user_id = ?`,
      [user.id],
    );

    const isSystemAdmin = roleRows.some((r) => r.code === 'system_admin');
    let permissions = permissionRows.map((p) => p.code);
    if (isSystemAdmin) {
      const all = await this.db.query<{ code: string }>(`SELECT code FROM permissions`);
      permissions = all.map((p) => p.code);
    }

    const scoped = roleRows.map((r) => r.scope_company_id).filter((v): v is string => Boolean(v));
    const companyScopes = isSystemAdmin || roleRows.some((r) => !r.scope_company_id)
      ? null
      : scoped;

    return {
      appUserId: user.id,
      platformUserId: user.miaoda_user_id,
      name: user.name,
      roles: roleRows.map((r) => ({
        id: r.role_id,
        code: r.code,
        name: r.name,
        scopeCompanyId: r.scope_company_id,
      })),
      permissions,
      companyScopes,
      isSystemAdmin,
    };
  }

  /** 空库首次登录引导：把当前平台用户落库并授予系统管理员 */
  async bootstrapIfEmpty(platformUserId: string, name: string): Promise<AppUserRow> {
    const countRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM app_users`);
    if (Number(countRow?.total || 0) > 0) {
      throw new Error('NOT_EMPTY');
    }

    const role = await this.db.queryOne<{ id: string }>(
      `SELECT id FROM roles WHERE code = 'system_admin' LIMIT 1`,
    );
    if (!role) {
      throw new ServiceUnavailableException('系统角色尚未初始化，请先执行种子脚本');
    }

    const userId = randomUUID();
    const userRoleId = randomUUID();
    await this.db.transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO app_users (id, miaoda_user_id, name, account, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'active', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))`,
        [userId, platformUserId, name || '系统管理员', platformUserId],
      );
      await conn.execute(
        `INSERT INTO user_roles (id, user_id, role_id, scope_company_id, created_at)
         VALUES (?, ?, ?, NULL, CURRENT_TIMESTAMP(3))`,
        [userRoleId, userId, role.id],
      );
      await conn.execute(
        `INSERT INTO audit_logs
          (id, operator_id, operator_name, action, module, object_type, object_id, result, remark, created_at)
         VALUES (?, ?, ?, 'bootstrap', 'users', 'app_user', ?, 'success', '首次登录引导创建系统管理员', CURRENT_TIMESTAMP(3))`,
        [randomUUID(), platformUserId, name || '系统管理员', userId],
      );
    });

    const created = await this.findAppUser(platformUserId);
    if (!created) {
      throw new ServiceUnavailableException('初始化用户失败');
    }
    this.logger.log(`首次登录引导：${platformUserId} -> ${created.id}`);
    return created;
  }

  async touchLastLogin(userId: string) {
    await this.db
      .execute(`UPDATE app_users SET last_login_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [userId])
      .catch(() => undefined);
  }
}
