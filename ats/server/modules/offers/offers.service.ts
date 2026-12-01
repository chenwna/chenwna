import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { SettingsService } from '../../common/services/settings.service';
import { NotificationService } from '../../common/services/notification.service';
import { paginated, parsePage } from '../../common/utils/common';
import { addDays, dateOnly } from '../../common/utils/time';
import { buildOfferNo, randomToken } from '../../common/utils/token';
import { canTransition } from '@shared/api.interface';
import { actorOf, maskCandidate } from '../shared/ats.util';

const appBaseUrl = () => (process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/$/, '');

@Injectable()
export class OffersService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationService,
  ) {}

  async list(query: Record<string, any>, scopes: string[] | null | undefined) {
    await this.expireAll();
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.status) { clauses.push('o.offer_status = ?'); params.push(query.status); }
    if (query.approvalStatus) { clauses.push('o.approval_status = ?'); params.push(query.approvalStatus); }
    if (query.jobId) { clauses.push('o.job_id = ?'); params.push(query.jobId); }
    if (query.companyId) { clauses.push('o.company_id = ?'); params.push(query.companyId); }
    if (query.keyword) {
      clauses.push('(o.offer_no LIKE ? OR c.name LIKE ? OR j.title LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    if (scopes && scopes.length) {
      clauses.push(`o.company_id IN (${scopes.map(() => '?').join(',')})`);
      params.push(...scopes);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const base = `FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id
      LEFT JOIN jobs j ON j.id = o.job_id LEFT JOIN companies co ON co.id = o.company_id`;
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total ${base} ${where}`, params);
    const rows = await this.db.query<any>(
      `SELECT o.*, c.name AS candidate_name, c.phone, c.email, j.title AS job_title, co.name AS company_name
         ${base} ${where} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(rows.map((r) => maskCandidate(r)), totalRow?.total || 0, page, pageSize);
  }

  async detail(id: string) {
    await this.expireOne(id);
    const offer = await this.db.queryOne<any>(
      `SELECT o.*, c.name AS candidate_name, c.phone, c.email, c.education_level, c.school, c.major,
              j.title AS job_title, co.name AS company_name, a.application_no, a.status AS application_status
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id
         LEFT JOIN jobs j ON j.id = o.job_id LEFT JOIN companies co ON co.id = o.company_id
         LEFT JOIN applications a ON a.id = o.application_id
        WHERE o.id = ? LIMIT 1`, [id],
    );
    if (!offer) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Offer 不存在' });
    const logs = await this.db.query<any>(`SELECT * FROM offer_logs WHERE offer_id = ? ORDER BY created_at ASC`, [id]);
    return { ...maskCandidate(offer), logs };
  }

  async create(body: any, req: Request) {
    if (!body.application_id) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '请选择投递记录' });
    const app = await this.db.queryOne<any>(
      `SELECT a.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name
         FROM applications a LEFT JOIN candidates c ON c.id = a.candidate_id
         LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN companies co ON co.id = a.company_id WHERE a.id = ? LIMIT 1`,
      [body.application_id],
    );
    if (!app) throw new BadRequestException({ code: 'NOT_FOUND', message: '投递不存在' });
    if (!body.salary || !body.start_date) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '薪资金额与入职日期为必填项' });
    }
    const validDays = Math.max(1, Number(body.valid_days) || await this.settings.getOfferValidDays());
    const id = randomUUID();
    const offerNo = body.offer_no || buildOfferNo();
    const confirmToken = randomToken(12);
    const expiresAt = addDays(new Date(), validDays);
    const actor = actorOf(req);
    await this.db.execute(
      `INSERT INTO offers (id, offer_no, application_id, candidate_id, company_id, job_id, salary, salary_period,
         currency, start_date, valid_days, expires_at, approval_status, offer_status, conditions, remark,
         created_by, confirm_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'draft', ?, ?, ?, ?)`,
      [id, offerNo, app.id, app.candidate_id, app.company_id, app.job_id, Number(body.salary),
        body.salary_period || '元/月', body.currency || 'CNY', body.start_date, validDays, expiresAt,
        body.conditions || null, body.remark || null, actor.id, confirmToken],
    );
    await this.addLog(id, 'create', req, '创建 Offer');
    await this.notifications.send('offer_created', {
      candidateName: app.candidate_name, jobTitle: app.job_title, companyName: app.company_name,
      offerNo, offerSalary: Number(body.salary), offerStartDate: body.start_date,
      offerExpireAt: expiresAt.toISOString(), applicationNo: app.application_no,
    }, {
      applicationId: app.id, offerId: id, candidateId: app.candidate_id,
      recipientName: app.candidate_name, recipientEmail: app.candidate_email, senderId: actor.id,
    });
    await this.audit.record({ action: 'create', module: 'offers', objectType: 'offer', objectId: id, after: { offer_no: offerNo, application_id: app.id, salary: body.salary } }, req);
    return this.detail(id);
  }

  async update(id: string, body: any, req: Request) {
    const before = await this.db.queryOne<any>(`SELECT * FROM offers WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Offer 不存在' });
    if (before.offer_status !== 'draft') throw new BadRequestException({ code: 'INVALID_STATE', message: '仅草稿状态的 Offer 可编辑' });
    const fields: string[] = [];
    const params: any[] = [];
    for (const key of ['salary', 'salary_period', 'currency', 'start_date', 'valid_days', 'conditions', 'remark']) {
      if (body[key] !== undefined) { fields.push(`${key} = ?`); params.push(body[key]); }
    }
    if (body.valid_days !== undefined) {
      fields.push('expires_at = ?');
      params.push(addDays(new Date(), Math.max(1, Number(body.valid_days) || 7)));
    }
    if (!fields.length) return this.detail(id);
    fields.push('updated_by = ?');
    params.push(actorOf(req).id, id);
    await this.db.execute(`UPDATE offers SET ${fields.join(', ')} WHERE id = ?`, params);
    await this.audit.record({ action: 'update', module: 'offers', objectType: 'offer', objectId: id, before, after: body }, req);
    return this.detail(id);
  }

  async submit(id: string, req: Request) {
    const offer = await this.requireOffer(id);
    if (offer.approval_status !== 'draft') throw new BadRequestException({ code: 'INVALID_STATE', message: '仅草稿审批状态可提交审批' });
    await this.db.execute(
      `UPDATE offers SET approval_status = 'pending_approval', updated_by = ? WHERE id = ?`, [actorOf(req).id, id],
    );
    await this.addLog(id, 'submit', req, '提交审批');
    await this.audit.record({ action: 'submit', module: 'offers', objectType: 'offer', objectId: id }, req);
    return this.detail(id);
  }

  async send(id: string, req: Request) {
    await this.expireOne(id);
    const offer = await this.requireOffer(id);
    if (offer.approval_status !== 'approved') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: 'Offer 需审批通过后才能发送' });
    }
    if (!['draft', 'approved'].includes(offer.offer_status)) {
      throw new BadRequestException({ code: 'INVALID_STATE', message: '当前 Offer 状态不可发送' });
    }
    const app = await this.db.queryOne<any>(`SELECT * FROM applications WHERE id = ?`, [offer.application_id]);
    if (app && app.status !== 'offer_sent' && !canTransition(app.status, 'offer_sent')) {
      throw new BadRequestException({ code: 'INVALID_TRANSITION', message: `投递状态 ${app.status} 不允许发送 Offer` });
    }
    const validDays = Number(offer.valid_days) || 7;
    const expiresAt = addDays(new Date(), validDays);
    await this.db.execute(
      `UPDATE offers SET offer_status = 'sent', sent_at = CURRENT_TIMESTAMP(3), expires_at = ?, updated_by = ? WHERE id = ?`,
      [expiresAt, actorOf(req).id, id],
    );
    if (app && app.status !== 'offer_sent') {
      await this.db.execute(`UPDATE applications SET status = 'offer_sent', status_changed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [app.id]);
      await this.db.execute(
        `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
         VALUES (?, ?, ?, 'offer_sent', ?, ?, 'Offer 已发送')`,
        [randomUUID(), app.id, app.status, actorOf(req).id, actorOf(req).name || '系统'],
      );
    }
    const full = await this.db.queryOne<any>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name,
              a.application_no, a.access_token
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id LEFT JOIN jobs j ON j.id = o.job_id
         LEFT JOIN companies co ON co.id = o.company_id LEFT JOIN applications a ON a.id = o.application_id
        WHERE o.id = ?`, [id],
    );
    await this.addLog(id, 'send', req, '发送 Offer');
    await this.audit.record({ action: 'send', module: 'offers', objectType: 'offer', objectId: id }, req);
    await this.notifications.send('offer_sent', {
      candidateName: full.candidate_name, jobTitle: full.job_title, companyName: full.company_name,
      offerNo: full.offer_no, offerSalary: full.salary, offerStartDate: dateOnly(full.start_date),
      offerExpireAt: expiresAt.toISOString(), applicationNo: full.application_no,
      respondUrl: `${appBaseUrl()}/offers/respond/${full.confirm_token}`,
      portalUrl: `${appBaseUrl()}/portal/${full.access_token}`,
    }, {
      applicationId: full.application_id, offerId: id, candidateId: full.candidate_id,
      recipientName: full.candidate_name, recipientEmail: full.candidate_email, senderId: actorOf(req).id,
    });
    return this.detail(id);
  }

  async cancel(id: string, req: Request) {
    const offer = await this.requireOffer(id);
    if (['archived', 'cancelled'].includes(offer.offer_status)) {
      throw new BadRequestException({ code: 'INVALID_STATE', message: '当前 Offer 已结束' });
    }
    await this.db.execute(
      `UPDATE offers SET offer_status = 'cancelled', approval_status = IF(approval_status = 'pending_approval', 'cancelled', approval_status), updated_by = ? WHERE id = ?`,
      [actorOf(req).id, id],
    );
    await this.addLog(id, 'cancel', req, '取消 Offer');
    await this.audit.record({ action: 'cancel', module: 'offers', objectType: 'offer', objectId: id }, req);
    return this.detail(id);
  }

  async archive(id: string, req: Request) {
    await this.requireOffer(id);
    await this.db.execute(`UPDATE offers SET offer_status = 'archived', updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
    await this.addLog(id, 'archive', req, '归档 Offer');
    await this.audit.record({ action: 'archive', module: 'offers', objectType: 'offer', objectId: id }, req);
    return this.detail(id);
  }

  async confirmOnboard(id: string, req: Request) {
    const offer = await this.requireOffer(id);
    const app = await this.db.queryOne<any>(`SELECT * FROM applications WHERE id = ?`, [offer.application_id]);
    if (!app) throw new BadRequestException({ code: 'NOT_FOUND', message: '关联投递不存在' });
    if (app.status !== 'offer_confirmed') {
      if (!canTransition(app.status, 'hired')) {
        throw new BadRequestException({ code: 'INVALID_TRANSITION', message: `投递状态 ${app.status} 无法确认入职` });
      }
    }
    await this.db.execute(`UPDATE applications SET status = 'hired', status_changed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [app.id]);
    await this.db.execute(
      `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
       VALUES (?, ?, ?, 'hired', ?, ?, '确认入职')`,
      [randomUUID(), app.id, app.status, actorOf(req).id, actorOf(req).name || '系统'],
    );
    await this.db.execute(`UPDATE offers SET offer_status = 'archived', responded_at = COALESCE(responded_at, CURRENT_TIMESTAMP(3)), updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
    await this.addLog(id, 'confirm_onboard', req, '确认候选人入职');
    await this.audit.record({ action: 'confirm_onboard', module: 'offers', objectType: 'offer', objectId: id }, req);
    return this.detail(id);
  }

  async approve(id: string, comment: string | undefined, req: Request) {
    const offer = await this.requireOffer(id);
    if (offer.approval_status !== 'pending_approval') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: '仅待审批的 Offer 可审批通过' });
    }
    await this.db.execute(
      `UPDATE offers SET approval_status = 'approved', offer_status = IF(offer_status IN ('draft','pending_approval'), 'approved', offer_status),
         approver_id = ?, approved_at = CURRENT_TIMESTAMP(3), updated_by = ? WHERE id = ?`,
      [actorOf(req).id, actorOf(req).id, id],
    );
    await this.addLog(id, 'approve', req, comment || '审批通过');
    await this.audit.record({ action: 'approve', module: 'offers', objectType: 'offer', objectId: id, remark: comment }, req);
    const full = await this.db.queryOne<any>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id LEFT JOIN jobs j ON j.id = o.job_id
         LEFT JOIN companies co ON co.id = o.company_id WHERE o.id = ?`, [id],
    );
    await this.notifications.send('offer_approved', {
      candidateName: full.candidate_name, jobTitle: full.job_title, companyName: full.company_name,
      offerNo: full.offer_no, approver: actorOf(req).name || '', statusText: '已通过',
    }, {
      applicationId: full.application_id, offerId: id, candidateId: full.candidate_id,
      recipientName: full.candidate_name, recipientEmail: full.candidate_email, senderId: actorOf(req).id,
    });
    return this.detail(id);
  }

  async reject(id: string, comment: string | undefined, req: Request) {
    const offer = await this.requireOffer(id);
    if (offer.approval_status !== 'pending_approval') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: '仅待审批的 Offer 可驳回' });
    }
    await this.db.execute(
      `UPDATE offers SET approval_status = 'rejected', updated_by = ? WHERE id = ?`, [actorOf(req).id, id],
    );
    await this.addLog(id, 'reject', req, comment || '审批驳回');
    await this.audit.record({ action: 'reject', module: 'offers', objectType: 'offer', objectId: id, remark: comment }, req);
    return this.detail(id);
  }

  async returnForRevision(id: string, comment: string | undefined, req: Request) {
    const offer = await this.requireOffer(id);
    if (offer.approval_status !== 'pending_approval') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: '仅待审批的 Offer 可退回修改' });
    }
    await this.db.execute(`UPDATE offers SET approval_status = 'draft', updated_by = ? WHERE id = ?`, [actorOf(req).id, id]);
    await this.addLog(id, 'return', req, comment || '退回修改');
    await this.audit.record({ action: 'return', module: 'offers', objectType: 'offer', objectId: id, remark: comment }, req);
    return this.detail(id);
  }

  async approvals(tab: string) {
    await this.expireAll();
    const where = tab === 'handled'
      ? `o.approval_status IN ('approved','rejected','cancelled')`
      : `o.approval_status = 'pending_approval'`;
    const rows = await this.db.query<any>(
      `SELECT o.*, c.name AS candidate_name, j.title AS job_title, co.name AS company_name
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id
         LEFT JOIN jobs j ON j.id = o.job_id LEFT JOIN companies co ON co.id = o.company_id
        WHERE ${where} ORDER BY o.created_at DESC LIMIT 200`,
    );
    return rows.map((r) => maskCandidate(r));
  }

  async expireAll(): Promise<number> {
    const rows = await this.db.query<any>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id
         LEFT JOIN jobs j ON j.id = o.job_id LEFT JOIN companies co ON co.id = o.company_id
        WHERE o.offer_status IN ('sent','approved') AND o.expires_at < CURRENT_TIMESTAMP(3)`,
    );
    for (const offer of rows) await this.markExpired(offer);
    return rows.length;
  }

  async expireOne(id: string): Promise<boolean> {
    const offer = await this.db.queryOne<any>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id
         LEFT JOIN jobs j ON j.id = o.job_id LEFT JOIN companies co ON co.id = o.company_id
        WHERE o.id = ? AND o.offer_status IN ('sent','approved') AND o.expires_at < CURRENT_TIMESTAMP(3) LIMIT 1`, [id],
    );
    if (!offer) return false;
    await this.markExpired(offer);
    return true;
  }

  private async markExpired(offer: any) {
    await this.db.execute(`UPDATE offers SET offer_status = 'expired' WHERE id = ?`, [offer.id]);
    await this.db.execute(
      `INSERT INTO offer_logs (id, offer_id, action, operator_id, operator_name, comment)
       VALUES (?, ?, 'expire', NULL, '系统', 'Offer 已过期')`,
      [randomUUID(), offer.id],
    );
    await this.notifications.send('offer_expired', {
      candidateName: offer.candidate_name, jobTitle: offer.job_title, companyName: offer.company_name,
      offerNo: offer.offer_no, offerExpireAt: offer.expires_at, statusText: '已过期',
    }, {
      applicationId: offer.application_id, offerId: offer.id, candidateId: offer.candidate_id,
      recipientName: offer.candidate_name, recipientEmail: offer.candidate_email, senderId: null,
    });
  }

  async getByConfirmToken(token: string) {
    await this.expireByToken(token);
    const offer = await this.db.queryOne<any>(
      `SELECT o.*, c.name AS candidate_name, j.title AS job_title, co.name AS company_name, a.access_token
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id
         LEFT JOIN jobs j ON j.id = o.job_id LEFT JOIN companies co ON co.id = o.company_id
         LEFT JOIN applications a ON a.id = o.application_id
        WHERE o.confirm_token = ? LIMIT 1`, [token],
    );
    if (!offer) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Offer 不存在或链接已失效' });
    return {
      ...maskCandidate(offer),
      access_token: undefined,
      confirm_token: undefined,
      expired: offer.offer_status === 'expired' || new Date(offer.expires_at).getTime() < Date.now(),
    };
  }

  private async expireByToken(token: string) {
    const offer = await this.db.queryOne<any>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title, co.name AS company_name
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id
         LEFT JOIN jobs j ON j.id = o.job_id LEFT JOIN companies co ON co.id = o.company_id
        WHERE o.confirm_token = ? AND o.offer_status IN ('sent','approved') AND o.expires_at < CURRENT_TIMESTAMP(3) LIMIT 1`,
      [token],
    );
    if (offer) await this.markExpired(offer);
  }

  async respondByToken(token: string, action: 'accept' | 'decline', req?: Request) {
    if (action !== 'accept' && action !== 'decline') {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'action 仅支持 accept/decline' });
    }
    const offer = await this.db.queryOne<any>(
      `SELECT o.*, c.name AS candidate_name, c.email AS candidate_email, j.title AS job_title,
              co.name AS company_name, a.status AS application_status, a.access_token
         FROM offers o LEFT JOIN candidates c ON c.id = o.candidate_id
         LEFT JOIN jobs j ON j.id = o.job_id LEFT JOIN companies co ON co.id = o.company_id
         LEFT JOIN applications a ON a.id = o.application_id
        WHERE o.confirm_token = ? LIMIT 1`, [token],
    );
    if (!offer) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Offer 不存在或链接已失效' });
    if (offer.offer_status === 'expired' || new Date(offer.expires_at).getTime() < Date.now()) {
      await this.markExpired(offer);
      throw new BadRequestException({ code: 'OFFER_EXPIRED', message: 'Offer 已过期，无法响应' });
    }
    if (offer.offer_status !== 'sent') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: '当前 Offer 状态不可响应' });
    }
    if (action === 'accept') {
      await this.db.execute(
        `UPDATE offers SET offer_status = 'candidate_confirmed', responded_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [offer.id],
      );
      if (offer.application_status === 'offer_sent') {
        await this.db.execute(
          `UPDATE applications SET status = 'offer_confirmed', status_changed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [offer.application_id],
        );
        await this.db.execute(
          `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
           VALUES (?, ?, 'offer_sent', 'offer_confirmed', NULL, '候选人', '候选人接受 Offer')`,
          [randomUUID(), offer.application_id],
        );
      }
      await this.db.execute(
        `INSERT INTO offer_logs (id, offer_id, action, operator_id, operator_name, operator_role, comment)
         VALUES (?, ?, 'accept', NULL, ?, 'candidate', '候选人接受 Offer')`,
        [randomUUID(), offer.id, offer.candidate_name],
      );
    } else {
      await this.db.execute(
        `UPDATE offers SET offer_status = 'candidate_declined', responded_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [offer.id],
      );
      if (offer.application_status === 'offer_sent') {
        await this.db.execute(
          `UPDATE applications SET status = 'candidate_withdrawn', status_changed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [offer.application_id],
        );
        await this.db.execute(
          `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
           VALUES (?, ?, 'offer_sent', 'candidate_withdrawn', NULL, '候选人', '候选人放弃 Offer')`,
          [randomUUID(), offer.application_id],
        );
      }
      await this.db.execute(
        `INSERT INTO offer_logs (id, offer_id, action, operator_id, operator_name, operator_role, comment)
         VALUES (?, ?, 'decline', NULL, ?, 'candidate', '候选人放弃 Offer')`,
        [randomUUID(), offer.id, offer.candidate_name],
      );
      await this.notifications.send('candidate_declined', {
        candidateName: offer.candidate_name, jobTitle: offer.job_title, companyName: offer.company_name,
        offerNo: offer.offer_no, reason: '候选人放弃 Offer',
      }, {
        applicationId: offer.application_id, offerId: offer.id, candidateId: offer.candidate_id,
        recipientName: offer.candidate_name, recipientEmail: offer.candidate_email, senderId: null,
      });
    }
    if (req) await this.audit.record({ action: `candidate_${action}`, module: 'offers', objectType: 'offer', objectId: offer.id }, req);
    const detail = await this.detail(offer.id);
    return { ...detail, confirm_token: undefined };
  }

  private async requireOffer(id: string) {
    const offer = await this.db.queryOne<any>(`SELECT * FROM offers WHERE id = ?`, [id]);
    if (!offer) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Offer 不存在' });
    return offer;
  }

  private async addLog(offerId: string, action: string, req: Request | undefined, comment: string) {
    const actor = req ? actorOf(req) : { id: null, name: '系统', roles: null };
    await this.db.execute(
      `INSERT INTO offer_logs (id, offer_id, action, operator_id, operator_name, operator_role, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), offerId, action, actor.id, actor.name, actor.roles, comment],
    );
  }
}
