import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import {
  APPLICATION_STATUS_LABELS,
  ALLOWED_TRANSITIONS,
  ApplicationStatus,
  canTransition,
} from '@shared/api.interface';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { MatchScoreService } from '../../common/services/match-score.service';
import { NotificationService } from '../../common/services/notification.service';
import { StorageService } from '../../common/services/storage.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage, toCsv } from '../../common/utils/common';
import { maskEmail, maskName, maskPhone } from '../../common/utils/mask';
import { sha256 } from '../../common/utils/token';

const SENSITIVE_PERMISSION = 'application.sensitive.view';

const EXPORT_FIELDS = [
  { key: 'application_no', label: '投递编号' },
  { key: 'candidate_name', label: '姓名' },
  { key: 'gender', label: '性别' },
  { key: 'age', label: '年龄' },
  { key: 'phone', label: '手机号' },
  { key: 'email', label: '邮箱' },
  { key: 'education_level', label: '学历' },
  { key: 'school', label: '学校' },
  { key: 'major', label: '专业' },
  { key: 'city', label: '城市' },
  { key: 'expected_salary_min', label: '期望薪资下限' },
  { key: 'expected_salary_max', label: '期望薪资上限' },
  { key: 'job_title', label: '职位' },
  { key: 'company_name', label: '公司' },
  { key: 'status', label: '状态' },
  { key: 'match_score', label: '匹配分' },
  { key: 'source_channel', label: '来源渠道' },
  { key: 'submitted_at', label: '投递时间' },
];

interface CandidateUpdateBody {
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
  expectedSalaryMin?: number | null;
  expectedSalaryMax?: number | null;
  salaryUnit?: string;
  email?: string;
  phone?: string;
  workExperiences?: unknown[];
  skillIds?: string[];
  selfDescription?: string;
}

