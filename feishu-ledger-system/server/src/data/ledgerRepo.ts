import type pg from 'pg';
import { pool } from './db';
import type { CurrentUser } from '../permission/roles';
import {
  buildLedgerOrderBy,
  buildLedgerWhere,
  type LedgerFilter,
} from './ledgerQuery';

export type LedgerRow = Record<string, any>;

const BASE_COLUMNS = `
  l.id,
  l.ledger_no,
  l.category_id,
  c.name AS category_name,
  to_char(l.occurred_date, 'YYYY-MM-DD') AS occurred_date,
  l.amount::text AS amount,
  l.handler_id,
  l.handler_name,
  l.department_id,
  l.department_name,
  l.project,
  l.counterparty,
  l.remark,
  l.extra,
  l.status,
  l.current_approver_id,
  l.current_approver_name,
  l.submitted_at,
  l.approved_at,
  l.rejected_at,
  l.voided_at,
  l.version,
  (l._created_by).user_id AS created_by,
  l._created_at,
  (l._updated_by).user_id AS updated_by,
  l._updated_at
`;

export interface CreateLedgerData {
  ledgerNo: string;
  categoryId: string;
  occurredDate: string;
  amount: number;
  handlerId: string;
  handlerName: string;
  departmentId: string | null;
  departmentName: string | null;
  project: string | null;
  counterparty: string | null;
  remark: string | null;
  createdBy: string;
}

export interface UpdateLedgerPatch {
  categoryId?: string;
  occurredDate?: string;
  amount?: number;
  handlerId?: string;
  handlerName?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  project?: string | null;
  counterparty?: string | null;
  remark?: string | null;
  userId: string;
}

