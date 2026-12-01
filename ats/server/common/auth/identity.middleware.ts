import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

@Injectable()
export class IdentityMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    const platformUserId = req.userContext?.userId;
    const devUserId = req.header('x-dev-user-id');
    if (process.env.AUTH_MODE === 'platform') {
      if (platformUserId) req.appUser = { id: platformUserId, name: req.userContext?.userName || '' };
    } else if (devUserId) {
      req.appUser = { id: devUserId, name: req.header('x-dev-user-name') || '' };
    } else if (platformUserId) {
      req.appUser = { id: platformUserId, name: req.userContext?.userName || '' };
    }
    next();
  }
}
