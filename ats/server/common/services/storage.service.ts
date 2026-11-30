import { Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { FileService } from '@lark-apaas/fullstack-nestjs-core';
import { createHash, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { basename, extname, join, normalize, resolve, sep } from 'path';

export interface StoredFile {
  bucketId: string;
  filePath: string;
  checksum: string;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly uploadRoot = resolve(process.env.UPLOAD_DIR || join(process.cwd(), 'uploads'));

  constructor(@Optional() private readonly platformFiles?: FileService) {}

  get driver() {
    return process.env.STORAGE_DRIVER === 'platform' ? 'platform' : 'local';
  }

  async save(buffer: Buffer, originalName: string, mimeType: string): Promise<StoredFile> {
    const checksum = createHash('sha256').update(buffer).digest('hex');
    if (this.driver === 'platform') {
      if (!this.platformFiles) {
        throw new ServiceUnavailableException('平台文件服务不可用');
      }
      const ext = extname(originalName) || '';
      const meta = await this.platformFiles.upload(buffer, {
        fileName: `${randomUUID()}${ext}`,
        contentType: mimeType,
        filePath: `resumes/${new Date().toISOString().slice(0, 7)}/`,
      });
      return { bucketId: meta.bucketID, filePath: meta.filePath, checksum };
    }

    const subDir = new Date().toISOString().slice(0, 7);
    const dir = join(this.uploadRoot, subDir);
    await fs.mkdir(dir, { recursive: true });
    const fileName = `${randomUUID()}${extname(originalName) || ''}`;
    await fs.writeFile(join(dir, fileName), buffer);
    return {
      bucketId: 'local',
      filePath: `/uploads/${subDir}/${fileName}`,
      checksum,
    };
  }

  async read(filePath: string, bucketId?: string | null): Promise<{ buffer: Buffer; fileName: string }> {
    if (bucketId && bucketId !== 'local' && this.platformFiles) {
      const scoped = this.platformFiles.from(bucketId);
      const result = await scoped.download(filePath);
      const blob = result.content as Blob;
      const arrayBuffer = await blob.arrayBuffer();
      return { buffer: Buffer.from(arrayBuffer), fileName: basename(filePath) };
    }
    const localPath = this.resolveLocal(filePath);
    return { buffer: await fs.readFile(localPath), fileName: basename(localPath) };
  }

  async remove(filePath: string, bucketId?: string | null): Promise<void> {
    try {
      if (bucketId && bucketId !== 'local' && this.platformFiles) {
        await this.platformFiles.from(bucketId).remove([filePath]);
        return;
      }
      await fs.unlink(this.resolveLocal(filePath));
    } catch (error) {
      this.logger.warn(`删除文件失败：${(error as Error).message}`);
    }
  }

  async signedUrl(filePath: string, bucketId?: string | null, expiresIn = 600): Promise<string> {
    if (bucketId && bucketId !== 'local' && this.platformFiles) {
      return this.platformFiles.from(bucketId).createSignedUrl(filePath, expiresIn);
    }
    return filePath;
  }

  private resolveLocal(filePath: string) {
    const cleaned = filePath.startsWith('/uploads/') ? filePath.slice('/uploads/'.length) : filePath.replace(/^\/+/, '');
    const full = resolve(this.uploadRoot, normalize(cleaned));
    if (!full.startsWith(this.uploadRoot + sep) && full !== this.uploadRoot) {
      throw new ServiceUnavailableException('非法文件路径');
    }
    return full;
  }
}
