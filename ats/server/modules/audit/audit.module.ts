import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';

@Injectable()
export class AuditServiceAdmin {
  constructor(private readonly db: MysqlService) {}

  async logs(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.operator) {
      where.push('(operator_id LIKE ? OR operator_name LIKE ?)');
      params.push(`%${query.operator}%`, `%${query.operator}%`);
    }
    if (query.module) {
      where.push('module = ?');
      params.push(query.module);
    }
    if (query.action) {
      where.push('action = ?');
      params.push(query.action);
    }
    if (query.result) {
      where.push('result = ?');
      params.push(query.result);
    }
    if (query.objectType) {
      where.push('object_type = ?');
      params.push(query.objectType);
    }
    if (query.objectId) {
      where.push('object_id = ?');
      params.push(query.objectId);
    }
    if (query.startDate) {
      where.push('created_at >= ?');
      params.push(`${query.startDate} 00:00:00.000`);
    }
    if (query.endDate) {
      where.push('created_at <= ?');
      params.push(`${query.endDate} 23:59:59.999`);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM audit_logs WHERE ${whereSql}`,
      params,
    );
    const items = await this.db.query(
      `SELECT * FROM audit_logs WHERE ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async exports(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const count = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM data_exports`);
    const items = await this.db.query(
      `SELECT * FROM data_exports ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [pageSize, offset],
    );
    return paginated(items, count?.total || 0, page, pageSize);
  }
}

@Controller('api/admin')
export class AuditAdminController {
  constructor(private readonly service: AuditServiceAdmin) {}

  @Get('audit-logs')
  @RequirePermissions('audit.view')
  logs(@Query() query: Record<string, unknown>) {
    return this.service.logs(query);
  }

  @Get('exports')
  @RequirePermissions('audit.view')
  exports(@Query() query: Record<string, unknown>) {
    return this.service.exports(query);
  }
}

@Module({
  controllers: [AuditAdminController],
  providers: [AuditServiceAdmin],
})
export class AuditAdminModule {}
