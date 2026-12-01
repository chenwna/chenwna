import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService, TxConnection } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { NotificationService } from '../../common/services/notification.service';
import { MatchScoreService } from '../../common/services/match-score.service';
import { paginated, parsePage, toCsv } from '../../common/utils/common';
import { buildApplicationFilters, hasPermission, jsonArray, maskCandidate } from '../shared/ats.util';
import { ALLOWED_TRANSITIONS, APPLICATION_STATUSES, ApplicationStatus, canTransition } from '@shared/api.interface';
import { sha256 } from '../../common/utils/token';

export const APP_LIST_SELECT = `
  a.id, a.application_no, a.status, a.match_score, a.submitted_at, a.status_changed_at, a.source_channel,
  a.campaign, a.is_supplement, a.parent_application_id, a.job_id, a.company_id, a.link_id,
  c.id AS candidate_id, c.name AS candidate_name, c.gender, c.age, c.phone, c.email,
  c.province, c.city, c.district, c.address_detail,
  c.education_level, c.education_type, c.school, c.major,
  c.expected_salary_min, c.expected_salary_max, c.salary_unit,
  j.title AS job_title, co.name AS company_name,
  r.id AS resume_id, r.file_name AS resume_file_name`;

export const APP_LIST_FROM = `
  FROM applications a
  LEFT JOIN candidates c ON c.id = a.candidate_id
  LEFT JOIN jobs j ON j.id = a.job_id
  LEFT JOIN companies co ON co.id = a.company_id
  LEFT JOIN resumes r ON r.application_id = a.id AND r.deleted_at IS NULL`;

