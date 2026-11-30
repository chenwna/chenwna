import fs from 'node:fs';
import type { Request, Response } from 'express';
import { fileService } from '../../business/fileService';
import { AppError, ErrorCode } from '../../shared/errors';
import { ok } from '../../shared/http';

export const fileController = {
  async upload(req: Request, res: Response) {
    if (!req.file) {
      throw new AppError(ErrorCode.VALIDATION, '请选择要上传的文件');
    }
    const data = await fileService.upload(req.file, req.user!);
    return res.status(201).json({ code: 0, message: '上传成功', data });
  },

  async url(req: Request, res: Response) {
    const data = await fileService.getUrl(req.params.id, req.user!);
    return ok(res, data);
  },

  async content(req: Request, res: Response) {
    const { attachment, filePath } = await fileService.getContent(
      req.params.id,
      req.user!,
    );
    res.setHeader(
      'Content-Type',
      attachment.mime_type ?? 'application/octet-stream',
    );
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(attachment.file_name)}`,
    );
    fs.createReadStream(filePath).pipe(res);
  },
};
