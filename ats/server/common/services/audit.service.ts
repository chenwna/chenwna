import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { MysqlService } from '../../database/mysql.service';
import { sanitizeSummary } from '../utils/mask';

export interface AuditInput {
  action: string;
  module: string;
  objectType?: string;
  objectId?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  result?: 'success' | 'failure';
  failureReason?: string;
  remark?: string;
  operatorId?: string;
  operatorName?: string;
  operatorRoles?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly db: MysqlService) {}

  async record(input: AuditInput, req?: Request) {
    try {
      const ip = (req?.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req?.ip || '';
      const userAgent = String(req?.headers['user-agent'] || '').slice(0, 500);
      const authz = req?.authz;
      await this.db.execute(
        `INSERT INTO audit_logs
          (id, created_at, operator_id, operator_name, operator_roles, action, module,
           object_type, object_id, before_summary, after_summary, ip, user_agent, result, failure_reason, remark)
         VALUES (?, CURRENT_TIMESTAMP(3), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          input.operatorId || authz?.platformUserId || req?.appUser?.id || null,
          input.operatorName || authz?.name || req?.appUser?.name || null,
          input.operatorRoles || (authz?.roles.map((r) => r.code).join(',') || null),
          input.action,
          input.module,
          input.objectType || null,
          input.objectId || null,
          input.before ? JSON.stringify(sanitizeSummary(input.before)) : null,
          input.after ? JSON.stringify(sanitizeSummary(input.after)) : null,
          ip,
          userAgent,
          input.result || 'success',
          input.failureReason || null,
          input.remark || null,
        ],
      );
    } catch (error) {
      this.logger.warn(`审计写入失败：${(error as Error).message}`);
    }
  }
}
