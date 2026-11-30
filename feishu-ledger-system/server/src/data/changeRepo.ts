import type pg from 'pg';
import { pool } from './db';
import type { CurrentUser } from '../permission/roles';

export interface ChangeRow {
  id: string;
  ledger_id: string;
  action: string;
  before_data: unknown;
  after_data: unknown;
  operator_id: string;
  operator_name: string;
  _created_at: string;
}

export const changeRepo = {
  async append(
    client: pg.PoolClient,
    ledgerId: string,
    action: string,
    beforeData: unknown,
    afterData: unknown,
    user: CurrentUser,
  ): Promise<void> {
    await client.query(
      `INSERT INTO ledger_change (
         ledger_id, action, before_data, after_data,
         operator_id, operator_name, _created_by, _updated_by
       ) VALUES (
         $1, $2, $3::jsonb, $4::jsonb,
         $5, $6, ROW($5)::user_profile, ROW($5)::user_profile
       )`,
      [
        ledgerId,
        action,
        beforeData == null ? null : JSON.stringify(beforeData),
        afterData == null ? null : JSON.stringify(afterData),
        user.openId,
        user.name,
      ],
    );
  },

  async list(
    ledgerId: string,
    limit = 20,
    offset = 0,
  ): Promise<{ items: ChangeRow[]; total: number }> {
    const [countRes, listRes] = await Promise.all([
      pool.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM ledger_change WHERE ledger_id = $1`,
        [ledgerId],
      ),
      pool.query<ChangeRow>(
        `SELECT id, ledger_id, action, before_data, after_data,
                operator_id, operator_name, _created_at
           FROM ledger_change
          WHERE ledger_id = $1
          ORDER BY _created_at DESC, id DESC
          LIMIT $2 OFFSET $3`,
        [ledgerId, limit, offset],
      ),
    ]);
    return {
      items: listRes.rows,
      total: countRes.rows[0]?.total ?? 0,
    };
  },
};
