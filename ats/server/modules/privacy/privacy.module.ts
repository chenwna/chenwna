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
import { StorageService } from '../../common/services/storage.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';

@Injectable()
export class PrivacyAdminService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async list(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.status) {
      where.push('p.status = ?');
      params.push(query.status);
    }
    if (query.type) {
      where.push('p.type = ?');
      params.push(query.type);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM privacy_requests p WHERE ${whereSql}`,
      params,
    );
    const items = await this.db.query(
      `SELECT p.*, a.application_no, a.status AS application_status, c.name AS candidate_name,
              j.title AS job_title, co.name AS company_name
         FROM privacy_requests p
         JOIN applications a ON a.id = p.application_id
         JOIN candidates c ON c.id = p.candidate_id
         JOIN jobs j ON j.id = a.job_id
         JOIN companies co ON co.id = a.company_id
        WHERE ${whereSql}
        ORDER BY p.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async review(id: string, body: { decision?: 'approved' | 'rejected'; note?: string }, req: Request) {
    if (!['approved', 'rejected'].includes(String(body.decision))) {
      throw new BadRequestException('请选择审核结果');
    }
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM privacy_requests WHERE id = ?`, [id]);
    if (!before) throw new NotFoundException('申请不存在');
    if (before.status !== 'pending') throw new BadRequestException('该申请已处理');
    await this.db.execute(
      `UPDATE privacy_requests SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP(3),
              result_note = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [body.decision, req.authz?.platformUserId || null, body.note || null, id],
    );
    await this.audit.record(
      {
        action: body.decision === 'approved' ? 'approve' : 'reject',
        module: 'privacy',
        objectType: 'privacy_request',
        objectId: id,
        before: { status: before.status },
        after: { status: body.decision },
        remark: body.note,
      },
      req,
    );
    return { ok: true };
  }

  async execute(id: string, body: { method?: 'delete' | 'anonymize'; reason?: string }, req: Request) {
    if (!['delete', 'anonymize'].includes(String(body.method))) {
      throw new BadRequestException('请选择删除或匿名化');
    }
    if (!body.reason?.trim()) throw new BadRequestException('请填写执行理由');
    const request = await this.db.queryOne<Record<string, unknown>>(
      `SELECT p.*, a.application_no, a.candidate_id AS app_candidate_id
         FROM privacy_requests p JOIN applications a ON a.id = p.application_id
        WHERE p.id = ? LIMIT 1`,
      [id],
    );
    if (!request) throw new NotFoundException('申请不存在');
    if (request.status === 'completed') throw new BadRequestException('该申请已执行');
    if (request.status !== 'approved') throw new BadRequestException('请先审核通过再执行');

    const applicationId = String(request.application_id);
    const candidateId = String(request.candidate_id);
    const resumes = await this.db.query<Record<string, unknown>>(
      `SELECT id, bucket_id, file_path FROM resumes WHERE application_id = ? AND deleted_at IS NULL`,
      [applicationId],
    );
    const anonymizedName =
      body.method === 'delete'
        ? '已删除候选人'
        : `候选人${String(request.application_no).slice(-4)}`;
    const appRow = await this.db.queryOne<{ status: string }>(
      `SELECT status FROM applications WHERE id = ? LIMIT 1`,
      [applicationId],
    );
    const fromStatus = appRow?.status || 'submitted';

    await this.db.transaction(async (conn) => {
      await conn.execute(
        `UPDATE candidates SET name = ?, phone = NULL, email = NULL, address_detail = NULL,
                work_experiences = NULL, skill_ids = NULL, self_description = NULL,
                is_anonymized = 1, anonymized_at = CURRENT_TIMESTAMP(3), updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [anonymizedName, req.authz?.platformUserId || null, candidateId],
      );
      await conn.execute(
        `UPDATE applications SET status = 'closed', status_changed_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [applicationId],
      );
      await conn.execute(
        `INSERT INTO application_status_logs
          (id, application_id, from_status, to_status, operator_id, operator_name, note, created_at)
         VALUES (?, ?, ?, 'closed', ?, ?, ?, CURRENT_TIMESTAMP(3))`,
        [
          randomUUID(),
          applicationId,
          fromStatus,
          req.authz?.platformUserId || null,
          req.authz?.name || null,
          `隐私申请执行（${body.method === 'delete' ? '删除' : '匿名化'}）：${body.reason}`,
        ],
      );
      await conn.execute(
        `UPDATE resumes SET deleted_at = CURRENT_TIMESTAMP(3), file_path = '', bucket_id = NULL,
                updated_at = CURRENT_TIMESTAMP(3)
          WHERE application_id = ? AND deleted_at IS NULL`,
        [applicationId],
      );
      await conn.execute(
        `UPDATE notifications SET subject = '内容已清理', body = '该通知内容已按候选人隐私申请清理', recipient_email = NULL
          WHERE application_id = ?`,
        [applicationId],
      );
      await conn.execute(
        `UPDATE privacy_requests SET status = 'completed', result_note = ?, reviewed_by = ?, reviewed_at = COALESCE(reviewed_at, CURRENT_TIMESTAMP(3)),
                updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [`${body.method === 'delete' ? '删除' : '匿名化'}完成：${body.reason}`, req.authz?.platformUserId || null, id],
      );
    });

    for (const resume of resumes) {
      await this.storage.remove(String(resume.file_path), resume.bucket_id as string);
    }

    await this.audit.record(
      {
        action: body.method === 'delete' ? 'execute_delete' : 'execute_anonymize',
        module: 'privacy',
        objectType: 'privacy_request',
        objectId: id,
        before: { status: request.status },
        after: {
          status: 'completed',
          anonymizedName,
          resumesDeleted: resumes.length,
        },
        remark: body.reason,
      },
      req,
    );

    return {
      ok: true,
      anonymizedName,
      resumesDeleted: resumes.length,
      notificationsSanitized: true,
    };
  }
}

@Controller('api/admin/privacy-requests')
export class PrivacyAdminController {
  constructor(private readonly service: PrivacyAdminService) {}

  @Get()
  @RequirePermissions('privacy.manage')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Post(':id/review')
  @RequirePermissions('privacy.manage')
  review(
    @Param('id') id: string,
    @Body() body: { decision?: 'approved' | 'rejected'; note?: string },
    @Req() req: Request,
  ) {
    return this.service.review(id, body, req);
  }

  @Post(':id/execute')
  @RequirePermissions('privacy.manage')
  execute(
    @Param('id') id: string,
    @Body() body: { method?: 'delete' | 'anonymize'; reason?: string },
    @Req() req: Request,
  ) {
    return this.service.execute(id, body, req);
  }
}

@Module({
  controllers: [PrivacyAdminController],
  providers: [PrivacyAdminService],
})
export class PrivacyAdminModule {}
