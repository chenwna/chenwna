import type pg from 'pg';
import { pool } from './db';
import { AppError, ErrorCode } from '../shared/errors';
import type { CurrentUser } from '../permission/roles';

export interface AttachmentRow {
  id: string;
  ledger_id: string | null;
  file_name: string;
  file_url: string;
  file_size: string;
  mime_type: string | null;
  uploaded_by: string | null;
  _created_at: string;
}

export const attachmentRepo = {
  async insert(
    client: pg.PoolClient,
    data: {
      fileName: string;
      fileUrl: string;
      fileSize: number;
      mimeType: string | null;
      uploadedBy: string;
    },
  ): Promise<AttachmentRow> {
    const { rows } = await client.query<AttachmentRow>(
      `INSERT INTO ledger_attachment (
         ledger_id, file_name, file_url, file_size, mime_type, uploaded_by,
         _created_by, _updated_by
       ) VALUES (
         NULL, $1, $2, $3, $4, ROW($5)::user_profile,
         ROW($5)::user_profile, ROW($5)::user_profile
       )
       RETURNING id, ledger_id, file_name, file_url, file_size::text AS file_size,
                 mime_type, (uploaded_by).user_id AS uploaded_by, _created_at`,
      [data.fileName, data.fileUrl, data.fileSize, data.mimeType, data.uploadedBy],
    );
    return rows[0];
  },

  async findById(id: string): Promise<AttachmentRow | null> {
    const { rows } = await pool.query<AttachmentRow>(
      `SELECT id, ledger_id, file_name, file_url, file_size::text AS file_size,
              mime_type, (uploaded_by).user_id AS uploaded_by, _created_at
         FROM ledger_attachment
        WHERE id = $1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async listByLedger(ledgerId: string): Promise<AttachmentRow[]> {
    const { rows } = await pool.query<AttachmentRow>(
      `SELECT id, ledger_id, file_name, file_url, file_size::text AS file_size,
              mime_type, (uploaded_by).user_id AS uploaded_by, _created_at
         FROM ledger_attachment
        WHERE ledger_id = $1
        ORDER BY _created_at ASC`,
      [ledgerId],
    );
    return rows;
  },

  async bind(
    client: pg.PoolClient,
    ledgerId: string,
    attachmentIds: string[],
    user: CurrentUser,
  ): Promise<number> {
    if (attachmentIds.length === 0) return 0;
    const result = await client.query(
      `UPDATE ledger_attachment
          SET ledger_id = $1,
              _updated_at = CURRENT_TIMESTAMP,
              _updated_by = ROW($2)::user_profile
        WHERE id = ANY($3::uuid[])
          AND ledger_id IS NULL
          AND (uploaded_by).user_id = $2`,
      [ledgerId, user.openId, attachmentIds],
    );
    return result.rowCount ?? 0;
  },

  async assertAccessible(
    id: string,
    canViewLedger: (ledgerId: string) => Promise<boolean>,
  ): Promise<AttachmentRow> {
    const attachment = await this.findById(id);
    if (!attachment) {
      throw new AppError(ErrorCode.NOT_FOUND, '附件不存在', 404);
    }
    if (attachment.ledger_id) {
      const allowed = await canViewLedger(attachment.ledger_id);
      if (!allowed) {
        throw new AppError(ErrorCode.LEDGER_FORBIDDEN, '无权查看该附件', 403);
      }
    }
    return attachment;
  },
};
