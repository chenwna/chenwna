import {
  BadRequestException, Body, Controller, Get, GoneException, HttpException, NotFoundException, Param, Post,
  Query, Req, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { StorageService } from '../../common/services/storage.service';
import { NotificationService } from '../../common/services/notification.service';
import { MatchScoreService } from '../../common/services/match-score.service';
import { OffersService } from '../offers/offers.service';
import { buildApplicationNo, randomToken } from '../../common/utils/token';
import { paginated, parsePage } from '../../common/utils/common';
import { EDUCATION_LEVELS, GENDERS, POLITICAL_STATUSES, PRIVACY_REQUEST_TYPES } from '@shared/api.interface';
import { jsonArray, maskCandidate, parseJson } from '../shared/ats.util';
import { maskEmail, maskName, maskPhone } from '../../common/utils/mask';

const ALLOWED_EXT = ['.pdf', '.doc', '.docx'];
const ALLOWED_MIME = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const appBaseUrl = () => (process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
const portalUrl = (token: string) => `${appBaseUrl()}/portal/${token}`;

const lookupBuckets = new Map<string, { count: number; resetAt: number }>();
const rateLimit = (key: string, limit = 10, windowMs = 60_000) => {
  const now = Date.now();
  const bucket = lookupBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    lookupBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  if (bucket.count > limit) return false;
  return true;
};

@Controller('api/public')
export class PublicController {
  constructor(
    private readonly db: MysqlService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationService,
    private readonly match: MatchScoreService,
    private readonly offers: OffersService,
    private readonly audit: AuditService,
  ) {}

  @Get('jobs')
  async jobs(@Query() query: Record<string, any>) {
    const clauses: string[] = [`j.status = 'open'`, `co.status = 'active'`];
    const params: any[] = [];
    if (query.keyword) {
      clauses.push('(j.title LIKE ? OR co.name LIKE ? OR j.location LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    if (query.companyId) { clauses.push('j.company_id = ?'); params.push(query.companyId); }
    return this.db.query<any>(
      `SELECT j.id, j.title, j.company_id, j.category_id, j.location, j.description, j.requirements,
              j.salary_min, j.salary_max, j.headcount, j.status, j.created_at,
              co.name AS company_name, cat.name AS category_name,
              (SELECT GROUP_CONCAT(s.name ORDER BY s.name SEPARATOR ',') FROM job_skills js JOIN skills s ON s.id = js.skill_id WHERE js.job_id = j.id) AS skill_names,
              (SELECT l.token FROM apply_links l WHERE l.job_id = j.id AND l.status = 'active' AND l.expires_at > NOW() ORDER BY l.created_at DESC LIMIT 1) AS apply_token
         FROM jobs j JOIN companies co ON co.id = j.company_id LEFT JOIN job_categories cat ON cat.id = j.category_id
        WHERE ${clauses.join(' AND ')} ORDER BY j.created_at DESC`,
      params,
    );
  }

  @Get('companies')
  async companies() {
    return this.db.query<any>(
      `SELECT c.id, c.name, c.address,
              (SELECT COUNT(*) FROM jobs j WHERE j.company_id = c.id AND j.status = 'open') AS open_job_count
         FROM companies c WHERE c.status = 'active' ORDER BY c.created_at ASC`,
    );
  }

  @Get('skills')
  async skills() {
    return this.db.query<any>(
      `SELECT id, name, category FROM skills WHERE status = 'active' ORDER BY name ASC`,
    );
  }

  @Get('apply-links/:token')
  async applyLink(@Param('token') token: string) {
    const link = await this.db.queryOne<any>(
      `SELECT l.*, j.title AS job_title, j.description, j.requirements, j.location, j.salary_min, j.salary_max,
              j.status AS job_status, j.headcount, co.name AS company_name, co.address AS company_address
         FROM apply_links l JOIN jobs j ON j.id = l.job_id JOIN companies co ON co.id = l.company_id
        WHERE l.token = ? LIMIT 1`, [token],
    );
    if (!link) throw new NotFoundException({ code: 'LINK_NOT_FOUND', message: '投递链接不存在' });
    if (link.status !== 'active' || new Date(link.expires_at).getTime() < Date.now()) {
      throw new GoneException({ code: 'LINK_EXPIRED', message: '投递链接已失效' });
    }
    if (link.job_status !== 'open') throw new GoneException({ code: 'JOB_CLOSED', message: '该职位已停止招聘' });
    const skills = await this.db.query<any>(
      `SELECT s.id, s.name FROM job_skills js JOIN skills s ON s.id = js.skill_id WHERE js.job_id = ?`, [link.job_id],
    );
    return {
      token: link.token,
      expires_at: link.expires_at,
      status: link.status,
      channel: link.channel,
      campaign: link.campaign,
      submit_count: link.submit_count,
      job: {
        id: link.job_id, title: link.job_title, description: link.description, requirements: link.requirements,
        location: link.location, salary_min: link.salary_min, salary_max: link.salary_max,
        headcount: link.headcount, company_id: link.company_id, company_name: link.company_name,
        company_address: link.company_address, skills,
      },
    };
  }

  @Post('applications')
  async apply(@Body() body: any, @Req() req: Request) {
    const token = body.link_token || body.linkToken || body.token || body.apply_token;
    let job: any = null;
    let link: any = null;
    if (token) {
      link = await this.db.queryOne<any>(`SELECT * FROM apply_links WHERE token = ? LIMIT 1`, [token]);
      if (!link) throw new NotFoundException({ code: 'LINK_NOT_FOUND', message: '投递链接不存在' });
      if (link.status !== 'active' || new Date(link.expires_at).getTime() < Date.now()) {
        throw new GoneException({ code: 'LINK_EXPIRED', message: '投递链接已失效' });
      }
      job = await this.db.queryOne<any>(`SELECT * FROM jobs WHERE id = ? AND status = 'open'`, [link.job_id]);
      if (!job) throw new BadRequestException({ code: 'JOB_CLOSED', message: '该职位已停止招聘' });
    } else {
      if (!body.job_id) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '缺少职位或投递链接' });
      job = await this.db.queryOne<any>(`SELECT * FROM jobs WHERE id = ? AND status = 'open'`, [body.job_id]);
      if (!job) throw new BadRequestException({ code: 'JOB_CLOSED', message: '职位不存在或已停止招聘' });
    }

    this.validateApplication(body);

    const duplicate = await this.db.queryOne<any>(
      `SELECT a.id, a.access_token, a.application_no FROM applications a JOIN candidates c ON c.id = a.candidate_id
        WHERE (c.phone = ? OR (c.email IS NOT NULL AND c.email = ?)) AND a.job_id = ?
          AND a.status NOT IN ('candidate_withdrawn','closed','not_hired')
        ORDER BY a.created_at DESC LIMIT 1`,
      [body.phone, body.email, job.id],
    );
    if (duplicate) {
      throw new BadRequestException({
        code: 'DUPLICATE_APPLICATION',
        message: '您已投递过该职位，请通过候选人门户查看进度',
        existingAccessToken: duplicate.access_token,
        parentApplicationId: duplicate.id,
        existingApplicationNo: duplicate.application_no,
      });
    }

    const candidateId = randomUUID();
    const applicationId = randomUUID();
    const accessToken = randomToken(12);
    const applicationNo = await this.uniqueApplicationNo();
    const workExperiences = Array.isArray(body.work_experiences) ? body.work_experiences : [];
    const skillIds = Array.isArray(body.skill_ids) ? body.skill_ids : (Array.isArray(body.skillIds) ? body.skillIds : []);
    const snapshot = { ...body, work_experiences: workExperiences, skill_ids: skillIds, submitted_from: link ? 'link' : 'job' };

    await this.db.transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO candidates (id, name, gender, age, ethnicity, political_status, province, city, district,
           address_detail, education_level, education_type, school, major, expected_salary_min, expected_salary_max,
           salary_unit, email, phone, work_experiences, skill_ids, self_description, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [candidateId, body.name, body.gender, Number(body.age), body.ethnicity || null, body.political_status || null,
          body.province || null, body.city || null, body.district || null, body.address_detail || null,
          body.education_level, body.education_type || null, body.school, body.major,
          body.expected_salary_min ?? null, body.expected_salary_max ?? null, body.salary_unit || '元/月',
          body.email, body.phone, JSON.stringify(workExperiences), JSON.stringify(skillIds),
          body.self_description, 'candidate'],
      );
      await conn.execute(
        `INSERT INTO applications (id, application_no, candidate_id, job_id, company_id, link_id, source_channel,
           campaign, status, submitted_at, status_changed_at, form_snapshot, access_token, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), ?, ?, 'candidate')`,
        [applicationId, applicationNo, candidateId, job.id, job.company_id, link ? link.id : null,
          link ? link.channel : 'direct', link ? link.campaign : null, JSON.stringify(snapshot), accessToken],
      );
      await conn.execute(
        `INSERT INTO application_status_logs (id, application_id, from_status, to_status, operator_id, operator_name, note)
         VALUES (?, ?, NULL, 'submitted', 'candidate', ?, '候选人提交投递')`,
        [randomUUID(), applicationId, body.name],
      );
      if (link) await conn.execute(`UPDATE apply_links SET submit_count = submit_count + 1 WHERE id = ?`, [link.id]);
    });

    await this.match.computeForApplication(applicationId);
    const company = await this.db.queryOne<any>(`SELECT name FROM companies WHERE id = ?`, [job.company_id]);
    await this.notifications.send('apply_success', {
      candidateName: body.name, jobTitle: job.title, companyName: company?.name || '',
      applicationNo, portalUrl: portalUrl(accessToken), sentAt: new Date().toISOString(),
    }, {
      applicationId, candidateId, recipientName: body.name, recipientEmail: body.email, senderId: null,
    });
    await this.audit.record({
      action: 'submit', module: 'applications', objectType: 'application', objectId: applicationId,
      after: { application_no: applicationNo, job_id: job.id }, operatorName: body.name, operatorId: 'candidate',
    }, req);

    return {
      applicationId,
      applicationNo,
      accessToken,
      portalUrl: portalUrl(accessToken),
    };
  }

  private validateApplication(body: any) {
    const required: [string, string][] = [
      ['name', '姓名'], ['gender', '性别'], ['age', '年龄'], ['ethnicity', '民族'], ['political_status', '政治面貌'],
      ['province', '省份'], ['city', '城市'], ['education_level', '学历'], ['school', '毕业院校'],
      ['major', '专业'], ['email', '邮箱'], ['phone', '手机号'], ['self_description', '自述'],
    ];
    for (const [key, label] of required) {
      if (body[key] === undefined || body[key] === null || String(body[key]).trim() === '') {
        throw new BadRequestException({ code: 'VALIDATION_ERROR', message: `${label}不能为空` });
      }
    }
    if (!(GENDERS as readonly string[]).includes(body.gender)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '性别取值不合法' });
    }
    const age = Number(body.age);
    if (!Number.isInteger(age) || age < 16 || age > 70) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '年龄需在 16-70 岁之间' });
    }
    if (!(EDUCATION_LEVELS as readonly string[]).includes(body.education_level)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '学历取值不合法' });
    }
    if (body.political_status && !(POLITICAL_STATUSES as readonly string[]).includes(body.political_status)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '政治面貌取值不合法' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email))) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '邮箱格式不正确' });
    }
    if (!/^1[3-9]\d{9}$/.test(String(body.phone))) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '手机号格式不正确' });
    }
    if (String(body.self_description).length > 1000) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '自述不能超过 1000 字' });
    }
    if (body.work_experiences !== undefined && !Array.isArray(body.work_experiences)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '工作经历格式不正确' });
    }
    if (body.expected_salary_min != null && body.expected_salary_max != null
      && Number(body.expected_salary_min) > Number(body.expected_salary_max)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '期望薪资下限不能高于上限' });
    }
  }

  private async uniqueApplicationNo() {
    for (let i = 0; i < 5; i += 1) {
      const no = buildApplicationNo();
      const exists = await this.db.queryOne(`SELECT id FROM applications WHERE application_no = ? LIMIT 1`, [no]);
      if (!exists) return no;
    }
    return `ATS${Date.now()}`;
  }

  @Post('applications/:id/resume')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  async uploadResume(@Param('id') id: string, @UploadedFile() file: any, @Req() req: Request) {
    const token = String(req.header('x-access-token') || '');
    const app = await this.db.queryOne<any>(`SELECT * FROM applications WHERE id = ? LIMIT 1`, [id]);
    if (!app) throw new NotFoundException({ code: 'NOT_FOUND', message: '投递不存在' });
    if (!token || token !== app.access_token) {
      throw new BadRequestException({ code: 'INVALID_TOKEN', message: '访问令牌不正确' });
    }
    if (!file) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '请上传简历文件' });
    const ext = extname(String(file.originalname || '')).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      throw new BadRequestException({ code: 'INVALID_FILE_TYPE', message: '仅支持 PDF / DOC / DOCX 格式' });
    }
    if (!ALLOWED_MIME.includes(file.mimetype)) {
      throw new BadRequestException({ code: 'INVALID_FILE_TYPE', message: '文件 MIME 类型不合法' });
    }
    if (Number(file.size) > 20 * 1024 * 1024) {
      throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: '文件不能超过 20MB' });
    }
    const existing = await this.db.queryOne(`SELECT id FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
    if (existing) throw new BadRequestException({ code: 'RESUME_EXISTS', message: '该投递已上传简历，不能重复上传' });
    const stored = await this.storage.save(file.buffer, file.originalname, file.mimetype);
    const resumeId = randomUUID();
    await this.db.execute(
      `INSERT INTO resumes (id, application_id, candidate_id, file_name, file_size, mime_type, bucket_id, file_path,
         checksum, scan_status, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', 'candidate')`,
      [resumeId, id, app.candidate_id, file.originalname, file.size, file.mimetype, stored.bucketId, stored.filePath, stored.checksum],
    );
    await this.audit.record({ action: 'upload_resume', module: 'applications', objectType: 'resume', objectId: resumeId, remark: file.originalname }, req);
    return { id: resumeId, file_name: file.originalname, file_size: file.size, mime_type: file.mimetype, uploaded_at: new Date().toISOString() };
  }

  @Post('portal/lookup')
  async lookup(@Body() body: any, @Req() req: Request) {
    const ip = req.ip || 'unknown';
    if (!rateLimit(`lookup:${ip}`)) {
      throw new HttpException({ code: 'TOO_MANY_REQUESTS', message: '查询过于频繁，请稍后再试' }, 429);
    }
    if (!body.phone || !body.email) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '请填写手机号与邮箱' });
    }
    const candidate = await this.db.queryOne<any>(
      `SELECT * FROM candidates WHERE phone = ? AND email = ? LIMIT 1`, [body.phone, body.email],
    );
    if (!candidate) throw new NotFoundException({ code: 'NOT_FOUND', message: '未找到匹配的投递记录' });
    const rows = await this.db.query<any>(
      `SELECT a.id, a.application_no, a.access_token, a.status, a.submitted_at,
              j.title AS job_title, co.name AS company_name
         FROM applications a LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN companies co ON co.id = a.company_id
        WHERE a.candidate_id = ? ORDER BY a.submitted_at DESC`, [candidate.id],
    );
    return {
      candidate_name: maskName(candidate.name),
      phone: maskPhone(candidate.phone),
      email: maskEmail(candidate.email),
      items: rows.map((r) => ({
        application_id: r.id, application_no: r.application_no, status: r.status,
        job_title: r.job_title, company_name: r.company_name, submitted_at: r.submitted_at,
        access_token: r.access_token, portal_url: portalUrl(r.access_token),
      })),
    };
  }

  @Get('portal/:token')
  async portal(@Param('token') token: string) {
    await this.offers.expireAll();
    const app = await this.db.queryOne<any>(
      `SELECT a.*, c.name AS candidate_name, c.gender, c.age, c.ethnicity, c.political_status,
              c.province, c.city, c.education_level, c.school, c.major, c.phone, c.email,
              c.expected_salary_min, c.expected_salary_max, j.title AS job_title, j.location,
              co.name AS company_name
         FROM applications a LEFT JOIN candidates c ON c.id = a.candidate_id
         LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN companies co ON co.id = a.company_id
        WHERE a.access_token = ? LIMIT 1`, [token],
    );
    if (!app) throw new NotFoundException({ code: 'NOT_FOUND', message: '链接不存在或已失效' });
    const statusLogs = await this.db.query<any>(
      `SELECT from_status, to_status, note, created_at FROM application_status_logs WHERE application_id = ? ORDER BY created_at ASC`, [app.id],
    );
    const interviews = await this.db.query<any>(
      `SELECT round, round_type, mode, scheduled_at, duration_min, location, meeting_platform, meeting_link,
              status, result, created_at FROM interviews WHERE application_id = ? ORDER BY scheduled_at ASC`, [app.id],
    );
    const offers = await this.db.query<any>(
      `SELECT id, offer_no, salary, salary_period, currency, start_date, expires_at, offer_status, approval_status,
              conditions, remark, sent_at, responded_at, confirm_token FROM offers WHERE application_id = ? ORDER BY created_at DESC`, [app.id],
    );
    const notifications = await this.db.query<any>(
      `SELECT template_code, channel, subject, status, sent_at, created_at FROM notifications
        WHERE application_id = ? ORDER BY created_at DESC LIMIT 50`, [app.id],
    );
    const privacyRequests = await this.db.query<any>(
      `SELECT id, type, status, reason, result_note, created_at FROM privacy_requests WHERE application_id = ? ORDER BY created_at DESC`, [app.id],
    );
    const resume = await this.db.queryOne<any>(
      `SELECT file_name, file_size, mime_type, scan_status, uploaded_at FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`, [app.id],
    );
    return {
      application: {
        id: app.id, application_no: app.application_no, status: app.status,
        submitted_at: app.submitted_at, status_changed_at: app.status_changed_at, match_score: app.match_score,
      },
      candidate: {
        name: maskName(app.candidate_name), gender: app.gender, age: app.age, ethnicity: app.ethnicity,
        political_status: app.political_status, province: app.province, city: app.city,
        education_level: app.education_level, school: app.school, major: app.major,
        phone: maskPhone(app.phone), email: maskEmail(app.email),
        expected_salary_min: app.expected_salary_min, expected_salary_max: app.expected_salary_max,
      },
      job: { id: app.job_id, title: app.job_title, location: app.location, company_name: app.company_name },
      status_logs: statusLogs,
      interviews,
      offers,
      notifications,
      privacy_requests: privacyRequests,
      resume,
      portal_url: portalUrl(app.access_token),
    };
  }

  @Get('offers/:confirmToken')
  async offerByToken(@Param('confirmToken') confirmToken: string) {
    return this.offers.getByConfirmToken(confirmToken);
  }

  @Post('offers/:confirmToken/respond')
  async respondOffer(@Param('confirmToken') confirmToken: string, @Body() body: any, @Req() req: Request) {
    return this.offers.respondByToken(confirmToken, body.action, req);
  }

  @Post('privacy-requests')
  async createPrivacy(@Body() body: any, @Req() req: Request) {
    if (!body.accessToken) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '缺少访问令牌' });
    if (!(PRIVACY_REQUEST_TYPES as readonly string[]).includes(body.type)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '申请类型仅支持 delete/anonymize' });
    }
    const app = await this.db.queryOne<any>(
      `SELECT * FROM applications WHERE access_token = ? LIMIT 1`, [body.accessToken],
    );
    if (!app) throw new NotFoundException({ code: 'NOT_FOUND', message: '投递不存在或令牌失效' });
    const existing = await this.db.queryOne<any>(
      `SELECT * FROM privacy_requests WHERE application_id = ? AND status = 'pending' LIMIT 1`, [app.id],
    );
    if (existing) {
      return { id: existing.id, token: existing.id, status: existing.status, duplicated: true };
    }
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO privacy_requests (id, application_id, candidate_id, type, reason, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`,
      [id, app.id, app.candidate_id, body.type, String(body.reason || '').slice(0, 500)],
    );
    await this.audit.record({ action: 'create', module: 'privacy', objectType: 'privacy_request', objectId: id, remark: body.type, operatorId: 'candidate', operatorName: '候选人' }, req);
    return { id, token: id, status: 'pending' };
  }

  @Get('privacy-requests/:token')
  async privacyRequest(@Param('token') token: string) {
    const row = await this.db.queryOne<any>(
      `SELECT p.*, a.application_no FROM privacy_requests p LEFT JOIN applications a ON a.id = p.application_id
        WHERE p.id = ? LIMIT 1`, [token],
    );
    if (!row) throw new NotFoundException({ code: 'NOT_FOUND', message: '隐私申请不存在' });
    return {
      id: row.id, type: row.type, status: row.status, reason: row.reason,
      result_note: row.result_note, application_no: row.application_no,
      created_at: row.created_at, reviewed_at: row.reviewed_at,
    };
  }
}
