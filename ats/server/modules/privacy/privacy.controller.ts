import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomUUID } from 'crypto';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { StorageService } from '../../common/services/storage.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { actorOf, maskCandidate } from '../shared/ats.util';

@Controller('api/admin/privacy-requests')
@RequirePermissions('privacy.manage')
export class PrivacyAdminController {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  @Get()
  async list(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.status) { clauses.push('p.status = ?'); params.push(query.status); }
    if (query.type) { clauses.push('p.type = ?'); params.push(query.type); }
    if (query.keyword) {
      clauses.push('(c.name LIKE ? OR a.application_no LIKE ? OR p.reason LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const base = `FROM privacy_requests p LEFT JOIN candidates c ON c.id = p.candidate_id
      LEFT JOIN applications a ON a.id = p.application_id`;
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total ${base} ${where}`, params);
    const rows = await this.db.query<any>(
      `SELECT p.*, c.name AS candidate_name, c.phone, c.email, a.application_no
         ${base} ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(rows.map((r) => maskCandidate(r)), totalRow?.total || 0, page, pageSize);
  }

  @Post(':id/review')
  async review(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const request = await this.db.queryOne<any>(`SELECT * FROM privacy_requests WHERE id = ?`, [id]);
    if (!request) throw new NotFoundException({ code: 'NOT_FOUND', message: '隐私申请不存在' });
    if (body.decision !== 'approved' && body.decision !== 'rejected') {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'decision 仅支持 approved/rejected' });
    }
    if (request.status !== 'pending') throw new BadRequestException({ code: 'INVALID_STATE', message: '该申请已处理' });
    await this.db.execute(
      `UPDATE privacy_requests SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP(3), result_note = ? WHERE id = ?`,
      [body.decision, actorOf(req).id, body.note || null, id],
    );
    await this.audit.record({ action: `review_${body.decision}`, module: 'privacy', objectType: 'privacy_request', objectId: id, remark: body.note }, req);
    return this.db.queryOne(`SELECT * FROM privacy_requests WHERE id = ?`, [id]);
  }

  @Post(':id/execute')
  async execute(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    const request = await this.db.queryOne<any>(`SELECT * FROM privacy_requests WHERE id = ?`, [id]);
    if (!request) throw new NotFoundException({ code: 'NOT_FOUND', message: '隐私申请不存在' });
    if (request.status !== 'approved') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: '仅已通过的隐私申请可执行' });
    }
    const method = body.method || request.type;
    if (method !== 'delete' && method !== 'anonymize') {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'method 仅支持 delete/anonymize' });
    }
    const resumes = await this.db.query<any>(
      `SELECT file_path, bucket_id FROM resumes WHERE candidate_id = ?`, [request.candidate_id],
    );
    const operatorId = actorOf(req).id;
    await this.db.transaction(async (conn) => {
      await conn.execute(`DELETE FROM resumes WHERE candidate_id = ?`, [request.candidate_id]);
      await conn.execute(
        `UPDATE notifications SET recipient_email = NULL, recipient_name = '匿名候选人' WHERE candidate_id = ?`,
        [request.candidate_id],
      );
      await conn.execute(`UPDATE applications SET form_snapshot = NULL WHERE candidate_id = ?`, [request.candidate_id]);
      if (method === 'anonymize') {
        await conn.execute(
          `UPDATE candidates SET name = '匿名候选人', phone = NULL, email = NULL, address_detail = NULL,
             province = NULL, city = NULL, district = NULL, school = NULL, major = NULL, work_experiences = NULL,
             is_anonymized = 1, anonymized_at = CURRENT_TIMESTAMP(3), updated_by = ? WHERE id = ?`,
          [operatorId, request.candidate_id],
        );
      } else {
        await conn.execute(
          `UPDATE candidates SET name = '已删除候选人', phone = NULL, email = NULL, address_detail = NULL,
             province = NULL, city = NULL, district = NULL, school = NULL, major = NULL, work_experiences = NULL,
             is_anonymized = 1, anonymized_at = CURRENT_TIMESTAMP(3), updated_by = ? WHERE id = ?`,
          [operatorId, request.candidate_id],
        );
        await conn.execute(`DELETE FROM candidates WHERE id = ?`, [request.candidate_id]);
      }
      await conn.execute(
        `UPDATE privacy_requests SET status = 'completed', result_note = ?, reviewed_by = COALESCE(reviewed_by, ?),
           reviewed_at = COALESCE(reviewed_at, CURRENT_TIMESTAMP(3)) WHERE id = ?`,
        [body.reason || `已执行${method === 'delete' ? '删除' : '匿名化'}`, operatorId, id],
      );
      await conn.execute(
        `INSERT INTO audit_logs (id, operator_id, operator_name, action, module, object_type, object_id, result, remark)
         VALUES (?, ?, ?, ?, 'privacy', 'privacy_request', ?, 'success', ?)`,
        [randomUUID(), operatorId, actorOf(req).name, `execute_${method}`, id, body.reason || null],
      );
    });
    for (const resume of resumes) {
      await this.storage.remove(resume.file_path, resume.bucket_id).catch(() => undefined);
    }
    await this.audit.record({ action: `execute_${method}`, module: 'privacy', objectType: 'privacy_request', objectId: id, remark: body.reason }, req);
    return { ok: true, method, id };
  }
}