export const ledgerRepo = {
  async page(user: CurrentUser, filter: LedgerFilter, page: number, pageSize: number) {
    const { where, params } = buildLedgerWhere(user, filter);
    const offset = (page - 1) * pageSize;

    const countSql = `SELECT count(*)::int AS total FROM ledger l WHERE ${where}`;
    const listSql = `
      SELECT ${BASE_COLUMNS}
        FROM ledger l
        JOIN ledger_category c ON c.id = l.category_id
       WHERE ${where}
       ORDER BY ${buildLedgerOrderBy(filter)}
       LIMIT ${pageSize} OFFSET ${offset}
    `;

    const [countRes, listRes] = await Promise.all([
      pool.query<{ total: number }>(countSql, params),
      pool.query<LedgerRow>(listSql, params),
    ]);

    return {
      items: listRes.rows,
      page,
      pageSize,
      total: countRes.rows[0]?.total ?? 0,
      totalPages: Math.ceil((countRes.rows[0]?.total ?? 0) / pageSize),
    };
  },

  async findByIdScoped(user: CurrentUser, id: string): Promise<LedgerRow | null> {
    const { where, params } = buildLedgerWhere(user, {});
    const idPlaceholder = `$${params.length + 1}`;
    const { rows } = await pool.query<LedgerRow>(
      `SELECT ${BASE_COLUMNS}
         FROM ledger l
         JOIN ledger_category c ON c.id = l.category_id
        WHERE ${where} AND l.id = ${idPlaceholder}`,
      [...params, id],
    );
    return rows[0] ?? null;
  },

  async findRawById(client: pg.PoolClient, id: string): Promise<LedgerRow | null> {
    const { rows } = await client.query<LedgerRow>(
      `SELECT l.*, (l._created_by).user_id AS created_by
         FROM ledger l
        WHERE l.id = $1 AND l.deleted_at IS NULL
        FOR UPDATE`,
      [id],
    );
    return rows[0] ?? null;
  },

  async insert(client: pg.PoolClient, data: CreateLedgerData): Promise<LedgerRow> {
    const { rows } = await client.query<LedgerRow>(
      `INSERT INTO ledger (
         ledger_no, category_id, occurred_date, amount,
         handler_id, handler_name, department_id, department_name,
         project, counterparty, remark, status,
         _created_by, _updated_by
       ) VALUES (
         $1, $2, $3, $4,
         $5, $6, $7, $8,
         $9, $10, $11, 'draft',
         ROW($12)::user_profile, ROW($12)::user_profile
       )
       RETURNING id, ledger_no, status, version, amount::text AS amount,
                 category_id, to_char(occurred_date, 'YYYY-MM-DD') AS occurred_date`,
      [
        data.ledgerNo,
        data.categoryId,
        data.occurredDate,
        data.amount,
        data.handlerId,
        data.handlerName,
        data.departmentId,
        data.departmentName,
        data.project,
        data.counterparty,
        data.remark,
        data.createdBy,
      ],
    );
    return rows[0];
  },

  async update(
    client: pg.PoolClient,
    id: string,
    version: number,
    patch: UpdateLedgerPatch,
  ): Promise<LedgerRow | null> {
    const COLUMNS: Record<string, string> = {
      categoryId: 'category_id',
      occurredDate: 'occurred_date',
      amount: 'amount',
      handlerId: 'handler_id',
      handlerName: 'handler_name',
      departmentId: 'department_id',
      departmentName: 'department_name',
      project: 'project',
      counterparty: 'counterparty',
      remark: 'remark',
    };

    const sets: string[] = [];
    const params: unknown[] = [];
    const p = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };

    for (const [key, column] of Object.entries(COLUMNS)) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        const value = (patch as unknown as Record<string, unknown>)[key];
        if (value !== undefined) {
          sets.push(`${column} = ${p(value)}`);
        }
      }
    }

    sets.push(
      'version = version + 1',
      '_updated_at = CURRENT_TIMESTAMP',
      `_updated_by = ROW(${p(patch.userId)})::user_profile`,
    );

    const { rows } = await client.query<LedgerRow>(
      `UPDATE ledger
          SET ${sets.join(', ')}
        WHERE id = ${p(id)}
          AND version = ${p(version)}
          AND status IN ('draft', 'rejected')
          AND deleted_at IS NULL
        RETURNING id, ledger_no, status, version,
                  amount::text AS amount,
                  to_char(occurred_date, 'YYYY-MM-DD') AS occurred_date`,
      params,
    );
    return rows[0] ?? null;
  },

  async submit(
    client: pg.PoolClient,
    id: string,
    version: number,
    approver: { openId: string; name: string },
    userId: string,
  ): Promise<LedgerRow | null> {
    const { rows } = await client.query<LedgerRow>(
      `UPDATE ledger SET
         status = 'pending',
         current_approver_id = $1,
         current_approver_name = $2,
         submitted_at = CURRENT_TIMESTAMP,
         version = version + 1,
         _updated_at = CURRENT_TIMESTAMP,
         _updated_by = ROW($3)::user_profile
       WHERE id = $4
         AND version = $5
         AND status IN ('draft', 'rejected')
         AND deleted_at IS NULL
       RETURNING id, ledger_no, category_id, status, version,
                 amount::text AS amount, handler_id, handler_name,
                 (_created_by).user_id AS created_by`,
      [approver.openId, approver.name, userId, id, version],
    );
    return rows[0] ?? null;
  },

  async approve(
    client: pg.PoolClient,
    id: string,
    version: number,
    user: CurrentUser,
    isAdminUser: boolean,
  ): Promise<LedgerRow | null> {
    const { rows } = await client.query<LedgerRow>(
      `UPDATE ledger SET
         status = 'approved',
         approved_at = CURRENT_TIMESTAMP,
         current_approver_id = NULL,
         current_approver_name = NULL,
         version = version + 1,
         _updated_at = CURRENT_TIMESTAMP,
         _updated_by = ROW($1)::user_profile
       WHERE id = $2
         AND version = $3
         AND status = 'pending'
         AND deleted_at IS NULL
         AND (current_approver_id = $1 OR $4::boolean)
       RETURNING id, ledger_no, category_id, status, version,
                 amount::text AS amount, handler_id, handler_name,
                 (_created_by).user_id AS created_by`,
      [user.openId, id, version, isAdminUser],
    );
    return rows[0] ?? null;
  },

  async reject(
    client: pg.PoolClient,
    id: string,
    version: number,
    user: CurrentUser,
    isAdminUser: boolean,
  ): Promise<LedgerRow | null> {
    const { rows } = await client.query<LedgerRow>(
      `UPDATE ledger SET
         status = 'rejected',
         rejected_at = CURRENT_TIMESTAMP,
         current_approver_id = NULL,
         current_approver_name = NULL,
         version = version + 1,
         _updated_at = CURRENT_TIMESTAMP,
         _updated_by = ROW($1)::user_profile
       WHERE id = $2
         AND version = $3
         AND status = 'pending'
         AND deleted_at IS NULL
         AND (current_approver_id = $1 OR $4::boolean)
       RETURNING id, ledger_no, category_id, status, version,
                 amount::text AS amount, handler_id, handler_name,
                 (_created_by).user_id AS created_by`,
      [user.openId, id, version, isAdminUser],
    );
    return rows[0] ?? null;
  },

  async void(
    client: pg.PoolClient,
    id: string,
    version: number,
    user: CurrentUser,
  ): Promise<LedgerRow | null> {
    const { rows } = await client.query<LedgerRow>(
      `UPDATE ledger SET
         status = 'voided',
         voided_at = CURRENT_TIMESTAMP,
         version = version + 1,
         _updated_at = CURRENT_TIMESTAMP,
         _updated_by = ROW($1)::user_profile
       WHERE id = $2
         AND version = $3
         AND status = 'approved'
         AND deleted_at IS NULL
       RETURNING id, ledger_no, category_id, status, version,
                 amount::text AS amount, handler_id, handler_name,
                 (_created_by).user_id AS created_by`,
      [user.openId, id, version],
    );
    return rows[0] ?? null;
  },

  async softDelete(
    client: pg.PoolClient,
    id: string,
    user: CurrentUser,
    reason: string | null,
  ): Promise<void> {
    await client.query(
      `UPDATE ledger SET
         deleted_at = CURRENT_TIMESTAMP,
         deleted_by = ROW($1)::user_profile,
         delete_reason = $2,
         version = version + 1,
         _updated_at = CURRENT_TIMESTAMP,
         _updated_by = ROW($1)::user_profile
       WHERE id = $3`,
      [user.openId, reason, id],
    );
  },

  async listForExport(
    user: CurrentUser,
    filter: LedgerFilter,
    limit: number,
  ): Promise<LedgerRow[]> {
    const { where, params } = buildLedgerWhere(user, filter);
    const { rows } = await pool.query<LedgerRow>(
      `SELECT l.ledger_no,
              c.name AS category_name,
              to_char(l.occurred_date, 'YYYY-MM-DD') AS occurred_date,
              l.amount::text AS amount,
              l.handler_name,
              l.department_name,
              l.project,
              l.counterparty,
              l.status,
              l.remark
         FROM ledger l
         JOIN ledger_category c ON c.id = l.category_id
        WHERE ${where}
        ORDER BY ${buildLedgerOrderBy(filter)}
        LIMIT ${limit}`,
      params,
    );
    return rows;
  },
};