const appBaseUrl = () => (process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
const portalUrl = (token: string) => `${appBaseUrl()}/portal/${token}`;

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly match: MatchScoreService,
  ) {}

  async list(query: Record<string, any>, scopes: string[] | null | undefined) {
    const { page, pageSize, offset } = parsePage(query);
    const { where, params } = buildApplicationFilters(query, scopes);
    const totalRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total ${APP_LIST_FROM} ${where}`, params,
    );
    const rows = await this.db.query<any>(
      `SELECT ${APP_LIST_SELECT} ${APP_LIST_FROM} ${where}
        ORDER BY a.submitted_at DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(rows.map((r) => maskCandidate(r)), totalRow?.total || 0, page, pageSize);
  }

  async detail(id: string, req: Request, reveal = false) {
    const app = await this.db.queryOne<any>(
      `SELECT ${APP_LIST_SELECT}, a.access_token, a.form_snapshot, a.created_at, a.updated_at
         ${APP_LIST_FROM} WHERE a.id = ? LIMIT 1`, [id],
    );
    if (!app) throw new NotFoundException({ code: 'NOT_FOUND', message: '投递不存在' });
    if (reveal && !hasPermission(req, 'application.sensitive.view')) {
      throw new BadRequestException({ code: 'FORBIDDEN', message: '缺少权限：application.sensitive.view' });
    }
    const candidate = await this.db.queryOne<any>(`SELECT * FROM candidates WHERE id = ?`, [app.candidate_id]);
    const statusLogs = await this.db.query<any>(
      `SELECT * FROM application_status_logs WHERE application_id = ? ORDER BY created_at ASC`, [id],
    );
    const interviews = await this.db.query<any>(`SELECT * FROM interviews WHERE application_id = ? ORDER BY scheduled_at ASC`, [id]);
    const offers = await this.db.query<any>(`SELECT * FROM offers WHERE application_id = ? ORDER BY created_at DESC`, [id]);
    const notifications = await this.db.query<any>(
      `SELECT id, template_code, channel, subject, status, recipient_name, failure_reason, sent_at, created_at
         FROM notifications WHERE application_id = ? ORDER BY created_at DESC`, [id],
    );
    const resume = await this.db.queryOne<any>(
      `SELECT id, file_name, file_size, mime_type, file_path, bucket_id, scan_status, uploaded_at
         FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`, [id],
    );
    const privacyRequests = await this.db.query<any>(
      `SELECT id, type, status, reason, created_at FROM privacy_requests WHERE application_id = ? ORDER BY created_at DESC`, [id],
    );
    if (reveal) {
      await this.audit.record({
        action: 'reveal_sensitive', module: 'applications', objectType: 'application', objectId: id,
        remark: '查看候选人敏感字段明文', after: { candidate_name: app.candidate_name },
      }, req);
    }
    const response = {
      ...app,
      access_token: undefined,
      candidate: candidate ? { ...candidate, work_experiences: jsonArray(candidate.work_experiences), skill_ids: jsonArray(candidate.skill_ids) } : null,
      status_logs: statusLogs,
      interviews,
      offers,
      notifications,
      resume,
      privacy_requests: privacyRequests,
      portal_url: portalUrl(app.access_token),
    };
    if (!reveal) {
      if (response.candidate) {
        response.candidate = maskCandidate(response.candidate);
      }
      Object.assign(response, maskCandidate(response));
    }
    return response;
  }

  async update(id: string, body: any, req: Request) {
    const app = await this.db.queryOne<any>(`SELECT * FROM applications WHERE id = ?`, [id]);
    if (!app) throw new NotFoundException({ code: 'NOT_FOUND', message: '投递不存在' });
    const candidateFields = ['name', 'gender', 'age', 'ethinicity', 'ethnicity', 'political_status', 'province', 'city', 'district',
      'address_detail', 'education_level', 'education_type', 'school', 'major', 'expected_salary_min',
      'expected_salary_max', 'salary_unit', 'email', 'phone', 'self_description', 'work_experiences', 'skill_ids'];
    const appFields = ['source_channel', 'campaign', 'match_score'];
    const source = { ...body, ...(body.candidate || {}) };
    await this.db.transaction(async (conn) => {
      const cFields: string[] = [];
      const cParams: any[] = [];
      for (const key of candidateFields) {
        if (source[key] !== undefined) {
          const value = (key === 'work_experiences' || key === 'skill_ids') && source[key] != null ? JSON.stringify(source[key]) : source[key];
          cFields.push(`${key} = ?`);
          cParams.push(value);
        }
      }
      if (cFields.length) {
        cFields.push('updated_by = ?');
        cParams.push(req.authz?.platformUserId || req.appUser?.id || null, app.candidate_id);
        await conn.execute(`UPDATE candidates SET ${cFields.join(', ')} WHERE id = ?`, cParams);
      }
      const aFields: string[] = [];
      const aParams: any[] = [];
      for (const key of appFields) {
        if (body[key] !== undefined) { aFields.push(`${key} = ?`); aParams.push(body[key]); }
      }
      if (aFields.length) {
        aFields.push('updated_by = ?');
        aParams.push(req.authz?.platformUserId || req.appUser?.id || null, id);
        await conn.execute(`UPDATE applications SET ${aFields.join(', ')} WHERE id = ?`, aParams);
      }
    });
    await this.audit.record({ action: 'update', module: 'applications', objectType: 'application', objectId: id, after: { ...app, ...body } }, req);
    if (body.match_score === undefined) await this.match.computeForApplication(id);
    return this.detail(id, req, false);
  }

  private resolvePath(from: string, to: ApplicationStatus): ApplicationStatus[] | null {
    if (from === to) return [];
    if (canTransition(from as ApplicationStatus, to)) return [to];
    const viaScreening: ApplicationStatus[] = ['screening', to];
    if (canTransition(from as ApplicationStatus, 'screening') && canTransition('screening', to)) return viaScreening;
    return null;
  }

  async changeStatus(id: string, toStatus: string, note: string | undefined, req: Request) {
    if (!(APPLICATION_STATUSES as readonly string[]).includes(toStatus)) {
      throw new BadRequestException({ code: 'INVALID_STATUS', message: `非法状态：${toStatus}` });
    }
    const app = await this.db.queryOne<any>(
      `SELECT a.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name
         FROM applications a LEFT JOIN candidates c ON c.id = a.candidate_id
         LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN companies co ON co.id = a.company_id WHERE a.id = ? LIMIT 1`, [id],
    );
    if (!app) throw new NotFoundException({ code: 'NOT_FOUND', message: '投递不存在' });
    const path = this.resolvePath(app.status, toStatus as ApplicationStatus);
    if (!path) {
      throw new BadRequestException({
        code: 'INVALID_TRANSITION',
        message: `不允许从 ${app.status} 流转到 ${toStatus}`,
        details: `允许的状态：${(ALLOWED_TRANSITIONS[app.status as ApplicationStatus] || []).join('、')}`,
      });
    }
    const operator = req.authz?.name || req.appUser?.name || '系统';
    const operatorId = req.authz?.platformUserId || req.appUser?.id || null;
    let current = app.status as ApplicationStatus;
    for (const next of path) {
      await this.db.transaction(async (conn) => {
        await conn.execute(
          `UPDATE applications SET status = ?, status_changed_at = CURRENT_TIMESTAMP(3), updated_by = ? WHERE id = ?`,
          [next, operatorId, id],
        );
        await conn.execute(
          `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [randomUUID(), id, current, next, operatorId, operator, note || null],
        );
      });
      current = next;
    }
    await this.audit.record({ action: 'change_status', module: 'applications', objectType: 'application', objectId: id, before: { status: app.status }, after: { status: toStatus }, remark: note }, req);
    await this.notifyStatus(toStatus, app, note);
    return this.detail(id, req, false);
  }

  private async notifyStatus(toStatus: string, app: any, note?: string) {
    const templateMap: Record<string, string> = {
      screening_passed: 'screening_passed', screening_failed: 'screening_failed',
      hired: 'hired', not_hired: 'not_hired',
    };
    const templateCode = templateMap[toStatus];
    if (!templateCode) return;
    await this.notifications.send(templateCode, {
      candidateName: app.candidate_name, jobTitle: app.job_title, companyName: app.company_name,
      statusText: toStatus, applicationNo: app.application_no, portalUrl: portalUrl(app.access_token),
      reason: note || '', sentAt: new Date().toISOString(),
    }, {
      applicationId: app.id, candidateId: app.candidate_id, recipientName: app.candidate_name,
      recipientEmail: app.candidate_email, senderId: app.updated_by || null,
    });
  }

  async batchScreen(ids: string[], result: 'pass' | 'fail', req: Request) {
    if (!Array.isArray(ids) || !ids.length) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '请选择投递记录' });
    if (result !== 'pass' && result !== 'fail') throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'result 仅支持 pass/fail' });
    const target: ApplicationStatus = result === 'pass' ? 'screening_passed' : 'screening_failed';
    const rows = await this.db.query<any>(`SELECT * FROM applications WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    if (rows.length !== ids.length) throw new BadRequestException({ code: 'NOT_FOUND', message: '部分投递记录不存在' });
    const plans: { id: string; from: string; steps: ApplicationStatus[] }[] = [];
    const invalid: string[] = [];
    for (const row of rows) {
      const steps = this.resolvePath(row.status, target);
      if (!steps) invalid.push(row.application_no || row.id);
      else plans.push({ id: row.id, from: row.status, steps });
    }
    if (invalid.length) {
      throw new BadRequestException({
        code: 'INVALID_TRANSITION',
        message: `以下投递当前状态不允许批量初筛：${invalid.join('、')}`,
      });
    }
    const operator = req.authz?.name || req.appUser?.name || '系统';
    const operatorId = req.authz?.platformUserId || req.appUser?.id || null;
    await this.db.transaction(async (conn: TxConnection) => {
      for (const plan of plans) {
        let current = plan.from;
        for (const step of plan.steps) {
          await conn.execute(
            `UPDATE applications SET status = ?, status_changed_at = CURRENT_TIMESTAMP(3), updated_by = ? WHERE id = ?`,
            [step, operatorId, plan.id],
          );
          await conn.execute(
            `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [randomUUID(), plan.id, current, step, operatorId, operator, '批量初筛'],
          );
          current = step;
        }
      }
    });
    await this.audit.record({ action: 'batch_screen', module: 'applications', objectType: 'application', objectId: ids[0], after: { ids, result } }, req);
    return { updated: plans.length, result, status: target };
  }

  async exportCsv(filters: Record<string, any>, req: Request) {
    const { where, params } = buildApplicationFilters(filters || {}, req.authz?.companyScopes);
    const rows = await this.db.query<any>(
      `SELECT ${APP_LIST_SELECT} ${APP_LIST_FROM} ${where} ORDER BY a.submitted_at DESC LIMIT 10000`, params,
    );
    const headers = [
      { key: 'application_no', label: '投递编号' }, { key: 'status', label: '状态' },
      { key: 'candidate_name', label: '候选人' }, { key: 'gender', label: '性别' }, { key: 'age', label: '年龄' },
      { key: 'phone', label: '手机号' }, { key: 'email', label: '邮箱' },
      { key: 'education_level', label: '学历' }, { key: 'school', label: '学校' }, { key: 'major', label: '专业' },
      { key: 'expected_salary_min', label: '期望薪资下限' }, { key: 'expected_salary_max', label: '期望薪资上限' },
      { key: 'city', label: '城市' }, { key: 'job_title', label: '职位' }, { key: 'company_name', label: '公司' },
      { key: 'match_score', label: '匹配分' }, { key: 'submitted_at', label: '投递时间' },
    ];
    const masked = rows.map((r) => maskCandidate(r));
    const csv = toCsv(headers, masked);
    const fileName = `applications_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.csv`;
    const operator = req.authz?.name || req.appUser?.name || null;
    await this.db.execute(
      `INSERT INTO data_exports (id, operator_id, operator_name, field_scope, filters, row_count, file_name, file_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), req.authz?.platformUserId || req.appUser?.id || null, operator,
        JSON.stringify(headers.map((h) => h.key)), JSON.stringify(filters || {}), masked.length, fileName, sha256(csv)],
    );
    await this.audit.record({ action: 'export', module: 'applications', objectType: 'data_export', after: { row_count: masked.length, filters } }, req);
    return { fileName, csv, rowCount: masked.length };
  }

  async recomputeMatch(id: string) {
    return this.match.breakdown(id);
  }
}
