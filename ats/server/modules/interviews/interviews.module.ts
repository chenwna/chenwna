import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import {
  APPLICATION_STATUS_LABELS,
  ApplicationStatus,
  INTERVIEW_MODES,
  INTERVIEW_MODE_LABELS,
  INTERVIEW_RESULTS,
  INTERVIEW_RESULT_LABELS,
  INTERVIEW_ROUND_TYPES,
  INTERVIEW_STATUS_LABELS,
  InterviewMode,
  InterviewResult,
  InterviewStatus,
  canTransition,
} from '@shared/api.interface';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { NotificationService } from '../../common/services/notification.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';

interface InterviewBody {
  applicationId?: string;
  round?: number;
  roundType?: string;
  mode?: string;
  scheduledAt?: string;
  durationMin?: number;
  location?: string;
  meetingPlatform?: string;
  meetingLink?: string;
  interviewerIds?: string[];
  interviewerNames?: string[];
  note?: string;
}

@Injectable()
export class InterviewsService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  private formatTime(value: unknown) {
    const date = new Date(String(value));
    return date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
  }

  async list(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.startDate) {
      where.push('i.scheduled_at >= ?');
      params.push(`${query.startDate} 00:00:00.000`);
    }
    if (query.endDate) {
      where.push('i.scheduled_at <= ?');
      params.push(`${query.endDate} 23:59:59.999`);
    }
    if (query.mode) {
      where.push('i.mode = ?');
      params.push(query.mode);
    }
    if (query.result) {
      where.push('i.result = ?');
      params.push(query.result);
    }
    if (query.status) {
      where.push('i.status = ?');
      params.push(query.status);
    }
    if (query.applicationId) {
      where.push('i.application_id = ?');
      params.push(query.applicationId);
    }
    if (query.interviewerId) {
      where.push('JSON_CONTAINS(i.interviewer_ids, JSON_QUOTE(?))');
      params.push(query.interviewerId);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM interviews i WHERE ${whereSql}`,
      params,
    );
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT i.*, a.application_no, a.status AS application_status,
              c.name AS candidate_name, j.title AS job_title, co.name AS company_name
         FROM interviews i
         JOIN applications a ON a.id = i.application_id
         JOIN candidates c ON c.id = a.candidate_id
         JOIN jobs j ON j.id = a.job_id
         JOIN companies co ON co.id = a.company_id
        WHERE ${whereSql}
        ORDER BY i.scheduled_at DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((row) => ({
      ...row,
      mode_label: INTERVIEW_MODE_LABELS[row.mode as InterviewMode] || row.mode,
      result_label: INTERVIEW_RESULT_LABELS[row.result as InterviewResult] || row.result,
      status_label: INTERVIEW_STATUS_LABELS[row.status as InterviewStatus] || row.status,
      application_status_label:
        APPLICATION_STATUS_LABELS[row.application_status as ApplicationStatus] || row.application_status,
    }));
    return paginated(items, count?.total || 0, page, pageSize);
  }

  private validate(body: InterviewBody, partial = false) {
    if (!partial && !body.applicationId) throw new BadRequestException('请选择投递');
    if (!partial && !body.scheduledAt) throw new BadRequestException('请选择面试时间');
    if (body.mode && !(INTERVIEW_MODES as readonly string[]).includes(body.mode)) {
      throw new BadRequestException('非法面试方式');
    }
    if (body.roundType && !(INTERVIEW_ROUND_TYPES as readonly string[]).includes(body.roundType)) {
      throw new BadRequestException('非法面试轮次');
    }
    if (body.scheduledAt && Number.isNaN(new Date(body.scheduledAt).getTime())) {
      throw new BadRequestException('面试时间格式不正确');
    }
  }

  private async appContext(applicationId: string) {
    const app = await this.db.queryOne<Record<string, unknown>>(
      `SELECT a.*, c.name AS candidate_name, c.email AS candidate_email,
              j.title AS job_title, co.name AS company_name
         FROM applications a
         JOIN candidates c ON c.id = a.candidate_id
         JOIN jobs j ON j.id = a.job_id
         JOIN companies co ON co.id = a.company_id
        WHERE a.id = ? LIMIT 1`,
      [applicationId],
    );
    if (!app) throw new NotFoundException('投递不存在');
    return app;
  }

  private async syncApplicationStatus(applicationId: string, current: string, req: Request) {
    const steps: ApplicationStatus[] = [];
    if (current === 'screening_passed') steps.push('interview_mode_pending');
    if (current === 'screening_passed' || current === 'interview_mode_pending') steps.push('interview_scheduling');
    if (!steps.length) return current;
    let status = current;
    for (const next of steps) {
      if (!canTransition(status as ApplicationStatus, next)) break;
      await this.db.execute(
        `UPDATE applications SET status = ?, status_changed_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [next, applicationId],
      );
      await this.db.execute(
        `INSERT INTO application_status_logs
          (id, application_id, from_status, to_status, operator_id, operator_name, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, '安排面试自动推进', CURRENT_TIMESTAMP(3))`,
        [randomUUID(), applicationId, status, next, req.authz?.platformUserId || null, req.authz?.name || null],
      );
      status = next;
    }
    return status;
  }

  async create(body: InterviewBody, req: Request) {
    this.validate(body);
    const app = await this.appContext(body.applicationId as string);
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO interviews
        (id, application_id, round, round_type, mode, scheduled_at, duration_min, location,
         meeting_platform, meeting_link, interviewer_ids, interviewer_names, note, result, status,
         created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'scheduled', ?, ?)`,
      [
        id,
        body.applicationId,
        Number(body.round) || 1,
        body.roundType || 'first',
        body.mode || 'offline',
        new Date(body.scheduledAt as string),
        Number(body.durationMin) || 60,
        body.location || null,
        body.meetingPlatform || null,
        body.meetingLink || null,
        JSON.stringify(body.interviewerIds || []),
        JSON.stringify(body.interviewerNames || []),
        body.note || null,
        req.authz?.platformUserId || null,
        req.authz?.platformUserId || null,
      ],
    );
    await this.syncApplicationStatus(body.applicationId as string, String(app.status), req);
    await this.audit.record(
      {
        action: 'create',
        module: 'interviews',
        objectType: 'interview',
        objectId: id,
        after: { ...body },
      },
      req,
    );

    await this.notifications.send(
      'interview_scheduled',
      {
        candidateName: String(app.candidate_name),
        jobTitle: String(app.job_title),
        companyName: String(app.company_name),
        statusText: '面试安排',
        interviewTime: this.formatTime(body.scheduledAt),
        interviewMode: INTERVIEW_MODE_LABELS[(body.mode || 'offline') as InterviewMode],
        interviewLocation: body.location || body.meetingLink || '',
        interviewer: (body.interviewerNames || []).join('、'),
        sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
      },
      {
        applicationId: body.applicationId,
        candidateId: String(app.candidate_id),
        recipientName: String(app.candidate_name),
        recipientEmail: (app.candidate_email as string) || null,
        senderId: req.authz?.platformUserId || null,
      },
    );

    return { id };
  }

  async update(id: string, body: InterviewBody, req: Request) {
    this.validate(body, true);
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM interviews WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('面试不存在');
    const app = await this.appContext(String(before.application_id));
    await this.db.execute(
      `UPDATE interviews SET round = ?, round_type = ?, mode = ?, scheduled_at = ?, duration_min = ?,
              location = ?, meeting_platform = ?, meeting_link = ?, interviewer_ids = ?, interviewer_names = ?,
              note = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [
        body.round ?? before.round,
        body.roundType ?? before.round_type,
        body.mode ?? before.mode,
        body.scheduledAt ? new Date(body.scheduledAt) : before.scheduled_at,
        body.durationMin ?? before.duration_min,
        body.location ?? before.location,
        body.meetingPlatform ?? before.meeting_platform,
        body.meetingLink ?? before.meeting_link,
        body.interviewerIds ? JSON.stringify(body.interviewerIds) : before.interviewer_ids,
        body.interviewerNames ? JSON.stringify(body.interviewerNames) : before.interviewer_names,
        body.note ?? before.note,
        req.authz?.platformUserId || null,
        id,
      ],
    );
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM interviews WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'interviews', objectType: 'interview', objectId: id, before, after }, req);

    await this.notifications.send(
      'interview_changed',
      {
        candidateName: String(app.candidate_name),
        jobTitle: String(app.job_title),
        companyName: String(app.company_name),
        statusText: '面试安排已更新',
        interviewTime: this.formatTime(after?.scheduled_at),
        interviewMode: INTERVIEW_MODE_LABELS[(after?.mode || 'offline') as InterviewMode],
        interviewLocation: String(after?.location || after?.meeting_link || ''),
        interviewer: Array.isArray(after?.interviewer_names) ? after?.interviewer_names.join('、') : '',
        sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
      },
      {
        applicationId: String(before.application_id),
        candidateId: String(app.candidate_id),
        recipientName: String(app.candidate_name),
        recipientEmail: (app.candidate_email as string) || null,
        senderId: req.authz?.platformUserId || null,
      },
    );
    return { ok: true };
  }

  async cancel(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM interviews WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('面试不存在');
    if (before.status === 'cancelled') throw new BadRequestException('面试已取消');
    await this.db.execute(
      `UPDATE interviews SET status = 'cancelled', updated_by = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
      [req.authz?.platformUserId || null, id],
    );
    const app = await this.appContext(String(before.application_id));
    await this.audit.record({ action: 'cancel', module: 'interviews', objectType: 'interview', objectId: id, before }, req);
    await this.notifications.send(
      'interview_changed',
      {
        candidateName: String(app.candidate_name),
        jobTitle: String(app.job_title),
        companyName: String(app.company_name),
        statusText: '面试已取消',
        interviewTime: this.formatTime(before.scheduled_at),
        interviewMode: INTERVIEW_MODE_LABELS[(before.mode || 'offline') as InterviewMode],
        interviewLocation: '面试已取消，请等待后续通知',
        sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
      },
      {
        applicationId: String(before.application_id),
        candidateId: String(app.candidate_id),
        recipientName: String(app.candidate_name),
        recipientEmail: (app.candidate_email as string) || null,
        senderId: req.authz?.platformUserId || null,
      },
    );
    return { ok: true };
  }

  async result(id: string, body: { result?: string; resultNote?: string }, req: Request) {
    if (!body.result || !(INTERVIEW_RESULTS as readonly string[]).includes(body.result)) {
      throw new BadRequestException('请选择面试结果');
    }
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM interviews WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('面试不存在');
    await this.db.execute(
      `UPDATE interviews SET result = ?, result_note = ?, status = 'done', updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [body.result, body.resultNote || null, req.authz?.platformUserId || null, id],
    );
    const app = await this.appContext(String(before.application_id));
    let target: ApplicationStatus | null = null;
    if (String(before.round_type) === 'first') {
      if (body.result === 'passed' || body.result === 'next') target = 'first_interview_passed';
      if (body.result === 'failed') target = 'first_interview_failed';
    }
    if (target && canTransition(app.status as ApplicationStatus, target)) {
      await this.db.execute(
        `UPDATE applications SET status = ?, status_changed_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [target, before.application_id],
      );
      await this.db.execute(
        `INSERT INTO application_status_logs
          (id, application_id, from_status, to_status, operator_id, operator_name, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
        [
          randomUUID(),
          before.application_id,
          app.status,
          target,
          req.authz?.platformUserId || null,
          req.authz?.name || null,
          `面试结果：${INTERVIEW_RESULT_LABELS[body.result as InterviewResult]}`,
        ],
      );
    }
    await this.audit.record(
      {
        action: 'result',
        module: 'interviews',
        objectType: 'interview',
        objectId: id,
        before: { result: before.result, status: before.status },
        after: { result: body.result, resultNote: body.resultNote },
      },
      req,
    );
    return { ok: true };
  }
}

@Controller('api/admin/interviews')
export class InterviewsController {
  constructor(private readonly service: InterviewsService) {}

  @Get()
  @RequirePermissions('interview.manage')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Post()
  @RequirePermissions('interview.manage')
  create(@Body() body: InterviewBody, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Patch(':id')
  @RequirePermissions('interview.manage')
  update(@Param('id') id: string, @Body() body: InterviewBody, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Delete(':id')
  @RequirePermissions('interview.manage')
  cancel(@Param('id') id: string, @Req() req: Request) {
    return this.service.cancel(id, req);
  }

  @Post(':id/result')
  @RequirePermissions('interview.manage')
  result(@Param('id') id: string, @Body() body: { result?: string; resultNote?: string }, @Req() req: Request) {
    return this.service.result(id, body, req);
  }
}

@Module({
  controllers: [InterviewsController],
  providers: [InterviewsService],
})
export class InterviewsModule {}
