import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  OnModuleInit,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import {
  OFFER_APPROVAL_STATUS_LABELS,
  OFFER_FLOW_STATUS_LABELS,
  OfferApprovalStatus,
  OfferFlowStatus,
  canTransition,
  ApplicationStatus,
} from '@shared/api.interface';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { NotificationService } from '../../common/services/notification.service';
import { SettingsService } from '../../common/services/settings.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';
import { addDays, dateOnly } from '../../common/utils/time';
import { buildOfferNo, randomToken } from '../../common/utils/token';

interface OfferBody {
  applicationId?: string;
  salary?: number;
  salaryPeriod?: string;
  currency?: string;
  startDate?: string;
  validDays?: number;
  conditions?: string;
  remark?: string;
}

@Injectable()
export class OffersService {
  constructor(
    public readonly db: MysqlService,
    public readonly audit: AuditService,
    public readonly notifications: NotificationService,
    private readonly settings: SettingsService,
  ) {}

  private respondUrl(token: string) {
    const base = (process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
    return `${base}/offers/respond/${token}`;
  }

  private formatTime(value: unknown) {
    const date = new Date(String(value));
    return date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
  }

  async expireOffers() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT o.*, a.candidate_id AS app_candidate_id, c.name AS candidate_name, c.email AS candidate_email,
              j.title AS job_title, co.name AS company_name
         FROM offers o
         JOIN applications a ON a.id = o.application_id
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
        WHERE o.offer_status = 'sent' AND o.expires_at < CURRENT_TIMESTAMP(3)`,
    );
    for (const offer of rows) {
      await this.db.execute(
        `UPDATE offers SET offer_status = 'expired', updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [offer.id],
      );
      await this.db.execute(
        `INSERT INTO offer_logs (id, offer_id, action, operator_id, operator_name, operator_role, comment, created_at)
         VALUES (?, ?, 'expire', 'system', '系统', '定时任务', 'Offer 有效期到期自动标记过期', CURRENT_TIMESTAMP(3))`,
        [randomUUID(), offer.id],
      );
      await this.notifications.send(
        'offer_expired',
        {
          candidateName: String(offer.candidate_name),
          jobTitle: String(offer.job_title),
          companyName: String(offer.company_name),
          statusText: OFFER_FLOW_STATUS_LABELS.expired,
          expireAt: this.formatTime(offer.expires_at),
          sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
        },
        {
          applicationId: String(offer.application_id),
          offerId: String(offer.id),
          candidateId: String(offer.candidate_id),
          recipientName: String(offer.candidate_name),
          recipientEmail: (offer.candidate_email as string) || null,
        },
      );
      await this.audit.record({
        action: 'expire',
        module: 'offers',
        objectType: 'offer',
        objectId: String(offer.id),
        operatorId: 'system',
        operatorName: '系统',
        before: { offerStatus: 'sent' },
        after: { offerStatus: 'expired' },
        remark: 'Offer 到期自动过期',
      });
    }
    return rows.length;
  }

  async list(query: Record<string, unknown>) {
    await this.expireOffers().catch(() => 0);
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.approvalStatus) {
      where.push('o.approval_status = ?');
      params.push(query.approvalStatus);
    }
    if (query.offerStatus) {
      where.push('o.offer_status = ?');
      params.push(query.offerStatus);
    }
    if (query.companyId) {
      where.push('o.company_id = ?');
      params.push(query.companyId);
    }
    if (query.keyword) {
      where.push('(o.offer_no LIKE ? OR c.name LIKE ? OR j.title LIKE ?)');
      const kw = `%${query.keyword}%`;
      params.push(kw, kw, kw);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM offers o
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
        WHERE ${whereSql}`,
      params,
    );
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT o.*, c.name AS candidate_name, j.title AS job_title, co.name AS company_name,
              (SELECT COUNT(*) FROM applications a WHERE a.id = o.application_id) AS app_exists
         FROM offers o
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
        WHERE ${whereSql}
        ORDER BY o.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((row) => ({
      ...row,
      approval_status_label: OFFER_APPROVAL_STATUS_LABELS[row.approval_status as OfferApprovalStatus] || row.approval_status,
      offer_status_label: OFFER_FLOW_STATUS_LABELS[row.offer_status as OfferFlowStatus] || row.offer_status,
    }));
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async get(id: string) {
    await this.expireOffers().catch(() => 0);
    const offer = await this.db.queryOne<Record<string, unknown>>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email, c.phone AS candidate_phone,
              j.title AS job_title, co.name AS company_name,
              a.status AS application_status, a.application_no, a.access_token
         FROM offers o
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
         JOIN applications a ON a.id = o.application_id
        WHERE o.id = ? LIMIT 1`,
      [id],
    );
    if (!offer) throw new NotFoundException('Offer 不存在');
    const logs = await this.db.query(`SELECT * FROM offer_logs WHERE offer_id = ? ORDER BY created_at ASC`, [id]);
    return {
      ...offer,
      approval_status_label: OFFER_APPROVAL_STATUS_LABELS[offer.approval_status as OfferApprovalStatus] || offer.approval_status,
      offer_status_label: OFFER_FLOW_STATUS_LABELS[offer.offer_status as OfferFlowStatus] || offer.offer_status,
      logs,
      respondUrl: this.respondUrl(String(offer.confirm_token)),
    };
  }

  async create(body: OfferBody, req: Request) {
    if (!body.applicationId) throw new BadRequestException('请选择投递');
    if (body.salary == null || Number(body.salary) <= 0) throw new BadRequestException('请填写薪资');
    if (!body.startDate) throw new BadRequestException('请选择入职日期');
    const app = await this.db.queryOne<Record<string, unknown>>(
      `SELECT a.*, c.name AS candidate_name, j.title AS job_title
         FROM applications a JOIN candidates c ON c.id = a.candidate_id JOIN jobs j ON j.id = a.job_id
        WHERE a.id = ? LIMIT 1`,
      [body.applicationId],
    );
    if (!app) throw new NotFoundException('投递不存在');
    if (app.status !== 'pending_hire') throw new BadRequestException('仅待录用投递可创建 Offer');
    const existing = await this.db.queryOne<{ id: string }>(
      `SELECT id FROM offers WHERE application_id = ? AND offer_status NOT IN ('cancelled','archived','expired') LIMIT 1`,
      [body.applicationId],
    );
    if (existing) throw new BadRequestException('该投递已有进行中的 Offer');

    const validDays = Number(body.validDays) > 0 ? Number(body.validDays) : await this.settings.getOfferValidDays();
    const id = randomUUID();
    const offerNo = buildOfferNo();
    const confirmToken = randomToken(20);
    const expiresAt = addDays(new Date(), validDays);
    await this.db.execute(
      `INSERT INTO offers
        (id, offer_no, application_id, candidate_id, company_id, job_id, salary, salary_period, currency,
         start_date, valid_days, expires_at, approval_status, offer_status, conditions, remark,
         created_by, confirm_token, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'draft', ?, ?, ?, ?, ?)`,
      [
        id,
        offerNo,
        body.applicationId,
        app.candidate_id,
        app.company_id,
        app.job_id,
        Number(body.salary),
        body.salaryPeriod || '元/月',
        body.currency || 'CNY',
        body.startDate,
        validDays,
        expiresAt,
        body.conditions || null,
        body.remark || null,
        req.authz?.platformUserId || null,
        confirmToken,
        req.authz?.platformUserId || null,
      ],
    );
    await this.db.execute(
      `INSERT INTO offer_logs (id, offer_id, action, operator_id, operator_name, operator_role, comment, created_at)
       VALUES (?, ?, 'create', ?, ?, ?, '创建 Offer 草稿', CURRENT_TIMESTAMP(3))`,
      [randomUUID(), id, req.authz?.platformUserId || null, req.authz?.name || null, req.authz?.roles?.[0]?.code || null],
    );
    await this.audit.record(
      { action: 'create', module: 'offers', objectType: 'offer', objectId: id, after: { ...body, offerNo } },
      req,
    );
    return { id, offerNo };
  }

  async update(id: string, body: OfferBody, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM offers WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('Offer 不存在');
    if (before.approval_status !== 'draft') throw new BadRequestException('仅草稿状态可编辑');
    if (body.salary != null && Number(body.salary) <= 0) throw new BadRequestException('薪资必须大于 0');
    await this.db.execute(
      `UPDATE offers SET salary = ?, salary_period = ?, currency = ?, start_date = ?, valid_days = ?,
              expires_at = ?, conditions = ?, remark = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [
        body.salary ?? before.salary,
        body.salaryPeriod ?? before.salary_period,
        body.currency ?? before.currency,
        body.startDate ?? before.start_date,
        body.validDays ?? before.valid_days,
        body.validDays ? addDays(new Date(), Number(body.validDays)) : before.expires_at,
        body.conditions ?? before.conditions,
        body.remark ?? before.remark,
        req.authz?.platformUserId || null,
        id,
      ],
    );
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM offers WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'offers', objectType: 'offer', objectId: id, before, after }, req);
    return { ok: true };
  }

  private async log(offerId: string, action: string, comment: string, req: Request) {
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

  async submit(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM offers WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('Offer 不存在');
    if (!['draft', 'rejected'].includes(String(before.approval_status))) {
      throw new BadRequestException('当前状态不可提交审批');
    }
    await this.db.execute(
      `UPDATE offers SET approval_status = 'pending_approval', offer_status = 'pending_approval',
              approver_id = NULL, approved_at = NULL, updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [req.authz?.platformUserId || null, id],
    );
    await this.log(id, 'submit', '提交审批', req);
    await this.audit.record(
      { action: 'submit', module: 'offers', objectType: 'offer', objectId: id, before: { approvalStatus: before.approval_status }, after: { approvalStatus: 'pending_approval' } },
      req,
    );
    return { ok: true };
  }

  async send(id: string, req: Request) {
    const offer = await this.db.queryOne<Record<string, unknown>>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email,
              j.title AS job_title, co.name AS company_name, a.status AS application_status
         FROM offers o
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
         JOIN applications a ON a.id = o.application_id
        WHERE o.id = ? LIMIT 1`,
      [id],
    );
    if (!offer) throw new NotFoundException('Offer 不存在');
    if (offer.approval_status !== 'approved' || offer.offer_status !== 'approved') {
      throw new BadRequestException('仅审批通过的 Offer 可发送');
    }
    if (!canTransition(offer.application_status as ApplicationStatus, 'offer_sent')) {
      throw new BadRequestException('当前投递状态不可发送 Offer');
    }
    const validDays = Number(offer.valid_days) || (await this.settings.getOfferValidDays());
    const expiresAt = addDays(new Date(), validDays);
    await this.db.transaction(async (conn) => {
      await conn.execute(
        `UPDATE offers SET offer_status = 'sent', sent_at = CURRENT_TIMESTAMP(3), expires_at = ?,
                updated_by = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [expiresAt, req.authz?.platformUserId || null, id],
      );
      await conn.execute(
        `UPDATE applications SET status = 'offer_sent', status_changed_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [offer.application_id],
      );
      await conn.execute(
        `INSERT INTO application_status_logs
          (id, application_id, from_status, to_status, operator_id, operator_name, note, created_at)
         VALUES (?, ?, ?, 'offer_sent', ?, ?, '发送录用通知', CURRENT_TIMESTAMP(3))`,
        [randomUUID(), offer.application_id, offer.application_status, req.authz?.platformUserId || null, req.authz?.name || null],
      );
    });
    await this.log(id, 'send', '发送 Offer 给候选人', req);
    await this.audit.record(
      { action: 'send', module: 'offers', objectType: 'offer', objectId: id, after: { offerStatus: 'sent', expiresAt } },
      req,
    );
    await this.notifications.send(
      'offer_sent',
      {
        candidateName: String(offer.candidate_name),
        jobTitle: String(offer.job_title),
        companyName: String(offer.company_name),
        statusText: OFFER_FLOW_STATUS_LABELS.sent,
        offerSalary: `${offer.salary} ${offer.salary_period}`,
        offerStartDate: dateOnly(offer.start_date as string) || '',
        offerExpireAt: this.formatTime(expiresAt),
        respondUrl: this.respondUrl(String(offer.confirm_token)),
        actionUrl: this.respondUrl(String(offer.confirm_token)),
        sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
      },
      {
        applicationId: String(offer.application_id),
        offerId: id,
        candidateId: String(offer.candidate_id),
        recipientName: String(offer.candidate_name),
        recipientEmail: (offer.candidate_email as string) || null,
        senderId: req.authz?.platformUserId || null,
      },
    );
    return { ok: true };
  }

  async cancel(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM offers WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('Offer 不存在');
    if (['cancelled', 'archived', 'candidate_confirmed', 'candidate_declined', 'expired'].includes(String(before.offer_status))) {
      throw new BadRequestException('当前状态不可取消');
    }
    await this.db.execute(
      `UPDATE offers SET offer_status = 'cancelled', approval_status = 'cancelled', updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [req.authz?.platformUserId || null, id],
    );
    await this.log(id, 'cancel', '取消 Offer', req);
    await this.audit.record(
      { action: 'cancel', module: 'offers', objectType: 'offer', objectId: id, before: { offerStatus: before.offer_status } },
      req,
    );
    return { ok: true };
  }

  async archive(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM offers WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('Offer 不存在');
    await this.db.execute(
      `UPDATE offers SET offer_status = 'archived', updated_by = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
      [req.authz?.platformUserId || null, id],
    );
    await this.log(id, 'archive', '归档 Offer', req);
    await this.audit.record({ action: 'archive', module: 'offers', objectType: 'offer', objectId: id }, req);
    return { ok: true };
  }

  async confirmOnboard(id: string, req: Request) {
    const offer = await this.db.queryOne<Record<string, unknown>>(
      `SELECT o.*, a.status AS application_status, c.name AS candidate_name,
              j.title AS job_title, co.name AS company_name
         FROM offers o
         JOIN applications a ON a.id = o.application_id
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
        WHERE o.id = ? LIMIT 1`,
      [id],
    );
    if (!offer) throw new NotFoundException('Offer 不存在');
    if (offer.offer_status !== 'candidate_confirmed') {
      throw new BadRequestException('候选人尚未确认 Offer');
    }
    await this.db.transaction(async (conn) => {
      await conn.execute(
        `UPDATE offers SET offer_status = 'archived', updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [id],
      );
      await conn.execute(
        `UPDATE applications SET status = 'hired', status_changed_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [offer.application_id],
      );
      await conn.execute(
        `INSERT INTO application_status_logs
          (id, application_id, from_status, to_status, operator_id, operator_name, note, created_at)
         VALUES (?, ?, 'offer_confirmed', 'hired', ?, ?, '确认入职', CURRENT_TIMESTAMP(3))`,
        [randomUUID(), offer.application_id, req.authz?.platformUserId || null, req.authz?.name || null],
      );
    });
    await this.log(id, 'archive', '确认入职并归档', req);
    await this.audit.record({ action: 'confirm_onboard', module: 'offers', objectType: 'offer', objectId: id }, req);
    await this.notifications.send(
      'hired',
      {
        candidateName: String(offer.candidate_name),
        jobTitle: String(offer.job_title),
        companyName: String(offer.company_name),
        statusText: '已录用',
        startDate: dateOnly(offer.start_date as string) || '',
        sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
      },
      {
        applicationId: String(offer.application_id),
        offerId: id,
        candidateId: String(offer.candidate_id),
        recipientName: String(offer.candidate_name),
        recipientEmail: null,
      },
    );
    return { ok: true };
  }
}

@Injectable()
export class OfferExpiryService implements OnModuleInit {
  private readonly logger = new Logger(OfferExpiryService.name);
  constructor(private readonly offers: OffersService) {}

  onModuleInit() {
    const run = async () => {
      try {
        const count = await this.offers.expireOffers();
        if (count) this.logger.log(`Offer 过期任务处理 ${count} 条`);
      } catch (error) {
        this.logger.warn(`Offer 过期任务跳过：${(error as Error).message}`);
      }
    };
    const timer = setInterval(run, 30 * 60 * 1000);
    timer.unref?.();
    setTimeout(run, 10_000).unref?.();
  }
}

@Controller('api/admin/offers')
export class OffersController {
  constructor(private readonly service: OffersService) {}

  @Get()
  @RequirePermissions('offer.view')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Post()
  @RequirePermissions('offer.manage')
  create(@Body() body: OfferBody, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Post('expire-now')
  @RequirePermissions('offer.manage')
  expireNow() {
    return this.service.expireOffers().then((count) => ({ ok: true, count }));
  }

  @Get(':id')
  @RequirePermissions('offer.view')
  get(@Param('id') id: string) {
    return this.service.get(id);
  }

  @Patch(':id')
  @RequirePermissions('offer.manage')
  update(@Param('id') id: string, @Body() body: OfferBody, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Post(':id/submit')
  @RequirePermissions('offer.manage')
  submit(@Param('id') id: string, @Req() req: Request) {
    return this.service.submit(id, req);
  }

  @Post(':id/send')
  @RequirePermissions('offer.manage')
  send(@Param('id') id: string, @Req() req: Request) {
    return this.service.send(id, req);
  }

  @Post(':id/cancel')
  @RequirePermissions('offer.manage')
  cancel(@Param('id') id: string, @Req() req: Request) {
    return this.service.cancel(id, req);
  }

  @Post(':id/archive')
  @RequirePermissions('offer.manage')
  archive(@Param('id') id: string, @Req() req: Request) {
    return this.service.archive(id, req);
  }

  @Post(':id/confirm-onboard')
  @RequirePermissions('offer.manage')
  confirmOnboard(@Param('id') id: string, @Req() req: Request) {
    return this.service.confirmOnboard(id, req);
  }
}

@Module({
  controllers: [OffersController],
  providers: [OffersService, OfferExpiryService],
  exports: [OffersService],
})
export class OffersModule {}
