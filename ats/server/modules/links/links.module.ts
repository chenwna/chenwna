import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { MysqlService } from '../../database/mysql.service';
import { paginated, parsePage } from '../../common/utils/common';
import { randomToken } from '../../common/utils/token';
import { addDays } from '../../common/utils/time';

interface LinkBody {
  jobId?: string;
  channel?: string;
  campaign?: string;
  validDays?: number;
}

@Injectable()
export class LinksService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
  ) {}

  private publicUrl(token: string) {
    const base = (process.env.APP_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
    return `${base}/apply/${token}`;
  }

  async list(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.jobId) {
      where.push('l.job_id = ?');
      params.push(query.jobId);
    }
    if (query.status) {
      where.push('l.status = ?');
      params.push(query.status);
    }
    if (query.companyId) {
      where.push('l.company_id = ?');
      params.push(query.companyId);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM apply_links l WHERE ${whereSql}`,
      params,
    );
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT l.*, j.title AS job_title, j.status AS job_status, c.name AS company_name
         FROM apply_links l
         JOIN jobs j ON j.id = l.job_id
         JOIN companies c ON c.id = l.company_id
        WHERE ${whereSql}
        ORDER BY l.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((row) => ({
      ...row,
      public_url: this.publicUrl(String(row.token)),
    }));
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async create(body: LinkBody, req: Request) {
    if (!body.jobId) throw new BadRequestException('请选择职位');
    const job = await this.db.queryOne<{ id: string; company_id: string; title: string; status: string }>(
      `SELECT id, company_id, title, status FROM jobs WHERE id = ? LIMIT 1`,
      [body.jobId],
    );
    if (!job) throw new BadRequestException('职位不存在');
    if (job.status !== 'open') throw new BadRequestException('仅可为在招职位生成投递链接');
    const id = randomUUID();
    const token = randomToken(20);
    const validDays = Number(body.validDays) > 0 ? Number(body.validDays) : 90;
    const expiresAt = addDays(new Date(), validDays);
    await this.db.execute(
      `INSERT INTO apply_links (id, token, job_id, company_id, channel, campaign, expires_at, status, submit_count, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?)`,
      [
        id,
        token,
        job.id,
        job.company_id,
        body.channel || null,
        body.campaign || null,
        expiresAt,
        req.authz?.platformUserId || null,
        req.authz?.platformUserId || null,
      ],
    );
    await this.audit.record(
      { action: 'create', module: 'links', objectType: 'apply_link', objectId: id, after: { ...body, token } },
      req,
    );
    return { id, token, publicUrl: this.publicUrl(token), expiresAt: expiresAt.toISOString() };
  }

  async update(id: string, body: { action?: 'extend' | 'close'; days?: number }, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM apply_links WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('链接不存在');
    if (body.action === 'extend') {
      const days = Number(body.days) > 0 ? Number(body.days) : 30;
      const base = new Date(String(before.expires_at));
      const expiresAt = addDays(base > new Date() ? base : new Date(), days);
      await this.db.execute(
        `UPDATE apply_links SET expires_at = ?, status = 'active', updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [expiresAt, req.authz?.platformUserId || null, id],
      );
    } else if (body.action === 'close') {
      await this.db.execute(
        `UPDATE apply_links SET status = 'closed', updated_by = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [req.authz?.platformUserId || null, id],
      );
    } else {
      throw new BadRequestException('非法操作');
    }
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM apply_links WHERE id = ?`, [id]);
    await this.audit.record(
      { action: body.action === 'close' ? 'close' : 'extend', module: 'links', objectType: 'apply_link', objectId: id, before, after },
      req,
    );
    return { ok: true };
  }
}

@Controller('api/admin/links')
export class LinksController {
  constructor(private readonly service: LinksService) {}

  @Get()
  @RequirePermissions('link.manage')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Post()
  @RequirePermissions('link.manage')
  create(@Body() body: LinkBody, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Patch(':id')
  @RequirePermissions('link.manage')
  update(@Param('id') id: string, @Body() body: { action?: 'extend' | 'close'; days?: number }, @Req() req: Request) {
    return this.service.update(id, body, req);
  }
}

@Module({
  controllers: [LinksController],
  providers: [LinksService],
})
export class LinksModule {}
