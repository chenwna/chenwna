import {
  BadRequestException,
  Body,
  Controller,
  Get,
  GoneException,
  Headers,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import {
  APPLICATION_STATUS_LABELS,
  ApplicationStatus,
  GENDERS,
  INTERVIEW_MODE_LABELS,
  INTERVIEW_RESULT_LABELS,
  INTERVIEW_STATUS_LABELS,
  InterviewMode,
  InterviewResult,
  InterviewStatus,
  NOTIFICATION_STATUS_LABELS,
  NotificationStatus,
  POLITICAL_STATUSES,
  PRIVACY_REQUEST_STATUS_LABELS,
  PRIVACY_REQUEST_TYPE_LABELS,
  PRIVACY_REQUEST_TYPES,
  PrivacyRequestStatus,
  PrivacyRequestType,
  OfferFlowStatus,
  OFFER_FLOW_STATUS_LABELS,
} from '@shared/api.interface';
import { AuditService } from '../../common/services/audit.service';
import { MatchScoreService } from '../../common/services/match-score.service';
import { NotificationService } from '../../common/services/notification.service';
import { StorageService } from '../../common/services/storage.service';
import { MysqlService } from '../../database/mysql.service';
import { buildApplicationNo, randomToken } from '../../common/utils/token';
import { maskAddress, maskEmail, maskName, maskPhone } from '../../common/utils/mask';

interface WorkExperience {
  company?: string;
  title?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

interface ApplyBody {
  linkToken?: string;
  name?: string;
  gender?: string;
  age?: number;
  ethnicity?: string;
  politicalStatus?: string;
  province?: string;
  city?: string;
  district?: string;
  addressDetail?: string;
  educationLevel?: string;
  educationType?: string;
  school?: string;
  major?: string;
  expectedSalaryMin?: number;
  expectedSalaryMax?: number;
  salaryUnit?: string;
  email?: string;
  phone?: string;
  workExperiences?: WorkExperience[];
  skillIds?: string[];
  selfDescription?: string;
  isSupplement?: boolean;
  parentApplicationId?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^(\+?\d{7,20})$/;

const allowedMime = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const allowedExt = ['pdf', 'doc', 'docx'];

@Injectable()
export class PublicService {
  private readonly lookupHits = new Map<string, number[]>();

  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly matchScore: MatchScoreService,
    private readonly storage: StorageService,
  ) {}

  private portalUrl(accessToken: string) {
    const base = (process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
    return `${base}/portal/${accessToken}`;
  }

  private respondUrl(confirmToken: string) {
    const base = (process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
    return `${base}/offers/respond/${confirmToken}`;
  }

  private vars(input: {
    candidateName?: string;
    jobTitle?: string;
    companyName?: string;
    statusText?: string;
    applicationNo?: string;
    portalUrl?: string;
    actionUrl?: string;
    nextStep?: string;
    reason?: string;
  }) {
    return {
      ...input,
      sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
    };
  }

  private checkRateLimit(ip: string) {
    const now = Date.now();
    const recent = (this.lookupHits.get(ip) || []).filter((t) => now - t < 60_000);
    if (recent.length >= 10) {
      throw new BadRequestException('查询过于频繁，请稍后再试');
    }
    recent.push(now);
    this.lookupHits.set(ip, recent);
    if (this.lookupHits.size > 1000) {
      for (const [key, times] of this.lookupHits) {
        if (!times.some((t) => now - t < 60_000)) this.lookupHits.delete(key);
      }
    }
  }

  async jobs(query: Record<string, unknown>) {
    const where = [`j.status = 'open'`];
    const params: unknown[] = [];
    if (query.keyword) {
      where.push('(j.title LIKE ? OR c.name LIKE ? OR j.location LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    if (query.companyId) {
      where.push('j.company_id = ?');
      params.push(query.companyId);
    }
    const items = await this.db.query<Record<string, unknown>>(
      `SELECT j.id, j.title, j.location, j.description, j.requirements, j.salary_min, j.salary_max, j.headcount, j.created_at,
              c.id AS company_id, c.name AS company_name,
              (SELECT l.token FROM apply_links l
                WHERE l.job_id = j.id AND l.status = 'active' AND l.expires_at > CURRENT_TIMESTAMP(3)
                ORDER BY l.created_at DESC LIMIT 1) AS apply_token,
              (SELECT GROUP_CONCAT(s.name ORDER BY s.name SEPARATOR '、')
                 FROM job_skills js JOIN skills s ON s.id = js.skill_id
                WHERE js.job_id = j.id) AS skill_names
         FROM jobs j JOIN companies c ON c.id = j.company_id
        WHERE ${where.join(' AND ')}
        ORDER BY j.created_at DESC
        LIMIT 100`,
      params,
    );
    return { items };
  }

  async skills() {
    return this.db.query(
      `SELECT id, name, category FROM skills WHERE status = 'active' ORDER BY category ASC, name ASC`,
    );
  }

  async companies() {
    return this.db.query(
      `SELECT id, name FROM companies WHERE status = 'active' ORDER BY created_at ASC`,
    );
  }

  async resolveLink(token: string) {
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT l.*, j.title, j.location, j.description, j.requirements, j.salary_min, j.salary_max,
              j.status AS job_status, j.headcount, c.name AS company_name, c.id AS company_id
         FROM apply_links l
         JOIN jobs j ON j.id = l.job_id
         JOIN companies c ON c.id = l.company_id
        WHERE l.token = ? LIMIT 1`,
      [token],
    );
    if (!row) throw new NotFoundException({ code: 'LINK_NOT_FOUND', message: '投递链接不存在' });

    if (row.status === 'closed') {
      throw new GoneException({ code: 'LINK_CLOSED', message: '该投递链接已关闭' });
    }
    if (new Date(String(row.expires_at)).getTime() < Date.now()) {
      if (row.status !== 'expired') {
        await this.db.execute(`UPDATE apply_links SET status = 'expired' WHERE id = ?`, [row.id]);
      }
      throw new GoneException({ code: 'LINK_EXPIRED', message: '该投递链接已过期' });
    }
    if (row.job_status !== 'open') {
      throw new GoneException({ code: 'JOB_CLOSED', message: '该职位已关闭' });
    }
    const skills = await this.db.query<{ id: string; name: string }>(
      `SELECT s.id, s.name FROM job_skills js JOIN skills s ON s.id = js.skill_id WHERE js.job_id = ?`,
      [row.job_id],
    );
    return {
      link: {
        id: row.id,
        token: row.token,
        channel: row.channel,
        campaign: row.campaign,
        expiresAt: row.expires_at,
        submitCount: row.submit_count,
      },
      job: {
        id: row.job_id,
        title: row.title,
        location: row.location,
        description: row.description,
        requirements: row.requirements,
        salaryMin: row.salary_min,
        salaryMax: row.salary_max,
        headcount: row.headcount,
      },
      company: { id: row.company_id, name: row.company_name },
      skills,
    };
  }

  private validateApply(body: ApplyBody) {
    const nameLen = [...(body.name || '')].length;
    if (nameLen < 1 || nameLen > 50) throw new BadRequestException('姓名需为 1-50 个字符');
    if (!body.gender || !(GENDERS as readonly string[]).includes(body.gender)) {
      throw new BadRequestException('请选择性别');
    }
    const age = Number(body.age);
    if (!age || age < 16 || age > 70) throw new BadRequestException('年龄需在 16-70 之间');
    if (!body.ethnicity?.trim()) throw new BadRequestException('民族必填');
    if (!body.politicalStatus || !(POLITICAL_STATUSES as readonly string[]).includes(body.politicalStatus)) {
      throw new BadRequestException('请选择政治面貌');
    }
    if (!body.province || !body.city || !body.district) throw new BadRequestException('请选择完整居住地区');
    if (!body.educationLevel || !body.educationType) throw new BadRequestException('学历与学历类型必填');
    if (!body.school?.trim() || !body.major?.trim()) throw new BadRequestException('学校与专业必填');
    if (!body.email || !EMAIL_RE.test(body.email)) throw new BadRequestException('邮箱格式不正确');
    if (!body.phone || !PHONE_RE.test(body.phone)) throw new BadRequestException('手机号格式不正确');
    if (body.expectedSalaryMin != null && body.expectedSalaryMax != null) {
      if (Number(body.expectedSalaryMin) > Number(body.expectedSalaryMax)) {
        throw new BadRequestException('期望薪资下限不能大于上限');
      }
    }
    if ((body.selfDescription || '').length > 1000) throw new BadRequestException('自我描述不能超过 1000 字');
    for (const exp of body.workExperiences || []) {
      if (!exp.company?.trim() || !exp.title?.trim() || !exp.startDate) {
        throw new BadRequestException('工作经历需填写公司、职位与开始时间，或清空该条');
      }
    }
  }

  async createApplication(body: ApplyBody) {
    if (!body.linkToken) throw new BadRequestException('缺少投递链接');
    this.validateApply(body);
    const link = await this.resolveLink(body.linkToken);

    const existing = await this.db.queryOne<{
      id: string;
      application_no: string;
      access_token: string;
    }>(
      `SELECT a.id, a.application_no, a.access_token
         FROM applications a JOIN candidates c ON c.id = a.candidate_id
        WHERE a.job_id = ? AND c.phone = ? AND c.email = ? AND a.is_supplement = 0
        ORDER BY a.submitted_at DESC LIMIT 1`,
      [link.job.id, body.phone, body.email],
    );

    if (existing && !body.isSupplement) {
      throw new BadRequestException({
        code: 'DUPLICATE_APPLICATION',
        message: '该职位已有投递记录',
        existingApplicationNo: existing.application_no,
        existingAccessToken: existing.access_token,
        parentApplicationId: existing.id,
      });
    }

    let parentId = body.parentApplicationId || existing?.id || null;
    if (body.isSupplement && parentId) {
      const parent = await this.db.queryOne<{ id: string }>(
        `SELECT a.id FROM applications a JOIN candidates c ON c.id = a.candidate_id
          WHERE a.id = ? AND a.job_id = ? AND c.phone = ? AND c.email = ? LIMIT 1`,
        [parentId, link.job.id, body.phone, body.email],
      );
      if (!parent) throw new BadRequestException('补充投递的原投递记录无效');
    }

    const candidateId = randomUUID();
    const applicationId = randomUUID();
    const accessToken = randomToken(20);
    const applicationNo = buildApplicationNo();
    const now = new Date();

    await this.db.transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO candidates
          (id, name, gender, age, ethnicity, political_status, province, city, district, address_detail,
           education_level, education_type, school, major, expected_salary_min, expected_salary_max,
           salary_unit, email, phone, work_experiences, skill_ids, self_description, is_anonymized,
           created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          candidateId,
          body.name,
          body.gender,
          Number(body.age),
          body.ethnicity,
          body.politicalStatus,
          body.province,
          body.city,
          body.district,
          body.addressDetail || null,
          body.educationLevel,
          body.educationType,
          body.school,
          body.major,
          body.expectedSalaryMin ?? null,
          body.expectedSalaryMax ?? null,
          body.salaryUnit || '元/月',
          body.email,
          body.phone,
          JSON.stringify(body.workExperiences || []),
          JSON.stringify(body.skillIds || []),
          body.selfDescription || null,
          body.phone,
          body.phone,
        ],
      );
      await conn.execute(
        `INSERT INTO applications
          (id, application_no, candidate_id, job_id, company_id, link_id, source_channel, campaign,
           status, submitted_at, status_changed_at, form_snapshot, is_supplement, parent_application_id,
           access_token, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          applicationId,
          applicationNo,
          candidateId,
          link.job.id,
          link.company.id,
          (link.link as Record<string, unknown>).id || null,
          (link.link as Record<string, unknown>).channel || null,
          (link.link as Record<string, unknown>).campaign || null,
          now,
          now,
          JSON.stringify(body),
          body.isSupplement ? 1 : 0,
          parentId,
          accessToken,
          body.phone,
          body.phone,
        ],
      );
      await conn.execute(
        `INSERT INTO application_status_logs
          (id, application_id, from_status, to_status, operator_id, operator_name, note, created_at)
         VALUES (?, ?, NULL, 'submitted', ?, '候选人', '在线投递', ?)`,
        [randomUUID(), applicationId, body.phone, now],
      );
      const linkId = (link.link as Record<string, unknown>).id as string | undefined;
      if (linkId) {
        await conn.execute(`UPDATE apply_links SET submit_count = submit_count + 1 WHERE id = ?`, [linkId]);
      }
    });

    await this.matchScore.computeForApplication(applicationId);
    await this.audit.record({
      action: 'submit',
      module: 'applications',
      objectType: 'application',
      objectId: applicationId,
      operatorId: body.phone,
      operatorName: body.name,
      after: { applicationNo, jobId: link.job.id, companyId: link.company.id, sourceChannel: link.link.channel },
      remark: '候选人投递',
    });
    await this.notifications.send(
      'apply_success',
      this.vars({
        candidateName: body.name,
        jobTitle: String(link.job.title),
        companyName: String(link.company.name),
        applicationNo,
        portalUrl: this.portalUrl(accessToken),
        actionUrl: this.portalUrl(accessToken),
        statusText: APPLICATION_STATUS_LABELS.submitted,
      }),
      {
        applicationId,
        candidateId,
        recipientName: body.name,
        recipientEmail: body.email,
        senderId: body.phone,
      },
    );

    return {
      applicationId,
      applicationNo,
      accessToken,
      portalUrl: this.portalUrl(accessToken),
    };
  }

  async uploadResume(applicationId: string, accessToken: string, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('请选择简历文件');
    const app = await this.db.queryOne<{ id: string; candidate_id: string; access_token: string }>(
      `SELECT id, candidate_id, access_token FROM applications WHERE id = ? AND access_token = ? LIMIT 1`,
      [applicationId, accessToken],
    );
    if (!app) throw new NotFoundException('投递记录不存在或凭证无效');

    const ext = (file.originalname.split('.').pop() || '').toLowerCase();
    if (!allowedExt.includes(ext)) throw new BadRequestException('仅支持 pdf/doc/docx 格式');
    if (!allowedMime.includes(file.mimetype)) throw new BadRequestException('文件类型校验未通过');
    if (file.size > 20 * 1024 * 1024) throw new BadRequestException('文件大小不能超过 20MB');

    const exists = await this.db.queryOne<{ id: string }>(
      `SELECT id FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`,
      [applicationId],
    );
    if (exists) throw new BadRequestException('该投递已有主简历，如需替换请联系招聘管理员');

    const stored = await this.storage.save(file.buffer, file.originalname, file.mimetype);
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO resumes
        (id, application_id, candidate_id, file_name, file_size, mime_type, bucket_id, file_path,
         checksum, scan_status, uploaded_by, uploaded_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))`,
      [
        id,
        applicationId,
        app.candidate_id,
        file.originalname,
        file.size,
        file.mimetype,
        stored.bucketId,
        stored.filePath,
        stored.checksum,
        accessToken,
      ],
    );
    await this.audit.record({
      action: 'upload',
      module: 'resumes',
      objectType: 'application',
      objectId: applicationId,
      operatorId: accessToken,
      operatorName: '候选人',
      after: { fileName: file.originalname, fileSize: file.size, scanStatus: 'valid' },
    });
    return { id, fileName: file.originalname, fileSize: file.size, scanStatus: 'valid' };
  }

  async lookup(body: { phone?: string; email?: string }, ip: string) {
    this.checkRateLimit(ip);
    if (!body.phone || !body.email) throw new BadRequestException('请填写手机号与邮箱');
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT a.id, a.application_no, a.access_token, a.status, a.submitted_at, a.status_changed_at,
              j.title AS job_title, c2.name AS company_name
         FROM candidates c
         JOIN applications a ON a.candidate_id = c.id
         JOIN jobs j ON j.id = a.job_id
         JOIN companies c2 ON c2.id = a.company_id
        WHERE c.phone = ? AND c.email = ?
        ORDER BY a.submitted_at DESC`,
      [body.phone, body.email],
    );
    if (!rows.length) throw new NotFoundException('未找到匹配的投递记录，请检查手机号与邮箱');
    return {
      items: rows.map((row) => ({
        id: row.id,
        applicationNo: row.application_no,
        accessToken: row.access_token,
        status: row.status,
        statusLabel: APPLICATION_STATUS_LABELS[row.status as ApplicationStatus] || row.status,
        submittedAt: row.submitted_at,
        statusChangedAt: row.status_changed_at,
        jobTitle: row.job_title,
        companyName: row.company_name,
        portalUrl: this.portalUrl(String(row.access_token)),
      })),
    };
  }

  async portalDetail(token: string) {
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT a.*, c.name AS candidate_name, c.gender, c.age, c.ethnicity, c.political_status,
              c.province, c.city, c.district, c.address_detail, c.education_level, c.education_type,
              c.school, c.major, c.expected_salary_min, c.expected_salary_max, c.salary_unit,
              c.email, c.phone, c.work_experiences, c.skill_ids, c.self_description, c.is_anonymized,
              j.title AS job_title, j.location AS job_location, j.salary_min AS job_salary_min,
              j.salary_max AS job_salary_max, co.name AS company_name
         FROM applications a
         JOIN candidates c ON c.id = a.candidate_id
         JOIN jobs j ON j.id = a.job_id
         JOIN companies co ON co.id = a.company_id
        WHERE a.access_token = ? LIMIT 1`,
      [token],
    );
    if (!row) throw new NotFoundException('投递记录不存在');

    const applicationId = String(row.id);
    const [logs, interviews, offers, notifications, privacy, resume] = await Promise.all([
      this.db.query(`SELECT * FROM application_status_logs WHERE application_id = ? ORDER BY created_at ASC`, [applicationId]),
      this.db.query(`SELECT * FROM interviews WHERE application_id = ? ORDER BY scheduled_at DESC`, [applicationId]),
      this.db.query(`SELECT * FROM offers WHERE application_id = ? ORDER BY created_at DESC LIMIT 1`, [applicationId]),
      this.db.query(
        `SELECT id, template_code, channel, subject, body, status, sent_at, created_at
           FROM notifications WHERE application_id = ? ORDER BY created_at DESC`,
        [applicationId],
      ),
      this.db.query(`SELECT * FROM privacy_requests WHERE application_id = ? ORDER BY created_at DESC`, [applicationId]),
      this.db.queryOne<Record<string, unknown>>(
        `SELECT file_name, file_size, mime_type, scan_status, uploaded_at FROM resumes
          WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`,
        [applicationId],
      ),
    ]);

    const offerRow = offers[0] as Record<string, unknown> | undefined;
    const visibleOffer =
      offerRow && ['sent', 'candidate_confirmed', 'candidate_declined', 'expired', 'archived'].includes(String(offerRow.offer_status))
        ? {
            id: offerRow.id,
            offerNo: offerRow.offer_no,
            salary: offerRow.salary,
            salaryPeriod: offerRow.salary_period,
            startDate: offerRow.start_date,
            expiresAt: offerRow.expires_at,
            offerStatus: offerRow.offer_status,
            offerStatusLabel: OFFER_FLOW_STATUS_LABELS[offerRow.offer_status as OfferFlowStatus] || offerRow.offer_status,
            respondedAt: offerRow.responded_at,
            confirmToken: offerRow.confirm_token,
            respondUrl: this.respondUrl(String(offerRow.confirm_token)),
          }
        : null;

    return {
      application: {
        id: row.id,
        applicationNo: row.application_no,
        status: row.status,
        statusLabel: APPLICATION_STATUS_LABELS[row.status as ApplicationStatus] || row.status,
        submittedAt: row.submitted_at,
        statusChangedAt: row.status_changed_at,
        sourceChannel: row.source_channel,
        campaign: row.campaign,
      },
      candidate: {
        name: maskName(String(row.candidate_name)),
        gender: row.gender,
        age: row.age,
        ethnicity: row.ethnicity,
        politicalStatus: row.political_status,
        address: maskAddress(row.province as string, row.city as string, row.address_detail as string),
        educationLevel: row.education_level,
        educationType: row.education_type,
        school: row.school,
        major: row.major,
        expectedSalary:
          row.expected_salary_min || row.expected_salary_max
            ? `${row.expected_salary_min ?? ''}-${row.expected_salary_max ?? ''} ${row.salary_unit || ''}`
            : null,
        email: maskEmail(row.email as string),
        phone: maskPhone(row.phone as string),
        workExperiences: typeof row.work_experiences === 'string' ? JSON.parse(row.work_experiences) : row.work_experiences,
        selfDescription: row.self_description,
      },
      job: {
        title: row.job_title,
        location: row.job_location,
        salaryMin: row.job_salary_min,
        salaryMax: row.job_salary_max,
      },
      company: { name: row.company_name },
      timeline: logs,
      interviews: interviews.map((i) => ({
        ...i,
        modeLabel: INTERVIEW_MODE_LABELS[i.mode as InterviewMode] || i.mode,
        resultLabel: INTERVIEW_RESULT_LABELS[i.result as InterviewResult] || i.result,
        statusLabel: INTERVIEW_STATUS_LABELS[i.status as InterviewStatus] || i.status,
      })),
      offer: visibleOffer,
      notifications: notifications.map((n) => ({
        ...n,
        statusLabel: NOTIFICATION_STATUS_LABELS[n.status as NotificationStatus] || n.status,
      })),
      privacyRequests: privacy.map((p) => ({
        ...p,
        typeLabel: PRIVACY_REQUEST_TYPE_LABELS[p.type as PrivacyRequestType] || p.type,
        statusLabel: PRIVACY_REQUEST_STATUS_LABELS[p.status as PrivacyRequestStatus] || p.status,
      })),
      resume: resume
        ? {
            fileName: resume.file_name,
            fileSize: resume.file_size,
            mimeType: resume.mime_type,
            scanStatus: resume.scan_status,
            uploadedAt: resume.uploaded_at,
          }
        : null,
      canCreatePrivacyRequest: !privacy.some((p) => p.status === 'pending'),
    };
  }

  async getOfferByToken(confirmToken: string) {
    const offer = await this.db.queryOne<Record<string, unknown>>(
      `SELECT o.*, c.name AS candidate_name, j.title AS job_title, co.name AS company_name
         FROM offers o
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
        WHERE o.confirm_token = ? LIMIT 1`,
      [confirmToken],
    );
    if (!offer) throw new NotFoundException('Offer 不存在');
    if (offer.offer_status === 'sent' && new Date(String(offer.expires_at)).getTime() < Date.now()) {
      await this.db.execute(
        `UPDATE offers SET offer_status = 'expired', updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [offer.id],
      );
      offer.offer_status = 'expired';
    }
    return {
      offerNo: offer.offer_no,
      candidateName: maskName(String(offer.candidate_name)),
      jobTitle: offer.job_title,
      companyName: offer.company_name,
      salary: offer.salary,
      salaryPeriod: offer.salary_period,
      currency: offer.currency,
      startDate: offer.start_date,
      expiresAt: offer.expires_at,
      offerStatus: offer.offer_status,
      offerStatusLabel: OFFER_FLOW_STATUS_LABELS[offer.offer_status as OfferFlowStatus] || offer.offer_status,
      conditions: offer.conditions,
      respondedAt: offer.responded_at,
    };
  }

  async respondOffer(confirmToken: string, body: { action?: string }) {
    const offer = await this.db.queryOne<Record<string, unknown>>(
      `SELECT o.*, a.access_token, a.candidate_id AS app_candidate_id, c.name AS candidate_name,
              c.email AS candidate_email, j.title AS job_title, co.name AS company_name
         FROM offers o
         JOIN applications a ON a.id = o.application_id
         JOIN candidates c ON c.id = o.candidate_id
         JOIN jobs j ON j.id = o.job_id
         JOIN companies co ON co.id = o.company_id
        WHERE o.confirm_token = ? LIMIT 1`,
      [confirmToken],
    );
    if (!offer) throw new NotFoundException('Offer 不存在');

    if (offer.offer_status === 'sent' && new Date(String(offer.expires_at)).getTime() < Date.now()) {
      await this.db.execute(
        `UPDATE offers SET offer_status = 'expired', updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [offer.id],
      );
      throw new GoneException({ code: 'OFFER_EXPIRED', message: 'Offer 已过期' });
    }
    if (offer.offer_status !== 'sent') {
      throw new BadRequestException({
        code: 'OFFER_NOT_PENDING',
        message: `Offer 当前状态为「${OFFER_FLOW_STATUS_LABELS[offer.offer_status as OfferFlowStatus] || offer.offer_status}」，不可操作`,
      });
    }
    if (!['accept', 'decline'].includes(String(body.action))) {
      throw new BadRequestException('请选择接受或放弃');
    }

    const accepted = body.action === 'accept';
    await this.db.transaction(async (conn) => {
      await conn.execute(
        `UPDATE offers SET offer_status = ?, responded_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [accepted ? 'candidate_confirmed' : 'candidate_declined', offer.id],
      );
      await conn.execute(
        `UPDATE applications SET status = ?, status_changed_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [accepted ? 'offer_confirmed' : 'candidate_withdrawn', offer.application_id],
      );
      await conn.execute(
        `INSERT INTO application_status_logs
          (id, application_id, from_status, to_status, operator_id, operator_name, note, created_at)
         VALUES (?, ?, 'offer_sent', ?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
        [
          randomUUID(),
          offer.application_id,
          accepted ? 'offer_confirmed' : 'candidate_withdrawn',
          offer.candidate_id,
          String(offer.candidate_name),
          accepted ? '候选人接受 Offer' : '候选人放弃 Offer',
        ],
      );
      await conn.execute(
        `INSERT INTO offer_logs (id, offer_id, action, operator_id, operator_name, operator_role, comment, created_at)
         VALUES (?, ?, ?, ?, ?, '候选人', ?, CURRENT_TIMESTAMP(3))`,
        [
          randomUUID(),
          offer.id,
          accepted ? 'accept' : 'decline',
          offer.candidate_id,
          String(offer.candidate_name),
          accepted ? '候选人接受' : '候选人放弃',
        ],
      );
    });

    await this.audit.record({
      action: accepted ? 'accept' : 'decline',
      module: 'offers',
      objectType: 'offer',
      objectId: String(offer.id),
      operatorId: String(offer.candidate_id),
      operatorName: String(offer.candidate_name),
      after: { offerStatus: accepted ? 'candidate_confirmed' : 'candidate_declined' },
      remark: '候选人通过专属链接响应 Offer',
    });

    if (!accepted) {
      await this.notifications.send(
        'candidate_declined',
        this.vars({
          candidateName: String(offer.candidate_name),
          jobTitle: String(offer.job_title),
          companyName: String(offer.company_name),
          statusText: OFFER_FLOW_STATUS_LABELS.candidate_declined,
          reason: '候选人主动放弃',
        }),
        {
          applicationId: String(offer.application_id),
          offerId: String(offer.id),
          candidateId: String(offer.candidate_id),
          recipientName: String(offer.candidate_name),
          recipientEmail: null,
        },
      );
    }

    return {
      ok: true,
      offerStatus: accepted ? 'candidate_confirmed' : 'candidate_declined',
      statusLabel: accepted ? '已接受 Offer' : '已放弃 Offer',
    };
  }

  async createPrivacyRequest(body: { accessToken?: string; type?: string; reason?: string }) {
    if (!body.accessToken) throw new BadRequestException('缺少投递凭证');
    if (!body.type || !(PRIVACY_REQUEST_TYPES as readonly string[]).includes(body.type)) {
      throw new BadRequestException('请选择申请类型');
    }
    if (!body.reason?.trim()) throw new BadRequestException('请填写申请理由');
    const app = await this.db.queryOne<{ id: string; candidate_id: string }>(
      `SELECT id, candidate_id FROM applications WHERE access_token = ? LIMIT 1`,
      [body.accessToken],
    );
    if (!app) throw new NotFoundException('投递记录不存在');
    const pending = await this.db.queryOne<{ id: string }>(
      `SELECT id FROM privacy_requests WHERE application_id = ? AND status = 'pending' LIMIT 1`,
      [app.id],
    );
    if (pending) throw new BadRequestException('已有待处理的隐私申请，请耐心等待');
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO privacy_requests (id, application_id, candidate_id, type, reason, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))`,
      [id, app.id, app.candidate_id, body.type, body.reason.trim()],
    );
    await this.audit.record({
      action: 'create',
      module: 'privacy',
      objectType: 'privacy_request',
      objectId: id,
      operatorId: app.candidate_id,
      operatorName: '候选人',
      after: { type: body.type, reason: body.reason },
      remark: '候选人提交隐私申请',
    });
    return { id, status: 'pending' };
  }

  async listPrivacyRequests(token: string) {
    const app = await this.db.queryOne<{ id: string }>(
      `SELECT id FROM applications WHERE access_token = ? LIMIT 1`,
      [token],
    );
    if (!app) throw new NotFoundException('投递记录不存在');
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM privacy_requests WHERE application_id = ? ORDER BY created_at DESC`,
      [app.id],
    );
    return {
      items: rows.map((row) => ({
        ...row,
        typeLabel: PRIVACY_REQUEST_TYPE_LABELS[row.type as PrivacyRequestType] || row.type,
        statusLabel: PRIVACY_REQUEST_STATUS_LABELS[row.status as PrivacyRequestStatus] || row.status,
      })),
    };
  }
}

