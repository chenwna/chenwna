import { config } from '../config';
import { AppError, ErrorCode } from '../shared/errors';
import { pool } from './db';
import type { CurrentUser, Role } from '../permission/roles';
import {
  fetchDepartmentUsers,
  fetchFeishuUser,
  type FeishuUser,
} from '../integration/feishuContact';

interface UserRow {
  open_id: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  department_ids: string[] | null;
  primary_department_id: string | null;
  primary_department_name: string | null;
  status: string;
}

async function findRow(openId: string): Promise<UserRow | null> {
  const { rows } = await pool.query<UserRow>(
    `SELECT open_id, name, email, avatar_url, department_ids,
            primary_department_id, primary_department_name, status
       FROM app_user
      WHERE open_id = $1`,
    [openId],
  );
  return rows[0] ?? null;
}

async function resolveRoles(
  openId: string,
  departmentIds: string[],
): Promise<Role[]> {
  const { rows } = await pool.query<{ role: Role }>(
    `SELECT DISTINCT role
       FROM app_role_binding
      WHERE enabled = TRUE
        AND (
          (subject_type = 'user' AND subject_id = $1)
          OR (subject_type = 'department' AND subject_id = ANY($2::text[]))
        )`,
    [openId, departmentIds],
  );
  return rows.map((row) => row.role);
}

async function upsertUser(user: FeishuUser): Promise<void> {
  await pool.query(
    `INSERT INTO app_user (
       open_id, union_id, name, email, avatar_url, department_ids,
       primary_department_id, primary_department_name, status, synced_at,
       _created_by, _updated_by
     ) VALUES (
       $1, $2, $3, $4, $5, $6::jsonb, $7, $8, 'active', CURRENT_TIMESTAMP,
       ROW($1)::user_profile, ROW($1)::user_profile
     )
     ON CONFLICT (open_id) DO UPDATE SET
       name = EXCLUDED.name,
       email = EXCLUDED.email,
       avatar_url = EXCLUDED.avatar_url,
       department_ids = EXCLUDED.department_ids,
       primary_department_id = EXCLUDED.primary_department_id,
       primary_department_name = EXCLUDED.primary_department_name,
       status = 'active',
       synced_at = CURRENT_TIMESTAMP,
       _updated_at = CURRENT_TIMESTAMP`,
    [
      user.openId,
      user.unionId ?? null,
      user.name,
      user.email ?? null,
      user.avatarUrl ?? null,
      JSON.stringify(user.departmentIds),
      user.primaryDepartmentId ?? null,
      user.primaryDepartmentName ?? null,
    ],
  );
}

export const userRepo = {
  async ensureByOpenId(openId: string): Promise<CurrentUser> {
    let row = await findRow(openId);

    if (!row) {
      const feishuUser = await fetchFeishuUser(openId);
      if (!feishuUser) {
        throw new AppError(
          ErrorCode.UNAUTHENTICATED,
          '用户不存在或尚未同步到台账系统',
          401,
        );
      }
      await upsertUser(feishuUser);
      row = await findRow(openId);
    }

    if (!row) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, '用户不存在', 401);
    }

    const departmentIds = row.department_ids ?? [];
    const roles = await resolveRoles(openId, departmentIds);
    if (
      config.bootstrapAdminOpenId === openId &&
      !roles.includes('admin')
    ) {
      roles.push('admin');
    }

    return {
      openId: row.open_id,
      name: row.name,
      email: row.email,
      avatarUrl: row.avatar_url,
      departmentIds,
      primaryDepartmentId: row.primary_department_id,
      primaryDepartmentName: row.primary_department_name,
      roles,
    };
  },

  async search(keyword: string) {
    const { rows } = await pool.query(
      `SELECT open_id, name, email, primary_department_id, primary_department_name,
              department_ids
         FROM app_user
        WHERE status = 'active'
          AND ($1 = '' OR name ILIKE $2 OR email ILIKE $2)
        ORDER BY name
        LIMIT 20`,
      [keyword, `%${keyword}%`],
    );
    return rows.map((row) => ({
      openId: row.open_id,
      name: row.name,
      email: row.email,
      departmentId: row.primary_department_id,
      departmentName: row.primary_department_name,
      departmentIds: row.department_ids ?? [],
    }));
  },

  async listAll() {
    const { rows } = await pool.query(
      `SELECT open_id, name, email, primary_department_id, primary_department_name
         FROM app_user
        WHERE status = 'active'
        ORDER BY primary_department_name, name`,
    );
    return rows.map((row) => ({
      openId: row.open_id,
      name: row.name,
      email: row.email,
      departmentId: row.primary_department_id,
      departmentName: row.primary_department_name,
    }));
  },

  async listDepartments() {
    const { rows } = await pool.query<{ id: string; name: string }>(
      `SELECT DISTINCT primary_department_id AS id,
              primary_department_name AS name
         FROM app_user
        WHERE status = 'active'
          AND primary_department_id IS NOT NULL
        ORDER BY name`,
    );
    return rows;
  },

  async syncFromFeishu(): Promise<{ synced: number; mode: 'feishu' | 'local' }> {
    if (!config.feishuAppId || !config.feishuAppSecret) {
      const { rows } = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM app_user WHERE status = 'active'`,
      );
      return { synced: Number(rows[0]?.count ?? 0), mode: 'local' };
    }

    const { rows } = await pool.query<{ config_value: { department_ids?: string[] } }>(
      `SELECT config_value FROM system_config WHERE config_key = 'contact_sync_scope'`,
    );
    const configured = rows[0]?.config_value?.department_ids ?? [];
    const departmentIds = configured.length > 0 ? configured : ['0'];

    let synced = 0;
    for (const departmentId of departmentIds) {
      const users = await fetchDepartmentUsers(departmentId);
      for (const user of users) {
        await upsertUser(user);
        synced += 1;
      }
    }
    return { synced, mode: 'feishu' };
  },
};
