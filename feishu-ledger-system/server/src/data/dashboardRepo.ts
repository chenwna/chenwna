import { pool } from './db';
import { buildLedgerWhere } from './ledgerQuery';
import type { CurrentUser } from '../permission/roles';

export const dashboardRepo = {
  async summary(user: CurrentUser) {
    const { where, params } = buildLedgerWhere(user, {});
    const { rows } = await pool.query<{
      total: number;
      today_new: number;
      pending_count: number;
      month_amount: string;
    }>(
      `WITH scoped AS (
         SELECT l.* FROM ledger l WHERE ${where}
       )
       SELECT
         count(*)::int AS total,
         count(*) FILTER (
           WHERE (_created_at AT TIME ZONE 'Asia/Shanghai')::date
               = (now() AT TIME ZONE 'Asia/Shanghai')::date
         )::int AS today_new,
         count(*) FILTER (WHERE status = 'pending')::int AS pending_count,
         COALESCE(sum(amount) FILTER (
           WHERE status = 'approved'
             AND occurred_date >= date_trunc('month', CURRENT_DATE)::date
             AND occurred_date <  (date_trunc('month', CURRENT_DATE) + interval '1 month')::date
         ), 0)::text AS month_amount
       FROM scoped`,
      params,
    );
    return rows[0];
  },

  async categoryStats(user: CurrentUser) {
    const { where, params } = buildLedgerWhere(user, {});
    const { rows } = await pool.query<{
      id: string;
      name: string;
      total: number;
      pending: number;
    }>(
      `SELECT c.id, c.name,
              count(l.id)::int AS total,
              count(l.id) FILTER (WHERE l.status = 'pending')::int AS pending
         FROM ledger_category c
         LEFT JOIN ledger l
           ON l.category_id = c.id
          AND (${where})
        WHERE c.enabled = TRUE
        GROUP BY c.id, c.name, c.sort_order
        ORDER BY c.sort_order`,
      params,
    );
    return rows;
  },

  async recent(user: CurrentUser, limit = 5) {
    const { where, params } = buildLedgerWhere(user, {});
    const { rows } = await pool.query(
      `SELECT l.id, l.ledger_no, c.name AS category_name,
              to_char(l.occurred_date, 'YYYY-MM-DD') AS occurred_date,
              l.amount::text AS amount, l.handler_name, l.status,
              l._created_at
         FROM ledger l
         JOIN ledger_category c ON c.id = l.category_id
        WHERE ${where}
        ORDER BY l._created_at DESC
        LIMIT ${Number(limit) || 5}`,
      params,
    );
    return rows;
  },
};
