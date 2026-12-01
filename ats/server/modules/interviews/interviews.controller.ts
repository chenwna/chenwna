import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { NotificationService } from '../../common/services/notification.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { canTransition, ApplicationStatus } from '@shared/api.interface';
import { actorOf, maskCandidate } from '../shared/ats.util';

@Controller('api/admin/interviews')
@RequirePermissions('interview.manage')
export class InterviewsController {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  @Get()
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.applicationId) { clauses.push('i.application_id = ?'); params.push(query.applicationId); }
    if (query.status) { clauses.push('i.status = ?'); params.push(query.status); }
    if (query.result) { clauses.push('i.result = ?'); params.push(query.result); }
    if (query.from) { clauses.push('i.scheduled_at >= ?'); params.push(new Date(`${query.from} 00:00:00`)); }
    if (query.to) { clauses.push('i.scheduled_at <= ?'); params.push(new Date(`${query.to} 23:59:59`)); }
    if (query.keyword) {
      clauses.push('(c.name LIKE ? OR j.title LIKE ? OR a.application_no LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const base = `FROM interviews i JOIN applications a ON a.id = i.application_id
      LEFT JOIN candidates c ON c.id = a.candidate_id LEFT JOIN jobs j ON j.id = a.job_id`;
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total ${base} ${where}`, params);
    const rows = await this.db.query<any>(
      `SELECT i.*, a.application_no, a.status AS application_status,
              c.name AS candidate_name, c.phone, c.email, j.title AS job_title
         ${base} ${where} ORDER BY i.scheduled_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(rows.map((r) => maskCandidate(r)), totalRow?.total || 0, page, pageSize);
  }

  @Post()
  async create(@Body() body: any, @Req() req: Request) {
    if (!body.application_id) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '请选择投递记录' });
    if (!body.scheduled_at) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '请选择面试时间' });
    const app = await this.db.queryOne<any>(
      `SELECT a.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name
         FROM applications a LEFT JOIN candidates c ON c.id = a.candidate_id
         LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN companies co ON co.id = a.company_id WHERE a.id = ? LIMIT 1`,
      [body.application_id],
    );
    if (!app) throw new BadRequestException({ code: 'NOT_FOUND', message: '投递不存在' });
    const roundRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM interviews WHERE application_id = ?`, [body.application_id],
    );
    const id = randomUUID();
    const actor = actorOf(req);
    await this.db.execute(
      `INSERT INTO interviews (id, application_id, round, round_type, mode, scheduled_at, duration_min, location,
         meeting_platform, meeting_link, interviewer_ids, interviewer_names, note, result, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'scheduled', ?, ?)`,
      [id, body.application_id, Number(body.round) || Number(roundRow?.total || 0) + 1, body.round_type || 'first',
        body.mode || 'offline', new Date(body.scheduled_at), Number(body.duration_min) || 60, body.location || null,
        body.meeting_platform || null, body.meeting_link || null,
        body.interviewer_ids ? JSON.stringify(body.interviewer_ids) : null,
        body.interviewer_names ? JSON.stringify(body.interviewer_names) : null,
        body.note || null, actor.id, actor.id],
    );
    await this.advanceStatus(app, '安排面试');
    await this.audit.record({ action: 'create', module: 'interviews', objectType: 'interview', objectId: id, after: body }, req);
    await this.notifications.send('interview_scheduled', {
      candidateName: app.candidate_name, jobTitle: app.job_title, companyName: app.company_name,
      interviewTime: new Date(body.scheduled_at).toISOString(),
      interviewMode: body.mode === 'online' ? '线上' : '线下',
      interviewLocation: body.location || body.meeting_link || '', interviewer: (body.interviewer_names || []).join('、'),
      applicationNo: app.application_no, portalUrl: `${(process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/$/, '')}/portal/${app.access_token}`,
    }, {
      applicationId: app.id, candidateId: app.candidate_id, recipientName: app.candidate_name,
      recipientEmail: app.candidate_email, senderId: actor.id,
    });
    return this.db.queryOne(`SELECT * FROM interviews WHERE id = ?`, [id]);
  }

  private async advanceStatus(app: any, note: string) {
    let next: ApplicationStatus | null = null;
    if (canTransition(app.status, 'interview_scheduling')) next = 'interview_scheduling';
    else if (canTransition(app.status, 'interview_mode_pending')) next = 'interview_mode_pending';
    if (!next) return;
    await this.db.execute(
      `UPDATE applications SET status = ?, status_changed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [next, app.id],
    );
    await this.db.execute(
      `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), app.id, app.status, next, app.updated_by || null, '系统', note],
    );
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM interviews WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '面试不存在' });
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['round', 'round_type', 'mode', 'duration_min', 'location', 'meeting_platform', 'meeting_link', 'note', 'result', 'result_note', 'status']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    if (body.scheduled_at !== undefined) { fields.push('scheduled_at = ?'); params.push(new Date(body.scheduled_at)); }
    for (const key of ['interviewer_ids', 'interviewer_names']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(JSON.stringify(body[key])); }
    }
    if (!fields.length) return before;
    fields.push('updated_by = ?');
    params.push(actorOf(req).id, id);
    await this.db.execute(`UPDATE interviews SET ${fields.join(', ')} WHERE id = ?`, params);
    const after = await this.db.queryOne<any>(`SELECT * FROM interviews WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'interviews', objectType: 'interview', objectId: id, before, after }, req);
    if (body.scheduled_at || body.location || body.meeting_link || body.mode) {
      const app = await this.db.queryOne<any>(
        `SELECT a.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name
           FROM applications a LEFT JOIN candidates c ON c.id = a.candidate_id
           LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN companies co ON co.id = a.company_id WHERE a.id = ? LIMIT 1`,
        [after.application_id],
      );
      if (app) {
        await this.notifications.send('interview_changed', {
          candidateName: app.candidate_name, jobTitle: app.job_title, companyName: app.company_name,
          interviewTime: new Date(after.scheduled_at).toISOString(),
          interviewMode: after.mode === 'online' ? '线上' : '线下',
          interviewLocation: after.location || after.meeting_link || '',
          applicationNo: app.application_no,
        }, {
          applicationId: app.id, candidateId: app.candidate_id, recipientName: app.candidate_name,
          recipientEmail: app.candidate_email, senderId: actorOf(req).id,
        });
      }
    }
    return after;
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM interviews WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: '面试不存在' });
    await this.db.execute(`DELETE FROM interviews WHERE id = ?`, [id]);
    await this.audit.record({ action: 'delete', module: 'interviews', objectType: 'interview', objectId: id, before }, req);
    return { ok: true };
  }

  @Post(':id/result')
  async result(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const interview = await this.db.queryOne<any>(`SELECT * FROM interviews WHERE id = ?`, [id]);
    if (!interview) throw new NotFoundException({ code: 'NOT_FOUND', message: '面试不存在' });
    const result = body.result;
    if (!['pending', 'passed', 'failed', 'tbd', 'next'].includes(result)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '面试结果不合法' });
    }
    await this.db.execute(
      `UPDATE interviews SET result = ?, result_note = ?, status = 'done', updated_by = ? WHERE id = ?`,
      [result, body.result_note || null, actorOf(req).id, id],
    );
    const app = await this.db.queryOne<any>(`SELECT * FROM applications WHERE id = ?`, [interview.application_id]);
    if (app) {
      let target: ApplicationStatus | null = null;
      if (result === 'passed') target = interview.round_type === 'first' ? 'first_interview_passed' : 'further_evaluation';
      else if (result === 'failed') target = interview.round_type === 'first' ? 'first_interview_failed' : 'not_hired';
      else if (result === 'next') target = 'interview_scheduling';
      else if (result === 'tbd') target = 'further_evaluation';
      if (target && target !== app.status && canTransition(app.status, target)) {
        await this.db.execute(
          `UPDATE applications SET status = ?, status_changed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [target, app.id],
        );
        await this.db.execute(
          `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [randomUUID(), app.id, app.status, target, actorOf(req).id, actorOf(req).name || '系统', `面试结果：${result}`],
        );
      }
    }
    await this.audit.record({ action: 'record_result', module: 'interviews', objectType: 'interview', objectId: id, after: { result } }, req);
    return this.db.queryOne(`SELECT * FROM interviews WHERE id = ?`, [id]);
  }
}
