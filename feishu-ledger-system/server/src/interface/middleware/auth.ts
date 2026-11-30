import type { NextFunction, Request, Response } from 'express';
import { config } from '../../config';
import { userRepo } from '../../data/userRepo';
import type { CurrentUser, Role } from '../../permission/roles';

declare global {
  namespace Express {
    interface Request {
      user?: CurrentUser;
    }
  }
}

function resolveOpenId(req: Request): string | null {
  // 本地开发：前端通过 x-user-open-id 切换演示用户
  if (config.isDev) {
    const devOpenId = req.header('x-user-open-id');
    if (devOpenId) return devOpenId;
  }

  // 妙搭运行时注入的登录态（实际字段以项目内 authz-guide 为准）。
  // 仅当网关已剥离外部同名请求头时，才允许信任平台身份头。
  const runtimeOpenId =
    (req as any).userContext?.openId ??
    (req as any).miaoda?.user?.openId ??
    (process.env.TRUST_PLATFORM_HEADER === 'true'
      ? req.header('x-miaoda-user-id')
      : null);

  if (runtimeOpenId) return runtimeOpenId;

  if (config.isDev) return 'ou_member';
  return null;
}

export async function auth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const openId = resolveOpenId(req);
    if (!openId) {
      res.status(401).json({
        code: 40100,
        message: '未登录或登录态已失效',
        requestId: req.header('x-request-id') ?? '',
      });
      return;
    }

    const user = await userRepo.ensureByOpenId(openId);
    if (user.roles.length === 0) {
      res.status(403).json({
        code: 40300,
        message: '无台账系统访问权限，请联系管理员授权',
        requestId: req.header('x-request-id') ?? '',
      });
      return;
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (
      !req.user ||
      !roles.some((role) => req.user!.roles.includes(role))
    ) {
      res.status(403).json({
        code: 40300,
        message: '权限不足',
        requestId: req.header('x-request-id') ?? '',
      });
      return;
    }
    next();
  };
}
