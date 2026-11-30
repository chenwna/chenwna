import { pool } from '../data/db';
import { AppError, ErrorCode } from '../shared/errors';
import { hasRole, type CurrentUser } from './roles';

type FieldRule = { view: boolean; edit: boolean };

let matrix: Record<string, Record<string, FieldRule>> = {};

export async function loadFieldMatrix(): Promise<void> {
  const { rows } = await pool.query<{
    role: string;
    field_key: string;
    can_view: boolean;
    can_edit: boolean;
  }>('SELECT role, field_key, can_view, can_edit FROM field_permission');

  matrix = {};
  for (const row of rows) {
    matrix[row.role] ??= {};
    matrix[row.role][row.field_key] = {
      view: row.can_view,
      edit: row.can_edit,
    };
  }
}

export function canViewField(user: CurrentUser, fieldKey: string): boolean {
  if (hasRole(user, 'admin')) return true;
  return user.roles.some((role) => matrix[role]?.[fieldKey]?.view === true);
}

export function canEditField(user: CurrentUser, fieldKey: string): boolean {
  if (hasRole(user, 'admin')) return true;
  return user.roles.some((role) => matrix[role]?.[fieldKey]?.edit === true);
}

export function assertEditableFields(user: CurrentUser, keys: string[]): void {
  const denied = keys.filter((key) => !canEditField(user, key));
  if (denied.length > 0) {
    throw new AppError(
      ErrorCode.LEDGER_FORBIDDEN,
      `无权编辑字段：${denied.join(', ')}`,
      403,
    );
  }
}

export function getFieldMatrix(): Record<string, Record<string, FieldRule>> {
  return matrix;
}
