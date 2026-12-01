import { Controller, Get, Query } from '@nestjs/common';
import { MysqlService } from '../../database/mysql.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { paginated, parsePage } from '../../common/utils/common';
import { parseJson } from '../shared/ats.util';

@Controller('api/admin')
@RequirePermissions('audit.view')
export class AuditAdminController {
  constructor(private readonly db: MysqlService) {}

  @Get('audit-logs')
  async logs(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.module) { clauses.push('module = ?'); params.push(query.module); }
    if (query.action) { clauses.push('action = ?'); params.push(query.action); }
    if (query.operatorId) { clauses.push('operator_id = ?'); params.push(query.operatorId); }
    if (query.result) { clauses.push('result = ?'); params.push(query.result); }
    if (query.objectType) { clauses.push('object_type = ?'); params.push(query.objectType); }
    if (query.startDate) { clauses.push('created_at >= ?'); params.push(new Date(`${query.startDate} 00:00:00`)); }
    if (query.endDate) { clauses.push('created_at <= ?'); params.push(new Date(`${query.endDate} 23:59:59`)); }
    if (query.keyword) {
      clauses.push('(operator_name LIKE ? OR object_id LIKE ? OR remark LIKE ? OR action LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM audit_logs ${where}`, params);
    const rows = await this.db.query<any>(
      `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((r) => ({
      ...r,
      before_summary: parseJson<Record<string, unknown> | null>(r.before_summary, null),
      after_summary: parseJson<Record<string, unknown> | null>(r.after_summary, null),
    }));
    return paginated(items, totalRow?.total || 0, page, pageSize);
  }

  @Get('exports')
  async exports(@Query() query: Record<string, any>) {
    const { page, pageSize, offset } = parsePage(query);
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.operatorId) { clauses.push('operator_id = ?'); params.push(query.operatorId); }
    if (query.startDate) { clauses.push('created_at >= ?'); params.push(new Date(`${query.startDate} 00:00:00`)); }
    if (query.endDate) { clauses.push('created_at <= ?'); params.push(new Date(`${query.endDate} 23:59:59`)); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM data_exports ${where}`, params);
    const rows = await this.db.query<any>(
      `SELECT * FROM data_exports ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(rows.map((r) => ({
      ...r,
      field_scope: parseJson(r.field_scope, []),
      filters: parseJson(r.filters, {}),
    })), totalRow?.total || 0, page, pageSize);
  }
}
