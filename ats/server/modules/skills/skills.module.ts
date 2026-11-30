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

interface SkillBody {
  name?: string;
  category?: string;
  status?: string;
}

@Injectable()
export class SkillsService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
  ) {}

  async list(query: Record<string, unknown>) {
    const { page, pageSize, offset } = parsePage(query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (query.keyword) {
      where.push('s.name LIKE ?');
      params.push(`%${query.keyword}%`);
    }
    if (query.status) {
      where.push('s.status = ?');
      params.push(query.status);
    }
    if (query.category) {
      where.push('s.category = ?');
      params.push(query.category);
    }
    const whereSql = where.join(' AND ');
    const count = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM skills s WHERE ${whereSql}`,
      params,
    );
    const items = await this.db.query(
      `SELECT s.*, (SELECT COUNT(*) FROM job_skills js WHERE js.skill_id = s.id) AS job_count
         FROM skills s WHERE ${whereSql}
        ORDER BY s.created_at DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    return paginated(items, count?.total || 0, page, pageSize);
  }

  async create(body: SkillBody, req: Request) {
    if (!body.name?.trim()) throw new BadRequestException('技能名称必填');
    const exists = await this.db.queryOne<{ id: string }>(`SELECT id FROM skills WHERE name = ? LIMIT 1`, [
      body.name.trim(),
    ]);
    if (exists) throw new BadRequestException('技能名称已存在');
    const id = randomUUID();
    await this.db.execute(
      `INSERT INTO skills (id, name, category, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        id,
        body.name.trim(),
        body.category || null,
        body.status || 'active',
        req.authz?.platformUserId || null,
        req.authz?.platformUserId || null,
      ],
    );
    await this.audit.record(
      { action: 'create', module: 'skills', objectType: 'skill', objectId: id, after: { ...body } },
      req,
    );
    return { id };
  }

  async update(id: string, body: SkillBody, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM skills WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('技能不存在');
    await this.db.execute(
      `UPDATE skills SET name = ?, category = ?, status = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [body.name ?? before.name, body.category ?? before.category, body.status ?? before.status, req.authz?.platformUserId || null, id],
    );
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM skills WHERE id = ?`, [id]);
    await this.audit.record({ action: 'update', module: 'skills', objectType: 'skill', objectId: id, before, after }, req);
    return { ok: true };
  }

  async remove(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM skills WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('技能不存在');
    const refs = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM job_skills WHERE skill_id = ?`,
      [id],
    );
    if (Number(refs?.total || 0) > 0) {
      await this.db.execute(
        `UPDATE skills SET status = 'disabled', updated_by = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [req.authz?.platformUserId || null, id],
      );
      await this.audit.record(
        {
          action: 'disable',
          module: 'skills',
          objectType: 'skill',
          objectId: id,
          before,
          after: { status: 'disabled' },
          remark: '被职位引用，改为禁用',
        },
        req,
      );
      return { ok: true, disabled: true };
    }
    await this.db.execute(`DELETE FROM skills WHERE id = ?`, [id]);
    await this.audit.record({ action: 'delete', module: 'skills', objectType: 'skill', objectId: id, before }, req);
    return { ok: true, disabled: false };
  }
}

@Controller('api/admin/skills')
export class SkillsController {
  constructor(private readonly service: SkillsService) {}

  @Get()
  @RequirePermissions('skill.manage')
  list(@Query() query: Record<string, unknown>) {
    return this.service.list(query);
  }

  @Post()
  @RequirePermissions('skill.manage')
  create(@Body() body: SkillBody, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Patch(':id')
  @RequirePermissions('skill.manage')
  update(@Param('id') id: string, @Body() body: SkillBody, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Delete(':id')
  @RequirePermissions('skill.manage')
  remove(@Param('id') id: string, @Req() req: Request) {
    return this.service.remove(id, req);
  }
}

@Module({
  controllers: [SkillsController],
  providers: [SkillsService],
})
export class SkillsModule {}
