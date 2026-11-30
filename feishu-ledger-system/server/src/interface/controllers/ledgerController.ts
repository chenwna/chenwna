import type { Request, Response } from 'express';
import { ledgerService } from '../../business/ledgerService';
import { exportLedgers } from '../../business/exportService';
import { normalizeFilter } from '../../data/ledgerQuery';
import { ok, parsePagination } from '../../shared/http';

export const ledgerController = {
  async list(req: Request, res: Response) {
    const { page, pageSize } = parsePagination(req.query);
    const filter = normalizeFilter(req.query);
    const data = await ledgerService.list(req.user!, filter, page, pageSize);
    return ok(res, data);
  },

  async create(req: Request, res: Response) {
    const input = ledgerService.parseCreate(req.body);
    const data = await ledgerService.create(req.user!, input);
    return res.status(201).json({ code: 0, message: '创建成功', data });
  },

  async detail(req: Request, res: Response) {
    const data = await ledgerService.detail(req.user!, req.params.id);
    return ok(res, data);
  },

  async update(req: Request, res: Response) {
    const input = ledgerService.parseUpdate(req.body);
    const data = await ledgerService.update(req.user!, req.params.id, input);
    return ok(res, data, '保存成功');
  },

  async remove(req: Request, res: Response) {
    const data = await ledgerService.remove(
      req.user!,
      req.params.id,
      req.body,
    );
    return ok(res, data, '删除成功');
  },

  async submit(req: Request, res: Response) {
    const data = await ledgerService.submit(
      req.user!,
      req.params.id,
      req.body,
    );
    return ok(res, data, '已提交审批');
  },

  async approve(req: Request, res: Response) {
    const data = await ledgerService.approve(
      req.user!,
      req.params.id,
      req.body,
    );
    return ok(res, data, '审批已通过');
  },

  async reject(req: Request, res: Response) {
    const data = await ledgerService.reject(
      req.user!,
      req.params.id,
      req.body,
    );
    return ok(res, data, '已驳回');
  },

  async void(req: Request, res: Response) {
    const data = await ledgerService.void(
      req.user!,
      req.params.id,
      req.body,
    );
    return ok(res, data, '已作废');
  },

  async history(req: Request, res: Response) {
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const data = await ledgerService.history(
      req.user!,
      req.params.id,
      limit,
      offset,
    );
    return ok(res, data);
  },

  async export(req: Request, res: Response) {
    const body = req.body ?? {};
    const filter = normalizeFilter(body.filters ?? body);
    await exportLedgers(req.user!, filter, res);
  },
};