@Controller('api/public')
export class PublicController {
  constructor(private readonly service: PublicService) {}

  @Get('jobs')
  jobs(@Query() query: Record<string, unknown>) {
    return this.service.jobs(query);
  }

  @Get('companies')
  companies() {
    return this.service.companies();
  }

  @Get('skills')
  skills() {
    return this.service.skills();
  }

  @Get('apply-links/:token')
  link(@Param('token') token: string) {
    return this.service.resolveLink(token);
  }

  @Post('applications')
  apply(@Body() body: ApplyBody) {
    return this.service.createApplication(body);
  }

  @Post('applications/:id/resume')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } }))
  uploadResume(
    @Param('id') id: string,
    @Headers('x-access-token') token: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.service.uploadResume(id, token, file);
  }

  @Post('portal/lookup')
  lookup(@Body() body: { phone?: string; email?: string }, @Req() req: Request) {
    return this.service.lookup(body, req.ip || 'unknown');
  }

  @Get('portal/:token')
  portal(@Param('token') token: string) {
    return this.service.portalDetail(token);
  }

  @Get('offers/:confirmToken')
  offer(@Param('confirmToken') confirmToken: string) {
    return this.service.getOfferByToken(confirmToken);
  }

  @Post('offers/:confirmToken/respond')
  respond(@Param('confirmToken') confirmToken: string, @Body() body: { action?: string }) {
    return this.service.respondOffer(confirmToken, body);
  }

  @Post('privacy-requests')
  privacy(@Body() body: { accessToken?: string; type?: string; reason?: string }) {
    return this.service.createPrivacyRequest(body);
  }

  @Get('privacy-requests/:token')
  privacyList(@Param('token') token: string) {
    return this.service.listPrivacyRequests(token);
  }
}

@Module({
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
