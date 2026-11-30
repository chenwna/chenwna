import type pg from 'pg';
import { pool } from './db';
import type { CurrentUser } from '../permission/roles';
import { isAdmin } from '../permission/roles';

export interface ApprovalRow {
  id: string;
  ledger_id: string;
  action: string;
  from_status: string | null;
  to_status: string | null;
  operator_id: string;
  operator_name: string;
  comment_text: string | null;
  _created_at: string;
}

const LEDGER_SUMMARY_COLUMNS = `
  l.id, l.ledger_no, l.category_id, c.name AS category_name,
  to_char(l.occurred_date, 'YYYY-MM-DD') AS occurred_date,
  l.amount::text AS amount, l.handler_id, l.handler_name,
  l.department_id, l.department_name, l.project, l.counterparty,
  l.status, l.current_approver_id, l.current_approver_name,
  l.version, l.submitted_at,
  (l._created_by).user_id AS created_by,
  l._created_at, l._updated_at
`;

export const approvalRepo = {
  async resolveApprover(
    client: pg.PoolClient,
    categoryId: string,
  ): Promise<{ openId: string; name: string } | null> {
    const { rows } = await client.query<{
      approver_open_id: string;
      approver_name: string;
    }>(
      `SELECT approver_open_id, approver_name
         FROM approval_assignment
        WHERE enabled = TRUE
          AND (category_id = $1 OR category_id IS NULL)
        ORDER BY (category_id IS NULL), priority ASC
        LIMIT 1`,
      [categoryId],
    );
    const row = rows[0];
    return row ? { openId: row.approver_open_id, name: row.approver_name } : null;
  },

  async insert(
    client: pg.PoolClient,
    data: {
      ledgerId: string;
      action: 'submit' | 'approve' | 'reject' | 'void';
      fromStatus: string | null;
      toStatus: string | null;
      operatorId: string;
      operatorName: string;
      comment?: string | null;
    },
  ): Promise<void> {
    await client.query(
      `INSERT INTO approval_record (
         ledger_id, action, from_status, to_status,
         operator_id, operator_name, comment_text,
         _created_by, _updated_by
       ) VALUES (
         $1, $2, $3, $4,
         $5, $6, $7,
         ROW($5)::user_profile, ROW($5)::user_profile
       )`,
      [
        data.ledgerId,
        data.action,
        data.fromStatus,
        data.toStatus,
        data.operatorId,
        data.operatorName,
        data.comment ?? null,
      ],
    );
  },

  async listByLedger(ledgerId: string): Promise<ApprovalRow[]> {
    const { rows } = await pool.query<ApprovalRow>(
      `SELECT id, ledger_id, action, from_status, to_status,
              operator_id, operator_name, comment_text, _created_at
         FROM approval_record
        WHERE ledger_id = $1
        ORDER BY _created_at ASC`,
      [ledgerId],
    );
    return rows;
  },

  async pending(
    user: CurrentUser,
    page: number,
    pageSize: number,
  ): Promise<{ items: any[]; total: number }> {
    const admin = isAdmin(user);
    const params: unknown[] = [user.openId, admin];
    const where = `
      l.deleted_at IS NULL
      AND l.status = 'pending'
      AND ($2::boolean OR l.current_approver_id = $1)
    `;
    const offset = (page - 1) * pageSize;

    const [countRes, listRes] = await Promise.all([
      pool.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM ledger l WHERE ${where}`,
        params,
      ),
      pool.query(
        `SELECT ${LEDGER_SUMMARY_COLUMNS}
           FROM ledger l
           JOIN ledger_category c ON c.id = l.category_id
          WHERE ${where}
          ORDER BY l.submitted_at ASC, l._created_at ASC
          LIMIT ${pageSize} OFFSET ${offset}`,
        params,
      ),
    ]);

    return {
      items: listRes.rows,
      total: countRes.rows[0]?.total ?? 0,
    };
  },

  async processed(
    user: CurrentUser,
    page: number,
    pageSize: number,
  ): Promise<{ items: any[]; total: number }> {
    const admin = isAdmin(user);
    const params: unknown[] = [user.openId, admin];
    const offset = (page - 1) * pageSize;
    const cte = `
      WITH latest AS (
        SELECT DISTINCT ON (ar.ledger_id)
               ar.ledger_id, ar.action, ar.comment_text,
               ar.operator_id, ar.operator_name,
               ar._created_at AS processed_at
          FROM approval_record ar
         WHERE ar.action IN ('approve', 'reject')
           AND ($2::boolean OR ar.operator_id = $1)
         ORDER BY ar.ledger_id, ar._created_at DESC
      )
    `;

    const [countRes, listRes] = await Promise.all([
      pool.query<{ total: number }>(
        `${cte}
         SELECT count(*)::int AS total
           FROM latest x
           JOIN ledger l ON l.id = x.ledger_id
          WHERE l.deleted_at IS NULL`,
        params,
      ),
      pool.query(
        `${cte}
         SELECT ${LEDGER_SUMMARY_COLUMNS},
                x.action AS my_action,
                x.comment_text AS my_comment,
                x.processed_at
           FROM latest x
           JOIN ledger l ON l.id = x.ledger_id
           JOIN ledger_category c ON c.id = l.category_id
          WHERE l.deleted_at IS NULL
          ORDER BY x.processed_at DESC
          LIMIT ${pageSize} OFFSET ${offset}`,
        params,
      ),
    ]);

    return {
      items: listRes.rows,
      total: countRes.rows[0]?.total ?? 0,
    };
  },
};
