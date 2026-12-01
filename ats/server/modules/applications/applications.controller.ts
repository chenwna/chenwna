import {
  BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, Req, Res,
  StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { extname } from 'path';
import { MysqlService } from '../../database/mysql.service';
import { AuditService } from '../../common/services/audit.service';
import { StorageService } from '../../common/services/storage.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { ApplicationsService } from './applications.service';
import { actorOf } from '../shared/ats.util';

const ALLOWED_EXT = ['.pdf', '.doc', '.docx'];
const ALLOWED_MIME = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

@Controller('api/admin/applications')
export class ApplicationsController {
  constructor(
    private readonly service: ApplicationsService,
    private readonly db: MysqlService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('application.view')
  async list(@Query() query: Record<string, any>, @Req() req: Request) {
    return this.service.list(query, req.authz?.companyScopes);
  }

  @Post('batch-screen')
  @RequirePermissions('application.screen')
  async batchScreen(@Body() body: any, @Req() req: Request) {
    return this.service.batchScreen(body.ids, body.result, req);
  }

  @Post('export')
  @RequirePermissions('application.export')
  async export(@Body() body: any, @Req() req: Request, @Res() res: Response) {
    const result = await this.service.exportCsv(body.filters || body, req);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
    res.send(result.csv);
  }

  @Get(':id')
  @RequirePermissions('application.view')
  async detail(@Param('id') id: string, @Query('reveal') reveal: string, @Req() req: Request) {
    return this.service.detail(id, req, reveal === 'true' || reveal === '1');
  }

  @Patch(':id')
  @RequirePermissions('application.edit')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Post(':id/status')
  @RequirePermissions('application.screen')
  async changeStatus(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    return this.service.changeStatus(id, body.toStatus, body.note, req);
  }

  @Get(':id/resume/download')
  @RequirePermissions('application.view')
  async downloadResume(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const resume = await this.db.queryOne<any>(
      `SELECT * FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`, [id],
    );
    if (!resume) throw new BadRequestException({ code: 'RESUME_NOT_FOUND', message: '该投递暂无简历' });
    const file = await this.storage.read(resume.file_path, resume.bucket_id);
    res.setHeader('Content-Type', resume.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(resume.file_name)}"`);
    await this.audit.record({ action: 'download_resume', module: 'applications', objectType: 'resume', objectId: resume.id, remark: resume.file_name }, req);
    return new StreamableFile(file.buffer);
  }

  @Post(':id/resume/replace')
  @RequirePermissions('application.edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  async replaceResume(@Param('id') id: string, @UploadedFile() file: any, @Req() req: Request) {
    const app = await this.db.queryOne<any>(`SELECT * FROM applications WHERE id = ?`, [id]);
    if (!app) throw new BadRequestException({ code: 'NOT_FOUND', message: '投递不存在' });
    this.validateFile(file);
    const existing = await this.db.queryOne<any>(`SELECT * FROM resumes WHERE application_id = ? LIMIT 1`, [id]);
    const stored = await this.storage.save(file.buffer, file.originalname, file.mimetype);
    if (existing) {
      await this.db.execute(
        `UPDATE resumes SET file_name = ?, file_size = ?, mime_type = ?, bucket_id = ?, file_path = ?,
           checksum = ?, scan_status = 'valid', uploaded_by = ?, uploaded_at = CURRENT_TIMESTAMP(3), deleted_at = NULL
         WHERE id = ?`,
        [file.originalname, file.size, file.mimetype, stored.bucketId, stored.filePath, stored.checksum,
          actorOf(req).id, existing.id],
      );
      await this.storage.remove(existing.file_path, existing.bucket_id);
    } else {
      await this.db.execute(
        `INSERT INTO resumes (id, application_id, candidate_id, file_name, file_size, mime_type, bucket_id, file_path,
           checksum, scan_status, uploaded_by)
         VALUES (UUID(), ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?)`,
        [id, app.candidate_id, file.originalname, file.size, file.mimetype, stored.bucketId, stored.filePath, stored.checksum, actorOf(req).id],
      );
    }
    await this.audit.record({ action: 'replace_resume', module: 'applications', objectType: 'application', objectId: id, remark: file.originalname }, req);
    const row = await this.db.queryOne(
      `SELECT id, file_name, file_size, mime_type, scan_status, uploaded_at FROM resumes WHERE application_id = ? AND deleted_at IS NULL LIMIT 1`, [id],
    );
    return row;
  }

  private validateFile(file: any) {
    if (!file) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: '请上传简历文件' });
    const ext = extname(String(file.originalname || '')).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      throw new BadRequestException({ code: 'INVALID_FILE_TYPE', message: '仅支持 PDF / DOC / DOCX 格式' });
    }
    if (!ALLOWED_MIME.includes(file.mimetype)) {
      throw new BadRequestException({ code: 'INVALID_FILE_TYPE', message: '文件 MIME 类型不合法' });
    }
    if (Number(file.size) > 20 * 1024 * 1024) {
      throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: '文件不能超过 20MB' });
    }
  }

  @Get(':id/match')
  @RequirePermissions('application.view')
  async match(@Param('id') id: string) {
    const result = await this.service.recomputeMatch(id);
    if (!result) throw new BadRequestException({ code: 'NOT_FOUND', message: '投递不存在' });
    return result;
  }
}
