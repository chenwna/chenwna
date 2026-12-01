import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import nodemailer, { Transporter } from 'nodemailer';
import { MysqlService } from '../../database/mysql.service';

export interface NotificationContext {
  applicationId?: string | null;
  offerId?: string | null;
  candidateId?: string | null;
  recipientName?: string | null;
  recipientEmail?: string | null;
  senderId?: string | null;
}

interface TemplateRow {
  id: string; code: string; name: string; subject: string | null; body: string; channels: unknown; enabled: number;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private transporter: Transporter | null = null;
  constructor(private readonly db: MysqlService) {}

  isEmailConfigured() { return Boolean(process.env.SMTP_HOST && (process.env.SMTP_FROM || process.env.SMTP_USER)); }

  getChannelStatus() {
    return {
      emailConfigured: this.isEmailConfigured(),
      smtpHost: process.env.SMTP_HOST || null,
      smtpPort: process.env.SMTP_PORT || null,
      from: process.env.SMTP_FROM || null,
    };
  }

  private getTransporter() {
    if (!this.isEmailConfigured()) return null;
    if (!this.transporter) {
      const port = Number(process.env.SMTP_PORT || 465);
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST, port, secure: port === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
      });
    }
    return this.transporter;
  }

  render(text: string, vars: Record<string, unknown>) {
    return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => (vars[key] == null ? '' : String(vars[key])));
  }

  private parseChannels(channels: unknown): string[] {
    if (Array.isArray(channels)) return channels.map(String);
    if (typeof channels === 'string') {
      try { const p = JSON.parse(channels); return Array.isArray(p) ? p.map(String) : ['email']; } catch { return ['email']; }
    }
    return ['email'];
  }

  async send(templateCode: string, vars: Record<string, unknown>, ctx: NotificationContext): Promise<string[]> {
    const tpl = await this.db.queryOne<TemplateRow>(`SELECT * FROM notification_templates WHERE code = ? LIMIT 1`, [templateCode]);
    if (!tpl || !tpl.enabled) { this.logger.warn(`通知模板不存在或已禁用：${templateCode}`); return []; }
    const subject = this.render(tpl.subject || tpl.name, vars);
    const body = this.render(tpl.body, vars);
    const ids: string[] = [];
    for (const channel of this.parseChannels(tpl.channels)) {
      const id = randomUUID();
      ids.push(id);
      await this.db.execute(
        `INSERT INTO notifications
          (id, template_code, application_id, offer_id, candidate_id, recipient_name, recipient_email,
           channel, subject, body, sender_id, status, retry_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, CURRENT_TIMESTAMP(3))`,
        [id, templateCode, ctx.applicationId || null, ctx.offerId || null, ctx.candidateId || null,
          ctx.recipientName || null, ctx.recipientEmail || null, channel, subject, body, ctx.senderId || null,
          channel === 'inapp' ? 'sent' : 'pending'],
      );
      if (channel === 'inapp') await this.db.execute(`UPDATE notifications SET sent_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [id]);
      else await this.deliver(id, ctx.recipientEmail || null, subject, body);
    }
    return ids;
  }

  async deliver(id: string, to: string | null, subject: string, body: string) {
    if (!this.isEmailConfigured()) {
      await this.db.execute(`UPDATE notifications SET status = 'channel_unconfigured', failure_reason = ? WHERE id = ?`,
        ['SMTP 未配置，通知仅保留站内记录', id]);
      return;
    }
    if (!to) {
      await this.db.execute(`UPDATE notifications SET status = 'failed', failure_reason = ? WHERE id = ?`, ['候选人未提供邮箱', id]);
      return;
    }
    try {
      const transporter = this.getTransporter();
      if (!transporter) throw new Error('SMTP transporter unavailable');
      await transporter.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, html: body.replace(/\n/g, '<br/>'), text: body });
      await this.db.execute(`UPDATE notifications SET status = 'sent', sent_at = CURRENT_TIMESTAMP(3), failure_reason = NULL WHERE id = ?`, [id]);
    } catch (error) {
      await this.db.execute(`UPDATE notifications SET status = 'failed', failure_reason = ? WHERE id = ?`,
        [String((error as Error).message || error).slice(0, 500), id]);
    }
  }

  async resend(id: string) {
    const row = await this.db.queryOne<{ id: string; recipient_email: string | null; subject: string | null; body: string | null; channel: string }>(
      `SELECT id, recipient_email, subject, body, channel FROM notifications WHERE id = ? LIMIT 1`, [id],
    );
    if (!row) return null;
    if (row.channel !== 'email') return { ok: false, message: '仅邮件通知支持重发' };
    await this.db.execute(`UPDATE notifications SET retry_count = retry_count + 1, status = 'pending' WHERE id = ?`, [id]);
    await this.deliver(id, row.recipient_email, row.subject || '', row.body || '');
    const updated = await this.db.queryOne(`SELECT status, failure_reason FROM notifications WHERE id = ?`, [id]);
    return { ok: true, ...updated };
  }
}
