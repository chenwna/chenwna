import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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

interface CompanyBody {
  name?: string;
  creditCode?: string;
  address?: string;
  contactName?: string;
  contactPhone?: string;
  status?: string;
}

@Injectable()
export class CompaniesService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
  ) {}

  async list(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.keyword) {
      where.push('(c.name LIKE ? OR c.contact_name LIKE ?)');
      params.push(`%${query.keyword}%`, `%${query.keyword}%`);
    }
    if (query.status) {
      where.push('c.status = ?');
      params.push(query.status);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM companies c WHERE ${whereSql}`,
      params,
    );
    const items = await this.db.query(
      `SELECT c.*,
              (SELECT COUNT(*) FROM jobs j WHERE j.company_id = c.id) AS job_count
         FROM companies c
        WHERE ${whereSql}
        ORDER BY c.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async create(body: CompanyBody, req: Request) {
    if (!body.name?.trim()) throw new BadRequestException('公司名称必填');
    const exists = await this.db.queryOne<{ id: string }>(`SELECT id FROM companies WHERE name = ? LIMIT 1`, [
      body.name.trim(),
    ]);
    if (exists) throw new BadRequestException('公司名称已存在');
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO companies (id, name, credit_code, address, contact_name, contact_phone, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        body.name.trim(),
        body.creditCode || null,
        body.address || null,
        body.contactName || null,
        body.contactPhone || null,
        body.status || 'active',
        req.authz?.platformUserId || null,
        req.authz?.platformUserId || null,
      ],
    );
    await this.audit.record(
      { action: 'create', module: 'companies', objectType: 'company', objectId: id, after: { ...body } },
      req,
    );
    return { id };
  }

  async update(id: string, body: CompanyBody, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM companies WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('公司不存在');
    if (body.name && body.name !== before.name) {
      const exists = await this.db.queryOne<{ id: string }>(
        `SELECT id FROM companies WHERE name = ? AND id <> ? LIMIT 1`,
        [body.name, id],
      );
      if (exists) throw new BadRequestException('公司名称已存在');
    }
    await this.db.execute(
      `UPDATE companies SET name = ?, credit_code = ?, address = ?, contact_name = ?, contact_phone = ?, status = ?,
              updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [
        body.name ?? before.name,
        body.creditCode ?? before.credit_code,
        body.address ?? before.address,
        body.contactName ?? before.contact_name,
        body.contactPhone ?? before.contact_phone,
        body.status ?? before.status,
        req.authz?.platformUserId || null,
        id,
      ],
    );
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM companies WHERE id = ?`, [id]);
    await this.audit.record(
      { action: 'update', module: 'companies', objectType: 'company', objectId: id, before, after },
      req,
    );
    return { ok: true };
  }

  async remove(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM companies WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('公司不存在');
    const jobs = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM jobs WHERE company_id = ?`, [
      id,
    ]);
    if (Number(jobs?.total || 0) > 0) {
      throw new BadRequestException('该公司下仍有职位，禁止删除');
    }
    await this.db.execute(`DELETE FROM companies WHERE id = ?`, [id]);
    await this.audit.record(
      { action: 'delete', module: 'companies', objectType: 'company', objectId: id, before },
      req,
    );
    return { ok: true };
  }
}

@Controller('api/admin/companies')
export class CompaniesController {
  constructor(private readonly service: CompaniesService) {}

  @Get()
  @RequirePermissions('company.manage')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Post()
  @RequirePermissions('company.manage')
  create(@Body() body: CompanyBody, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Patch(':id')
  @RequirePermissions('company.manage')
  update(@Param('id') id: string, @Body() body: CompanyBody, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Delete(':id')
  @RequirePermissions('company.manage')
  remove(@Param('id') id: string, @Req() req: Request) {
    return this.service.remove(id, req);
  }
}

@Module({
  controllers: [CompaniesController],
  providers: [CompaniesService],
})
export class CompaniesModule {}
