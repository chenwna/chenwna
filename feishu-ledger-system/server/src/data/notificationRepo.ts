import { pool } from './db';

export const notificationRepo = {
  async create(ledgerId: string, recipientId: string, template: string) {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO notification_log (ledger_id, recipient_id, template, status)
       VALUES ($1, $2, $3, 'pending')
       RETURNING id`,
      [ledgerId, recipientId, template],
    );
    return rows[0].id;
  },

  async markSent(id: string) {
    await pool.query(
      `UPDATE notification_log
          SET status = 'sent', sent_at = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [id],
    );
  },

  async markFailed(id: string, errorMessage: string) {
    await pool.query(
      `UPDATE notification_log
          SET status = 'failed', error_message = $1
        WHERE id = $2`,
      [errorMessage, id],
    );
  },
};
