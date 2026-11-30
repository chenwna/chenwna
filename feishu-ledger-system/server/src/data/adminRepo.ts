import type pg from 'pg';
import { pool, withTransaction } from './db';
import { AppError, ErrorCode } from '../shared/errors';

export interface CategoryInput {
  code: string;
  name: string;
  prefix: string;
  enabled?: boolean;
  sortOrder?: number;
}

export interface ApproverInput {
  categoryId: string | null;
  approverOpenId: string;
  approverName: string;
  priority?: number;
  enabled?: boolean;
}

export interface RoleBindingInput {
  role: 'admin' | 'approver' | 'member';
  subjectType: 'user' | 'department';
  subjectId: string;
  subjectName?: string | null;
}

export interface FieldPermissionInput {
  role: 'admin' | 'approver' | 'member';
  fieldKey: string;
  canView: boolean;
  canEdit: boolean;
}

export const adminRepo = {
  async listCategories(includeDisabled: boolean) {
    const { rows } = await pool.query(
      `SELECT id, code, name, prefix, enabled, sort_order,
              _created_at, _updated_at
         FROM ledger_category
        ${includeDisabled ? '' : 'WHERE enabled = TRUE'}
        ORDER BY sort_order, name`,
    );
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      prefix: row.prefix,
      enabled: row.enabled,
      sortOrder: row.sort_order,
      createdAt: row._created_at,
      updatedAt: row._updated_at,
    }));
  },

  async createCategory(input: CategoryInput, adminOpenId: string) {
    try {
      const { rows } = await pool.query(
        `INSERT INTO ledger_category (
           code, name, prefix, enabled, sort_order, _created_by, _updated_by
         ) VALUES (
           $1, $2, $3, $4, $5,
           ROW($6)::user_profile, ROW($6)::user_profile
         )
         RETURNING id, code, name, prefix, enabled, sort_order`,
        [
          input.code,
          input.name,
          input.prefix,
          input.enabled ?? true,
          input.sortOrder ?? 0,
          adminOpenId,
        ],
      );
      return rows[0];
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new AppError(ErrorCode.VALIDATION, '类别编码或编号前缀已存在');
      }
      throw err;
    }
  },

  async updateCategory(
    id: string,
    input: Partial<CategoryInput>,
    adminOpenId: string,
  ) {
    const { rows } = await pool.query(
      `UPDATE ledger_category SET
         name = COALESCE($1, name),
         prefix = COALESCE($2, prefix),
         enabled = COALESCE($3, enabled),
         sort_order = COALESCE($4, sort_order),
         _updated_at = CURRENT_TIMESTAMP,
         _updated_by = ROW($5)::user_profile
       WHERE id = $6
       RETURNING id, code, name, prefix, enabled, sort_order`,
      [
        input.name ?? null,
        input.prefix ?? null,
        input.enabled ?? null,
        input.sortOrder ?? null,
        adminOpenId,
        id,
      ],
    );
    if (!rows[0]) {
      throw new AppError(ErrorCode.NOT_FOUND, '台账类别不存在', 404);
    }
    return rows[0];
  },

  async listApprovers() {
    const { rows } = await pool.query(
      `SELECT a.id, a.category_id, c.name AS category_name,
              a.approver_open_id, a.approver_name, a.priority, a.enabled
         FROM approval_assignment a
         LEFT JOIN ledger_category c ON c.id = a.category_id
        ORDER BY (a.category_id IS NULL), c.sort_order, a.priority`,
    );
    return rows.map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      categoryName: row.category_name,
      approverOpenId: row.approver_open_id,
      approverName: row.approver_name,
      priority: row.priority,
      enabled: row.enabled,
    }));
  },

  async saveApprovers(inputs: ApproverInput[], adminOpenId: string) {
    await withTransaction(async (client: pg.PoolClient) => {
      await client.query('DELETE FROM approval_assignment');
      for (const input of inputs) {
        await client.query(
          `INSERT INTO approval_assignment (
             category_id, approver_open_id, approver_name, priority, enabled,
             _created_by, _updated_by
           ) VALUES (
             $1, $2, $3, $4, $5,
             ROW($6)::user_profile, ROW($6)::user_profile
           )`,
          [
            input.categoryId,
            input.approverOpenId,
            input.approverName,
            input.priority ?? 0,
            input.enabled ?? true,
            adminOpenId,
          ],
        );
      }
    });
  },

  async listRoleBindings() {
    const { rows } = await pool.query(
      `SELECT id, role, subject_type, subject_id, subject_name, enabled, _created_at
         FROM app_role_binding
        ORDER BY role, subject_name, subject_id`,
    );
    return rows.map((row) => ({
      id: row.id,
      role: row.role,
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      subjectName: row.subject_name,
      enabled: row.enabled,
      createdAt: row._created_at,
    }));
  },

  async addRoleBinding(input: RoleBindingInput, adminOpenId: string) {
    try {
      const { rows } = await pool.query(
        `INSERT INTO app_role_binding (
           role, subject_type, subject_id, subject_name, enabled,
           _created_by, _updated_by
         ) VALUES (
           $1, $2, $3, $4, TRUE,
           ROW($5)::user_profile, ROW($5)::user_profile
         )
         RETURNING id, role, subject_type, subject_id, subject_name, enabled`,
        [
          input.role,
          input.subjectType,
          input.subjectId,
          input.subjectName ?? null,
          adminOpenId,
        ],
      );
      return rows[0];
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new AppError(ErrorCode.VALIDATION, '该角色绑定已存在');
      }
      throw err;
    }
  },

  async deleteRoleBinding(id: string) {
    const result = await pool.query(
      `DELETE FROM app_role_binding WHERE id = $1`,
      [id],
    );
    if (result.rowCount === 0) {
      throw new AppError(ErrorCode.NOT_FOUND, '角色绑定不存在', 404);
    }
  },

  async listFieldPermissions() {
    const { rows } = await pool.query(
      `SELECT role, field_key, can_view, can_edit
         FROM field_permission
        ORDER BY role, field_key`,
    );
    return rows.map((row) => ({
      role: row.role,
      fieldKey: row.field_key,
      canView: row.can_view,
      canEdit: row.can_edit,
    }));
  },

  async saveFieldPermissions(
    inputs: FieldPermissionInput[],
    adminOpenId: string,
  ) {
    await withTransaction(async (client: pg.PoolClient) => {
      for (const input of inputs) {
        await client.query(
          `INSERT INTO field_permission (
             role, field_key, can_view, can_edit,
             _created_by, _updated_by
           ) VALUES (
             $1, $2, $3, $4,
             ROW($5)::user_profile, ROW($5)::user_profile
           )
           ON CONFLICT (role, field_key) DO UPDATE SET
             can_view = EXCLUDED.can_view,
             can_edit = EXCLUDED.can_edit,
             _updated_at = CURRENT_TIMESTAMP,
             _updated_by = EXCLUDED._updated_by`,
          [
            input.role,
            input.fieldKey,
            input.canView,
            input.canEdit,
            adminOpenId,
          ],
        );
      }
    });
  },
};
