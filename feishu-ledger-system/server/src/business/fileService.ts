import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { attachmentRepo, type AttachmentRow } from '../data/attachmentRepo';
import { ledgerRepo } from '../data/ledgerRepo';
import { withTransaction } from '../data/db';
import { AppError, ErrorCode } from '../shared/errors';
import { toAttachmentDto } from '../shared/serializers';
import type { CurrentUser } from '../permission/roles';
import { uploadDir } from '../interface/middleware/upload';

async function assertAccessible(
  id: string,
  user: CurrentUser,
): Promise<AttachmentRow> {
  const attachment = await attachmentRepo.findById(id);
  if (!attachment) {
    throw new AppError(ErrorCode.NOT_FOUND, '附件不存在', 404);
  }

  if (attachment.ledger_id) {
    const ledger = await ledgerRepo.findByIdScoped(user, attachment.ledger_id);
    if (!ledger) {
      throw new AppError(ErrorCode.LEDGER_FORBIDDEN, '无权查看该附件', 403);
    }
  } else if (attachment.uploaded_by !== user.openId) {
    throw new AppError(ErrorCode.LEDGER_FORBIDDEN, '无权查看该附件', 403);
  }
  return attachment;
}

export const fileService = {
  async upload(file: Express.Multer.File, user: CurrentUser) {
    const url = `/uploads/${file.filename}`;
    return withTransaction(async (client) => {
      const attachment = await attachmentRepo.insert(client, {
        fileName: file.originalname,
        fileUrl: url,
        fileSize: file.size,
        mimeType: file.mimetype,
        uploadedBy: user.openId,
      });
      return toAttachmentDto(attachment);
    });
  },

  async getUrl(id: string, user: CurrentUser) {
    const attachment = await assertAccessible(id, user);
    return {
      id: attachment.id,
      url: `/api/files/${attachment.id}/content`,
    };
  },

  async getContent(id: string, user: CurrentUser) {
    const attachment = await assertAccessible(id, user);
    const fileName = path.basename(attachment.file_url);
    const filePath = path.join(uploadDir, fileName);
    if (!fs.existsSync(filePath)) {
      throw new AppError(ErrorCode.NOT_FOUND, '附件文件不存在', 404);
    }
    return { attachment, filePath };
  },
};
