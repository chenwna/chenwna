import { Body, Controller, Get, NotFoundException, Param, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { MysqlService } from '../../database/mysql.service';
import { NotificationService } from '../../common/services/notification.service';
import { SettingsService } from '../../common/services/settings.service';
import { AuditService } from '../../common/services/audit.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { SETTING_KEYS } from '@shared/api.interface';
import { maskCandidate, parseJson } from '../shared/ats.util';

@Controller('api/admin')
@RequirePermissions('notification.manage')
export class NotificationsAdminController {
  constructor(
    private readonly db: MysqlService,
    private readonly notifications: NotificationService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get('notification-templates')
  async templates() {
    const rows = await this.db.query<any>(`SELECT * FROM notification_templates ORDER BY id ASC`);
    return rows.map((r) => ({ ...r, channels: parseJson<string[]>(r.channels, ['email']) }));
  }

  @Put('notification-templates/:code')
  async updateTemplate(@Param('code') code: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM notification_templates WHERE code = ?`, [code]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '通知模板不存在' });
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['name', 'scene', 'subject', 'body']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    if (body.channels !== undefined) { fields.push('channels = ?'); params.push(JSON.stringify(body.channels)); }
    if (body.enabled !== undefined) { fields.push('enabled = ?'); params.push(body.enabled ? 1 : 0); }
    if (!fields.length) return before;
    fields.push('updated_by = ?');
    params.push(req.authz?.platformUserId || req.appUser?.id || null, code);
    await this.db.execute(`UPDATE notification_templates SET ${fields.join(', ')} WHERE code = ?`, params);
    const after = await this.db.queryOne<any>(`SELECT * FROM notification_templates WHERE code = ?`, [code]);
    await this.audit.record({ action: 'update', module: 'notifications', objectType: 'notification_template', objectId: code, before, after }, req);
    return { ...after, channels: parseJson<string[]>(after.channels, ['email']) };
  }

  @Get('notifications')
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.status) { clauses.push('n.status = ?'); params.push(query.status); }
    if (query.templateCode) { clauses.push('n.template_code = ?'); params.push(query.templateCode); }
    if (query.channel) { clauses.push('n.channel = ?'); params.push(query.channel); }
    if (query.keyword) {
      clauses.push('(n.subject LIKE ? OR n.recipient_name LIKE ? OR n.recipient_email LIKE ? OR n.template_code LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM notifications n ${where}`, params);
    const rows = await this.db.query<any>(
      `SELECT n.*, a.application_no FROM notifications n LEFT JOIN applications a ON a.id = n.application_id
       ${where} ORDER BY n.created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(rows.map((r) => maskCandidate(r)), totalRow?.total || 0, page, pageSize);
  }

  @Post('notifications/:id/resend')
  async resend(@Param('id') id: string, @Req() req: Request) {
    const result = await this.notifications.resend(id);
    if (!result) throw new NotFoundException({ code: 'NOT_FOUND', message: '通知记录不存在' });
    await this.audit.record({ action: 'resend', module: 'notifications', objectType: 'notification', objectId: id }, req);
    return result;
  }

  @Get('notification-channel-status')
  async channelStatus() {
    const note = await this.settings.get<string>(SETTING_KEYS.notificationChannelNote, '');
    return { ...this.notifications.getChannelStatus(), note };
  }
}
