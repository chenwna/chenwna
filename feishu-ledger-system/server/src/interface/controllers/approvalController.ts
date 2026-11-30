import type { Request, Response } from 'express';
import { approvalService } from '../../business/approvalService';
import { ok, parsePagination } from '../../shared/http';

export const approvalController = {
  async pending(req: Request, res: Response) {
    const { page, pageSize } = parsePagination(req.query);
    const data = await approvalService.pending(req.user!, page, pageSize);
    return ok(res, data);
  },

  async processed(req: Request, res: Response) {
    const { page, pageSize } = parsePagination(req.query);
    const data = await approvalService.processed(req.user!, page, pageSize);
    return ok(res, data);
  },
};
