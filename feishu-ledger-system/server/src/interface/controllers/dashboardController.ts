import type { Request, Response } from 'express';
import { dashboardService } from '../../business/dashboardService';
import { ok } from '../../shared/http';

export const dashboardController = {
  async summary(req: Request, res: Response) {
    const data = await dashboardService.summary(req.user!);
    return ok(res, data);
  },
};