const allowedMime = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const allowedExt = ['pdf', 'doc', 'docx'];

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly matchScore: MatchScoreService,
    private readonly storage: StorageService,
  ) {}

  private scopeWhere(req: Request, alias = 'a') {
    if (!req.authz || req.authz.companyScopes === null) return { sql: '1=1', params: [] as unknown[] };
    const scopes = req.authz.companyScopes;
    if (!scopes.length) return { sql: '1=0', params: [] as unknown[] };
    return {
      sql: `${alias}.company_id IN (${scopes.map(() => '?').join(',')})`,
      params: scopes as unknown[],
    };
  }

  private buildFilters(query: Record<string, unknown>, req: Request) {
    const where: string[] = [];
    const params: unknown[] = [];
    const scope = this.scopeWhere(req);
    where.push(scope.sql);
    params.push(...scope.params);

    if (query.status && query.status !== 'all') {
      const statuses = String(query.status).split(',').filter(Boolean);
      if (statuses.length) {
        where.push(`a.status IN (${statuses.map(() => '?').join(',')})`);
        params.push(...statuses);
      }
    }
    if (query.jobId) {
      where.push('a.job_id = ?');
      params.push(query.jobId);
    }
    if (query.companyId) {
      where.push('a.company_id = ?');
      params.push(query.companyId);
    }
    if (query.channel) {
      where.push('a.source_channel = ?');
      params.push(query.channel);
    }
    if (query.educationLevel) {
      where.push('c.education_level = ?');
      params.push(query.educationLevel);
    }
    if (query.keyword) {
      where.push('(c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ? OR a.application_no LIKE ? OR j.title LIKE ?)');
      const kw = `%${query.keyword}%`;
      params.push(kw, kw, kw, kw, kw);
    }
    if (query.startDate) {
      where.push('a.submitted_at >= ?');
      params.push(`${query.startDate} 00:00:00.000`);
    }
    if (query.endDate) {
      where.push('a.submitted_at <= ?');
      params.push(`${query.endDate} 23:59:59.999`);
    }
    return { whereSql: where.join(' AND '), params };
  }

  private baseSelect() {
    return `SELECT a.id, a.application_no, a.status, a.submitted_at, a.status_changed_at, a.match_score,
                   a.source_channel, a.campaign, a.is_supplement, a.job_id, a.company_id,
                   c.id AS candidate_id, c.name AS candidate_name, c.phone, c.email,
                   c.education_level, c.city, c.gender, c.age,
                   j.title AS job_title, co.name AS company_name,
                   (SELECT COUNT(*) FROM resumes r WHERE r.application_id = a.id AND r.deleted_at IS NULL) AS has_resume
              FROM applications a
              JOIN candidates c ON c.id = a.candidate_id
              JOIN jobs j ON j.id = a.job_id
              JOIN companies co ON co.id = a.company_id`;
  }

  async list(query: Record<string, unknown>, req: Request) {
    const { page, pageSize, offset } = parsePage(query);
    const { whereSql, params } = this.buildFilters(query, req);
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total
         FROM applications a
         JOIN candidates c ON c.id = a.candidate_id
         JOIN jobs j ON j.id = a.job_id
         JOIN companies co ON co.id = a.company_id
        WHERE ${whereSql}`,
      params,
    );
    const rows = await this.db.query<Record<string, unknown>>(
      `${this.baseSelect()} WHERE ${whereSql}
        ORDER BY a.submitted_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const reveal = query.reveal === 'true' && Boolean(req.authz?.permissions.includes(SENSITIVE_PERMISSION));
    if (reveal) {
      await this.audit.record(
        { action: 'reveal_sensitive', module: 'applications', objectType: 'application_list', remark: '列表查看敏感字段明文' },
        req,
      );
    }
    const items = rows.map((row) => ({
      ...row,
      candidate_name: reveal ? row.candidate_name : maskName(row.candidate_name as string),
      phone: reveal ? row.phone : maskPhone(row.phone as string),
      email: reveal ? row.email : maskEmail(row.email as string),
      status_label: APPLICATION_STATUS_LABELS[row.status as ApplicationStatus] || row.status,
      masked: !reveal,
      has_resume: Number(row.has_resume) > 0,
    }));
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async detail(id: string, query: Record<string, unknown>, req: Request) {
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
        WHERE a.id = ? LIMIT 1`,
      [id],
    );
    if (!row) throw new NotFoundException('投递不存在');
    if (req.authz?.companyScopes && !req.authz.companyScopes.includes(String(row.company_id))) {
      throw new NotFoundException('投递不存在');
    }

    const [logs, interviews, offers, notifications, privacy, resume] = await Promise.all([
      this.db.query(`SELECT * FROM application_status_logs WHERE application_id = ? ORDER BY created_at ASC`, [id]),
      this.db.query(`SELECT * FROM interviews WHERE application_id = ? ORDER BY scheduled_at DESC`, [id]),
      this.db.query(`SELECT * FROM offers WHERE application_id = ? ORDER BY created_at DESC`, [id]),
      this.db.query(`SELECT * FROM notifications WHERE application_id = ? ORDER BY created_at DESC`, [id]),
      this.db.query(`SELECT * FROM privacy_requests WHERE application_id = ? ORDER BY created_at DESC`, [id]),
      this.db.queryOne<Record<string, unknown>>(
        `SELECT * FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`,
        [id],
      ),
    ]);

    const reveal = query.reveal === 'true' && Boolean(req.authz?.permissions.includes(SENSITIVE_PERMISSION));
    if (reveal) {
      await this.audit.record(
        {
          action: 'reveal_sensitive',
          module: 'applications',
          objectType: 'application',
          objectId: id,
          remark: '查看候选人敏感字段明文',
        },
        req,
      );
    }

    const match = await this.matchScore.breakdown(id).catch(() => null);
    const allowedNext = req.authz?.permissions.includes('application.screen')
      ? ALLOWED_TRANSITIONS[row.status as ApplicationStatus] || []
      : [];

    return {
      application: {
        ...row,
        status_label: APPLICATION_STATUS_LABELS[row.status as ApplicationStatus] || row.status,
        allowed_next: allowedNext,
      },
      candidate: {
        name: reveal ? row.candidate_name : maskName(row.candidate_name as string),
        phone: reveal ? row.phone : maskPhone(row.phone as string),
        email: reveal ? row.email : maskEmail(row.email as string),
        gender: row.gender,
        age: row.age,
        ethnicity: row.ethnicity,
        political_status: row.political_status,
        province: row.province,
        city: row.city,
        district: row.district,
        address_detail: reveal ? row.address_detail : row.address_detail ? '****' : null,
        education_level: row.education_level,
        education_type: row.education_type,
        school: row.school,
        major: row.major,
        expected_salary_min: row.expected_salary_min,
        expected_salary_max: row.expected_salary_max,
        salary_unit: row.salary_unit,
        work_experiences: typeof row.work_experiences === 'string' ? JSON.parse(row.work_experiences) : row.work_experiences,
        skill_ids: typeof row.skill_ids === 'string' ? JSON.parse(row.skill_ids) : row.skill_ids,
        self_description: row.self_description,
        is_anonymized: row.is_anonymized,
      },
      job: { id: row.job_id, title: row.job_title, location: row.job_location },
      company: { id: row.company_id, name: row.company_name },
      resume,
      statusLogs: logs,
      interviews,
      offers,
      notifications,
      privacyRequests: privacy,
      match,
      masked: !reveal,
    };
  }

  async updateCandidate(id: string, body: CandidateUpdateBody, req: Request) {
    const app = await this.db.queryOne<{ candidate_id: string }>(
      `SELECT candidate_id FROM applications WHERE id = ? LIMIT 1`,
      [id],
    );
    if (!app) throw new NotFoundException('投递不存在');
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM candidates WHERE id = ?`, [
      app.candidate_id,
    ]);
    if (!before) throw new NotFoundException('候选人不存在');
    if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
      throw new BadRequestException('邮箱格式不正确');
    }
    if (body.phone && !/^\+?\d{7,20}$/.test(body.phone)) {
      throw new BadRequestException('手机号格式不正确');
    }
    if (body.expectedSalaryMin != null && body.expectedSalaryMax != null
      && Number(body.expectedSalaryMin) > Number(body.expectedSalaryMax)) {
      throw new BadRequestException('期望薪资下限不能大于上限');
    }
    await this.db.execute(
      `UPDATE candidates SET name = ?, gender = ?, age = ?, ethnicity = ?, political_status = ?,
              province = ?, city = ?, district = ?, address_detail = ?, education_level = ?, education_type = ?,
              school = ?, major = ?, expected_salary_min = ?, expected_salary_max = ?, salary_unit = ?,
              email = ?, phone = ?, work_experiences = ?, skill_ids = ?, self_description = ?,
              updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [
        body.name ?? before.name,
        body.gender ?? before.gender,
        body.age ?? before.age,
        body.ethnicity ?? before.ethnicity,
        body.politicalStatus ?? before.political_status,
        body.province ?? before.province,
        body.city ?? before.city,
        body.district ?? before.district,
        body.addressDetail ?? before.address_detail,
        body.educationLevel ?? before.education_level,
        body.educationType ?? before.education_type,
        body.school ?? before.school,
        body.major ?? before.major,
        body.expectedSalaryMin === undefined ? before.expected_salary_min : body.expectedSalaryMin,
        body.expectedSalaryMax === undefined ? before.expected_salary_max : body.expectedSalaryMax,
        body.salaryUnit ?? before.salary_unit,
        body.email ?? before.email,
        body.phone ?? before.phone,
        body.workExperiences ? JSON.stringify(body.workExperiences) : before.work_experiences,
        body.skillIds ? JSON.stringify(body.skillIds) : before.skill_ids,
        body.selfDescription ?? before.self_description,
        req.authz?.platformUserId || null,
        app.candidate_id,
      ],
    );
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM candidates WHERE id = ?`, [
      app.candidate_id,
    ]);
    await this.audit.record(
      { action: 'update', module: 'applications', objectType: 'candidate', objectId: app.candidate_id, before, after },
      req,
    );
    await this.matchScore.computeForApplication(id);
    return { ok: true };
  }

  async changeStatus(id: string, toStatus: string, note: string | undefined, req: Request) {
    const app = await this.db.queryOne<Record<string, unknown>>(
      `SELECT a.*, c.name AS candidate_name, c.email AS candidate_email, c.id AS candidate_id,
              j.title AS job_title, co.name AS company_name
         FROM applications a
         JOIN candidates c ON c.id = a.candidate_id
         JOIN jobs j ON j.id = a.job_id
         JOIN companies co ON co.id = a.company_id
        WHERE a.id = ? LIMIT 1`,
      [id],
    );
    if (!app) throw new NotFoundException('投递不存在');
    if (req.authz?.companyScopes && !req.authz.companyScopes.includes(String(app.company_id))) {
      throw new NotFoundException('投递不存在');
    }
    const from = app.status as ApplicationStatus;
    if (!(toStatus in APPLICATION_STATUS_LABELS)) {
      throw new BadRequestException('非法状态');
    }
    const to = toStatus as ApplicationStatus;
    if (!canTransition(from, to)) {
      throw new BadRequestException(
        `不允许从「${APPLICATION_STATUS_LABELS[from]}」流转到「${APPLICATION_STATUS_LABELS[to]}」`,
      );
    }

    await this.db.transaction(async (conn) => {
      await conn.execute(
        `UPDATE applications SET status = ?, status_changed_at = CURRENT_TIMESTAMP(3), updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [to, req.authz?.platformUserId || null, id],
      );
      await conn.execute(
        `INSERT INTO application_status_logs
          (id, application_id, from_status, to_status, operator_id, operator_name, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
        [
          randomUUID(),
          id,
          from,
          to,
          req.authz?.platformUserId || null,
          req.authz?.name || null,
          note || null,
        ],
      );
    });

    await this.audit.record(
      {
        action: 'status_change',
        module: 'applications',
        objectType: 'application',
        objectId: id,
        before: { status: from },
        after: { status: to },
        remark: note || undefined,
      },
      req,
    );

    const baseVars = {
      candidateName: String(app.candidate_name),
      jobTitle: String(app.job_title),
      companyName: String(app.company_name),
      statusText: APPLICATION_STATUS_LABELS[to],
      sentAt: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
    };
    const ctx = {
      applicationId: id,
      candidateId: String(app.candidate_id),
      recipientName: String(app.candidate_name),
      recipientEmail: (app.candidate_email as string) || null,
      senderId: req.authz?.platformUserId || null,
    };

    if (to === 'screening_passed') {
      await this.notifications.send('screening_passed', { ...baseVars, nextStep: '我们会尽快与你沟通面试安排' }, ctx);
    } else if (to === 'screening_failed') {
      await this.notifications.send('screening_failed', baseVars, ctx);
    } else if (to === 'not_hired') {
      await this.notifications.send('not_hired', baseVars, ctx);
    } else if (to === 'candidate_withdrawn') {
      await this.notifications.send('candidate_declined', { ...baseVars, reason: note || '候选人撤回' }, ctx);
    }

    return { ok: true, status: to, statusLabel: APPLICATION_STATUS_LABELS[to] };
  }

  async batchScreen(body: { ids?: string[]; result?: 'pass' | 'fail'; note?: string }, req: Request) {
    if (!Array.isArray(body.ids) || !body.ids.length) throw new BadRequestException('请选择投递');
    if (!['pass', 'fail'].includes(String(body.result))) throw new BadRequestException('请选择初筛结果');
    const target: ApplicationStatus = body.result === 'pass' ? 'screening_passed' : 'screening_failed';
    const results: { id: string; ok: boolean; message?: string }[] = [];
    for (const id of body.ids.slice(0, 100)) {
      try {
        const app = await this.db.queryOne<{ status: string }>(
          `SELECT status FROM applications WHERE id = ? LIMIT 1`,
          [id],
        );
        if (!app) throw new BadRequestException('投递不存在');
        if (!['submitted', 'screening'].includes(app.status)) {
          throw new BadRequestException('当前状态不可初筛');
        }
        if (app.status === 'submitted') {
          await this.changeStatus(id, 'screening', '开始初筛', req);
        }
        await this.changeStatus(id, target, body.note, req);
        results.push({ id, ok: true });
      } catch (error) {
        results.push({ id, ok: false, message: (error as Error).message });
      }
    }
    return {
      total: results.length,
      success: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
      results,
    };
  }

  async exportCsv(body: { filters?: Record<string, unknown>; fields?: string[] }, req: Request, res: Response) {
    const filters = body.filters || {};
    const { whereSql, params } = this.buildFilters(filters as Record<string, unknown>, req);
    const rows = await this.db.query<Record<string, unknown>>(
      `${this.baseSelect()} WHERE ${whereSql} ORDER BY a.submitted_at DESC LIMIT 5000`,
      params,
    );
    const fieldKeys = Array.isArray(body.fields) && body.fields.length
      ? body.fields
      : EXPORT_FIELDS.map((f) => f.key);
    const headers = EXPORT_FIELDS.filter((f) => fieldKeys.includes(f.key));
    const exportRows = rows.map((row) => ({
      ...row,
      status: APPLICATION_STATUS_LABELS[row.status as ApplicationStatus] || row.status,
    }));
    const csv = toCsv(headers, exportRows);
    const fileName = `ats-applications-${new Date().toISOString().slice(0, 10)}-${Date.now()}.csv`;
    const hash = sha256(csv);
    await this.db.execute(
      `INSERT INTO data_exports (id, operator_id, operator_name, field_scope, filters, row_count, file_name, file_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
      [
        randomUUID(),
        req.authz?.platformUserId || null,
        req.authz?.name || null,
        JSON.stringify(headers.map((h) => h.key)),
        JSON.stringify(filters),
        rows.length,
        fileName,
        hash,
      ],
    );
    await this.audit.record(
      {
        action: 'export',
        module: 'applications',
        objectType: 'application_export',
        after: { fileName, rowCount: rows.length, hash },
        remark: '导出候选人 CSV',
      },
      req,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(csv);
  }

  async downloadResume(id: string, req: Request, res: Response) {
    const resume = await this.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`,
      [id],
    );
    if (!resume) throw new NotFoundException('简历不存在');
    const file = await this.storage.read(String(resume.file_path), resume.bucket_id as string);
    await this.audit.record(
      { action: 'download', module: 'resumes', objectType: 'application', objectId: id, remark: `下载简历 ${resume.file_name}` },
      req,
    );
    res.setHeader('Content-Type', String(resume.mime_type || 'application/octet-stream'));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(String(resume.file_name))}`,
    );
    res.send(file.buffer);
  }

  async replaceResume(id: string, file: Express.Multer.File | undefined, req: Request) {
    if (!file) throw new BadRequestException('请选择简历文件');
    const ext = (file.originalname.split('.').pop() || '').toLowerCase();
    if (!allowedExt.includes(ext)) throw new BadRequestException('仅支持 pdf/doc/docx 格式');
    if (!allowedMime.includes(file.mimetype)) throw new BadRequestException('文件类型校验未通过');
    if (file.size > 20 * 1024 * 1024) throw new BadRequestException('文件大小不能超过 20MB');
    const app = await this.db.queryOne<{ id: string; candidate_id: string }>(
      `SELECT id, candidate_id FROM applications WHERE id = ? LIMIT 1`,
      [id],
    );
    if (!app) throw new NotFoundException('投递不存在');
    const before = await this.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`,
      [id],
    );
    const stored = await this.storage.save(file.buffer, file.originalname, file.mimetype);
    if (before) {
      await this.storage.remove(String(before.file_path), before.bucket_id as string);
      await this.db.execute(
        `UPDATE resumes SET file_name = ?, file_size = ?, mime_type = ?, bucket_id = ?, file_path = ?,
                checksum = ?, scan_status = 'valid', uploaded_by = ?, uploaded_at = CURRENT_TIMESTAMP(3),
                updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [
          file.originalname,
          file.size,
          file.mimetype,
          stored.bucketId,
          stored.filePath,
          stored.checksum,
          req.authz?.platformUserId || null,
          before.id,
        ],
      );
    } else {
      await this.db.execute(
        `INSERT INTO resumes
          (id, application_id, candidate_id, file_name, file_size, mime_type, bucket_id, file_path,
           checksum, scan_status, uploaded_by, uploaded_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))`,
        [
          randomUUID(),
          id,
          app.candidate_id,
          file.originalname,
          file.size,
          file.mimetype,
          stored.bucketId,
          stored.filePath,
          stored.checksum,
          req.authz?.platformUserId || null,
        ],
      );
    }
    await this.audit.record(
      {
        action: before ? 'replace' : 'upload',
        module: 'resumes',
        objectType: 'application',
        objectId: id,
        before: before ? { fileName: before.file_name } : null,
        after: { fileName: file.originalname, fileSize: file.size },
      },
      req,
    );
    return { ok: true, fileName: file.originalname };
  }

  async matchDetail(id: string) {
    const match = await this.matchScore.breakdown(id);
    if (!match) throw new NotFoundException('投递不存在');
    return match;
  }
}

@Controller('api/admin/applications')
export class ApplicationsController {
  constructor(private readonly service: ApplicationsService) {}

  @Get()
  @RequirePermissions('application.view')
  list(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.service.list(query, req);
  }

  @Post('batch-screen')
  @RequirePermissions('application.screen')
  batch(@Body() body: { ids?: string[]; result?: 'pass' | 'fail'; note?: string }, @Req() req: Request) {
    return this.service.batchScreen(body, req);
  }

  @Post('export')
  @RequirePermissions('application.export')
  exportCsv(@Body() body: { filters?: Record<string, unknown>; fields?: string[] }, @Req() req: Request, @Res() res: Response) {
    return this.service.exportCsv(body, req, res);
  }

  @Get(':id')
  @RequirePermissions('application.view')
  detail(@Param('id') id: string, @Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.service.detail(id, query, req);
  }

  @Patch(':id')
  @RequirePermissions('application.edit')
  update(@Param('id') id: string, @Body() body: CandidateUpdateBody, @Req() req: Request) {
    return this.service.updateCandidate(id, body, req);
  }

  @Post(':id/status')
  @RequirePermissions('application.screen')
  status(
    @Param('id') id: string,
    @Body() body: { toStatus?: string; note?: string },
    @Req() req: Request,
  ) {
    if (!body.toStatus) throw new BadRequestException('缺少目标状态');
    return this.service.changeStatus(id, body.toStatus, body.note, req);
  }

  @Get(':id/resume/download')
  @RequirePermissions('application.view')
  download(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    return this.service.downloadResume(id, req, res);
  }

  @Post(':id/resume/replace')
  @RequirePermissions('application.edit')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } }))
  replace(@Param('id') id: string, @UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request) {
    return this.service.replaceResume(id, file, req);
  }

  @Get(':id/match')
  @RequirePermissions('application.view')
  match(@Param('id') id: string) {
    return this.service.matchDetail(id);
  }
}

@Module({
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
})
export class ApplicationsModule {}
