import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { TEMPLATE_CODES } from '@shared/api.interface';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { NotificationService } from '../../common/services/notification.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';

@Injectable()
export class NotificationsAdminService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async templates() {
    return this.db.query(`SELECT * FROM notification_templates ORDER BY code ASC`);
  }

  async updateTemplate(code: string, body: { subject?: string; body?: string; channels?: string[]; enabled?: boolean }, req: Request) {
    if (!(TEMPLATE_CODES as readonly string[]).includes(code)) {
      throw new BadRequestException('未知模板');
    }
    const before = await this.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM notification_templates WHERE code = ? LIMIT 1`,
      [code],
    );
    if (!before) throw new BadRequestException('模板不存在');
    await this.db.execute(
      `UPDATE notification_templates SET subject = ?, body = ?, channels = ?, enabled = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE code = ?`,
      [
        body.subject ?? before.subject,
        body.body ?? before.body,
        body.channels ? JSON.stringify(body.channels) : before.channels,
        body.enabled === undefined ? before.enabled : body.enabled ? 1 : 0,
        req.authz?.platformUserId || null,
        code,
      ],
    );
    const after = await this.db.queryOne(`SELECT * FROM notification_templates WHERE code = ?`, [code]);
    await this.audit.record(
      { action: 'update', module: 'notification_templates', objectType: 'template', objectId: code, before, after },
      req,
    );
    return { ok: true };
  }

  async list(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.status) {
      where.push('n.status = ?');
      params.push(query.status);
    }
    if (query.templateCode) {
      where.push('n.template_code = ?');
      params.push(query.templateCode);
    }
    if (query.keyword) {
      where.push('(n.subject LIKE ? OR n.recipient_email LIKE ? OR n.recipient_name LIKE ?)');
      const kw = `%${query.keyword}%`;
      params.push(kw, kw, kw);
    }
    if (query.startDate) {
      where.push('n.created_at >= ?');
      params.push(`${query.startDate} 00:00:00.000`);
    }
    if (query.endDate) {
      where.push('n.created_at <= ?');
      params.push(`${query.endDate} 23:59:59.999`);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM notifications n WHERE ${whereSql}`,
      params,
    );
    const items = await this.db.query(
      `SELECT n.*, a.application_no
         FROM notifications n
         LEFT JOIN applications a ON a.id = n.application_id
        WHERE ${whereSql}
        ORDER BY n.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async resend(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM notifications WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('通知不存在');
    const result = await this.notifications.resend(id);
    await this.audit.record(
      {
        action: 'resend',
        module: 'notifications',
        objectType: 'notification',
        objectId: id,
        before: { status: before.status },
        after: result,
      },
      req,
    );
    return result;
  }

  channelStatus() {
    return this.notifications.getChannelStatus();
  }
}

@Controller('api/admin')
export class NotificationsAdminController {
  constructor(private readonly service: NotificationsAdminService) {}

  @Get('notification-templates')
  @RequirePermissions('notification.manage')
  templates() {
    return this.service.templates();
  }

  @Put('notification-templates/:code')
  @RequirePermissions('notification.manage')
  updateTemplate(
    @Param('code') code: string,
    @Body() body: { subject?: string; body?: string; channels?: string[]; enabled?: boolean },
    @Req() req: Request,
  ) {
    return this.service.updateTemplate(code, body, req);
  }

  @Get('notifications')
  @RequirePermissions('notification.manage')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Post('notifications/:id/resend')
  @RequirePermissions('notification.manage')
  resend(@Param('id') id: string, @Req() req: Request) {
    return this.service.resend(id, req);
  }

  @Get('notification-channel-status')
  @RequirePermissions('notification.manage')
  channelStatus() {
    return this.service.channelStatus();
  }
}

@Module({
  controllers: [NotificationsAdminController],
  providers: [NotificationsAdminService],
})
export class NotificationsAdminModule {}
