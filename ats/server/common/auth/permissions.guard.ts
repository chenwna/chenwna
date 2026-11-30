import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthzService } from './authz.service';
import { PERMISSIONS_KEY, REQUIRE_LOGIN_KEY } from './require-permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authzService: AuthzService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || [];
    const requireLogin = Boolean(
      this.reflector.getAllAndOverride<boolean>(REQUIRE_LOGIN_KEY, [
        context.getHandler(),
        context.getClass(),
      ]),
    );

    const req = context.switchToHttp().getRequest<Request>();
    if (!req.appUser) {
      if (required.length || requireLogin) {
        throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: '请先登录' });
      }
      return true;
    }

    const user = await this.authzService.findAppUser(req.appUser.id);
    if (!user || user.status !== 'active') {
      if (required.length || requireLogin) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: '账号未分配应用角色，请联系系统管理员',
        });
      }
      return true;
    }

    const authz = await this.authzService.loadAuthz(user);
    req.authz = authz;

    if (required.length) {
      const missing = required.filter((p) => !authz.permissions.includes(p));
      if (missing.length) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: `缺少权限：${missing.join('、')}`,
        });
      }
    }

    return true;
  }
}
