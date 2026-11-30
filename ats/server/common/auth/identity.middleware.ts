import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/**
 * 身份适配中间件：
 * - 本地开发（AUTH_MODE != platform）：读取 x-dev-user-id，便于用种子用户切换角色验收 RBAC；
 * - 妙搭平台模式：读取平台注入的 req.userContext。
 */
@Injectable()
export class IdentityMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    const platformUserId = req.userContext?.userId;
    const devUserId = req.header('x-dev-user-id');

    if (process.env.AUTH_MODE === 'platform') {
      if (platformUserId) {
        req.appUser = { id: platformUserId, name: req.userContext?.userName || '' };
      }
    } else if (devUserId) {
      req.appUser = { id: devUserId, name: req.header('x-dev-user-name') || '' };
    } else if (platformUserId) {
      req.appUser = { id: platformUserId, name: req.userContext?.userName || '' };
    }

    next();
  }
}
