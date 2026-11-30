import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { NotificationService } from '../../common/services/notification.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async list(query: Record<string, unknown>, req: Request) {
    const { page, pageSize, offset } = parsePage(query);
    const tab = query.tab === 'handled' ? 'handled' : 'pending';
    const where: string[] = [];
    const params: unknown[] = [];
    if (tab === 'pending') {
      where.push(`o.approval_status = 'pending_approval'`);
    } else {
      where.push(`o.approval_status IN ('approved','rejected')`);
      if (!req.authz?.isSystemAdmin) {
        where.push('o.approver_id = ?');
        params.push(req.authz?.platformUserId || '');
      }
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM offers o WHERE ${whereSql}`,
      params,
    );
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT o.id, o.offer_no, o.salary, o.salary_period, o.start_date, o.expires_at,
              o.approval_status, o.offer_status, o.created_at, o.created_by, o.approved_at,
              c.name AS candidate_name, j.title AS job_title, co.name AS company_name,
              a.application_no, u.name AS submitter_name,
              TIMESTAMPDIFF(HOUR, o.created_at, CURRENT_TIMESTAMP(3)) AS waiting_hours
         FROM offers o
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
         JOIN applications a ON a.id = o.application_id
         LEFT JOIN app_users u ON u.miaoda_user_id = o.created_by
        WHERE ${whereSql}
        ORDER BY o.created_at ${tab === 'pending' ? 'ASC' : 'DESC'}
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(rows, count?.total || 0, page, pageSize);
  }

  async detail(id: string) {
    const offer = await this.db.queryOne<Record<string, unknown>>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email,
              j.title AS job_title, co.name AS company_name, a.application_no,
              u.name AS submitter_name
         FROM offers o
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
         JOIN applications a ON a.id = o.application_id
         LEFT JOIN app_users u ON u.miaoda_user_id = o.created_by
        WHERE o.id = ? LIMIT 1`,
      [id],
    );
    if (!offer) throw new NotFoundException('Offer 不存在');
    const logs = await this.db.query(
      `SELECT * FROM offer_logs WHERE offer_id = ? ORDER BY created_at ASC`,
      [id],
    );
    return { ...offer, logs };
  }

  private async loadPending(id: string) {
    const offer = await this.db.queryOne<Record<string, unknown>>(
      `SELECT o.*, c.name AS candidate_name, j.title AS job_title, co.name AS company_name
         FROM offers o
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
        WHERE o.id = ? LIMIT 1`,
      [id],
    );
    if (!offer) throw new NotFoundException('Offer 不存在');
    if (offer.approval_status !== 'pending_approval') {
      throw new BadRequestException('该 Offer 不在待审批状态');
    }
    return offer;
  }

  private async log(offerId: string, action: string, comment: string | null, req: Request) {
    await this.db.execute(
      `INSERT INTO offer_logs (id, offer_id, action, operator_id, operator_name, operator_role, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
      [
        randomUUID(),
        offerId,
        action,
        req.authz?.platformUserId || null,
        req.authz?.name || null,
        req.authz?.roles?.[0]?.code || null,
        comment,
      ],
    );
  }

  async approve(id: string, body: { comment?: string }, req: Request) {
    const offer = await this.loadPending(id);
    await this.db.execute(
      `UPDATE offers SET approval_status = 'approved', offer_status = 'approved',
              approver_id = ?, approved_at = CURRENT_TIMESTAMP(3), updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [req.authz?.platformUserId || null, req.authz?.platformUserId || null, id],
    );
    await this.log(id, 'approve', body.comment || '审批通过', req);
    await this.audit.record(
      { action: 'approve', module: 'offers', objectType: 'offer', objectId: id, after: { approvalStatus: 'approved' } },
      req,
    );
    await this.notifications.send(
      'offer_approved',
      {
        candidateName: String(offer.candidate_name),
        jobTitle: String(offer.job_title),
        companyName: String(offer.company_name),
        statusText: 'Offer 审批通过',
        offerNo: String(offer.offer_no),
        approver: req.authz?.name || '',
        sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
      },
      {
        offerId: id,
        recipientName: null,
        recipientEmail: null,
        senderId: req.authz?.platformUserId || null,
      },
    );
    return { ok: true };
  }

  async reject(id: string, body: { comment?: string }, req: Request) {
    if (!body.comment?.trim()) throw new BadRequestException('驳回必须填写意见');
    await this.loadPending(id);
    await this.db.execute(
      `UPDATE offers SET approval_status = 'rejected', offer_status = 'draft',
              approver_id = ?, approved_at = CURRENT_TIMESTAMP(3), updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [req.authz?.platformUserId || null, req.authz?.platformUserId || null, id],
    );
    await this.log(id, 'reject', body.comment.trim(), req);
    await this.audit.record(
      {
        action: 'reject',
        module: 'offers',
        objectType: 'offer',
        objectId: id,
        after: { approvalStatus: 'rejected' },
        remark: body.comment.trim(),
      },
      req,
    );
    return { ok: true };
  }

  async returnForEdit(id: string, body: { comment?: string }, req: Request) {
    if (!body.comment?.trim()) throw new BadRequestException('退回修改必须填写意见');
    await this.loadPending(id);
    await this.db.execute(
      `UPDATE offers SET approval_status = 'draft', offer_status = 'draft',
              updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [req.authz?.platformUserId || null, id],
    );
    await this.log(id, 'return', body.comment.trim(), req);
    await this.audit.record(
      {
        action: 'return',
        module: 'offers',
        objectType: 'offer',
        objectId: id,
        after: { approvalStatus: 'draft' },
        remark: body.comment.trim(),
      },
      req,
    );
    return { ok: true };
  }
}

@Controller('api/admin')
export class ApprovalsController {
  constructor(private readonly service: ApprovalsService) {}

  @Get('approvals')
  @RequirePermissions('offer.approve')
  list(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.service.list(query, req);
  }

  @Get('approvals/:id')
  @RequirePermissions('offer.approve')
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  @Post('offers/:id/approve')
  @RequirePermissions('offer.approve')
  approve(@Param('id') id: string, @Body() body: { comment?: string }, @Req() req: Request) {
    return this.service.approve(id, body, req);
  }

  @Post('offers/:id/reject')
  @RequirePermissions('offer.approve')
  reject(@Param('id') id: string, @Body() body: { comment?: string }, @Req() req: Request) {
    return this.service.reject(id, body, req);
  }

  @Post('offers/:id/return')
  @RequirePermissions('offer.approve')
  returnForEdit(@Param('id') id: string, @Body() body: { comment?: string }, @Req() req: Request) {
    return this.service.returnForEdit(id, body, req);
  }
}

@Module({
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
})
export class ApprovalsModule {}
