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
  Req,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { MysqlService } from '../../database/mysql.service';

interface CategoryBody {
  name?: string;
  parentId?: string | null;
  sort?: number;
  status?: string;
}

@Injectable()
export class CategoriesService {
  constructor(
    private readonly db: MysqlService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    return this.db.query(
      `SELECT c.*, p.name AS parent_name
         FROM job_categories c
         LEFT JOIN job_categories p ON p.id = c.parent_id
        ORDER BY c.level ASC, c.sort ASC, c.created_at ASC`,
    );
  }

  private async resolveLevel(parentId?: string | null) {
    if (!parentId) return 1;
    const parent = await this.db.queryOne<{ level: number; status: string }>(
      `SELECT level, status FROM job_categories WHERE id = ? LIMIT 1`,
      [parentId],
    );
    if (!parent) throw new BadRequestException('父级分类不存在');
    return Number(parent.level) + 1;
  }

  async create(body: CategoryBody, req: Request) {
    if (!body.name?.trim()) throw new BadRequestException('分类名称必填');
    const id = randomUUID();
    const level = await this.resolveLevel(body.parentId);
    await this.db.execute(
      `INSERT INTO job_categories (id, name, parent_id, level, sort, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        body.name.trim(),
        body.parentId || null,
        level,
        Number(body.sort) || 0,
        body.status || 'active',
        req.authz?.platformUserId || null,
        req.authz?.platformUserId || null,
      ],
    );
    await this.audit.record(
      { action: 'create', module: 'job_categories', objectType: 'job_category', objectId: id, after: { ...body } },
      req,
    );
    return { id };
  }

  private async descendants(id: string): Promise<string[]> {
    const all = await this.db.query<{ id: string; parent_id: string | null }>(
      `SELECT id, parent_id FROM job_categories`,
    );
    const result: string[] = [];
    const queue = [id];
    while (queue.length) {
      const current = queue.shift() as string;
      for (const row of all) {
        if (row.parent_id === current) {
          result.push(row.id);
          queue.push(row.id);
        }
      }
    }
    return result;
  }

  async update(id: string, body: CategoryBody, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM job_categories WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('分类不存在');
    if (body.parentId) {
      if (body.parentId === id) throw new BadRequestException('父级不能是自己');
      const children = await this.descendants(id);
      if (children.includes(body.parentId)) throw new BadRequestException('父级不能是自己的子级');
    }
    const level = body.parentId === undefined ? before.level : await this.resolveLevel(body.parentId);
    await this.db.execute(
      `UPDATE job_categories SET name = ?, parent_id = ?, level = ?, sort = ?, status = ?,
              updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
        WHERE id = ?`,
      [
        body.name ?? before.name,
        body.parentId === undefined ? before.parent_id : body.parentId || null,
        level,
        body.sort ?? before.sort,
        body.status ?? before.status,
        req.authz?.platformUserId || null,
        id,
      ],
    );
    const after = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM job_categories WHERE id = ?`, [id]);
    await this.audit.record(
      { action: 'update', module: 'job_categories', objectType: 'job_category', objectId: id, before, after },
      req,
    );
    return { ok: true };
  }

  async remove(id: string, req: Request) {
    const before = await this.db.queryOne<Record<string, unknown>>(`SELECT * FROM job_categories WHERE id = ?`, [id]);
    if (!before) throw new BadRequestException('分类不存在');
    const child = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM job_categories WHERE parent_id = ?`,
      [id],
    );
    if (Number(child?.total || 0) > 0) throw new BadRequestException('存在子级分类，禁止删除');
    const jobs = await this.db.queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM jobs WHERE category_id = ?`, [
      id,
    ]);
    if (Number(jobs?.total || 0) > 0) throw new BadRequestException('分类已被职位引用，禁止删除');
    await this.db.execute(`DELETE FROM job_categories WHERE id = ?`, [id]);
    await this.audit.record(
      { action: 'delete', module: 'job_categories', objectType: 'job_category', objectId: id, before },
      req,
    );
    return { ok: true };
  }
}

@Controller('api/admin/job-categories')
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  @Get()
  @RequirePermissions('category.manage')
  list() {
    return this.service.list();
  }

  @Post()
  @RequirePermissions('category.manage')
  create(@Body() body: CategoryBody, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Patch(':id')
  @RequirePermissions('category.manage')
  update(@Param('id') id: string, @Body() body: CategoryBody, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Delete(':id')
  @RequirePermissions('category.manage')
  remove(@Param('id') id: string, @Req() req: Request) {
    return this.service.remove(id, req);
  }
}

@Module({
  controllers: [CategoriesController],
  providers: [CategoriesService],
})
export class CategoriesModule {}
