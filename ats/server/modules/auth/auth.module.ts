import { Controller, ForbiddenException, Get, Module, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthzService } from '../../common/auth/authz.service';
import { MysqlService } from '../../database/mysql.service';

@Controller('api/admin')
export class AuthController {
  constructor(
    private readonly authzService: AuthzService,
    private readonly db: MysqlService,
  ) {}

  @Get('me')
  async me(@Req() req: Request) {
    if (!req.appUser) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: '请先登录' });
    }

    let user = await this.authzService.findAppUser(req.appUser.id);
    if (!user) {
      try {
        user = await this.authzService.bootstrapIfEmpty(req.appUser.id, req.appUser.name);
      } catch (error) {
        if ((error as Error).message === 'NOT_EMPTY') {
          throw new ForbiddenException({
            code: 'FORBIDDEN',
            message: '账号未分配应用角色，请联系系统管理员',
          });
        }
        throw error;
      }
    }
    if (user.status !== 'active') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: '账号已禁用' });
    }

    const authz = await this.authzService.loadAuthz(user);
    await this.authzService.touchLastLogin(user.id);

    return {
      user: {
        id: user.id,
        platformUserId: user.miaoda_user_id,
        name: user.name,
        account: user.account,
        email: user.email,
        phone: user.phone,
        avatar: user.avatar,
        status: user.status,
        lastLoginAt: user.last_login_at,
      },
      roles: authz.roles,
      permissions: authz.permissions,
      companyScopes: authz.companyScopes,
      isSystemAdmin: authz.isSystemAdmin,
      authMode: process.env.AUTH_MODE === 'platform' ? 'platform' : 'local',
    };
  }

  @Get('dev-users')
  async devUsers() {
    if (process.env.AUTH_MODE === 'platform') {
      return { items: [] };
    }
    const rows = await this.db.query<{
      id: string;
      miaoda_user_id: string;
      name: string;
      account: string | null;
      role_names: string | null;
      role_codes: string | null;
    }>(
      `SELECT u.id, u.miaoda_user_id, u.name, u.account,
              GROUP_CONCAT(DISTINCT r.name) AS role_names,
              GROUP_CONCAT(DISTINCT r.code) AS role_codes
         FROM app_users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
        WHERE u.status = 'active'
        GROUP BY u.id, u.miaoda_user_id, u.name, u.account
        ORDER BY u.created_at`,
    );
    return {
      items: rows.map((r) => ({
        id: r.miaoda_user_id,
        name: r.name,
        account: r.account,
        roles: r.role_names ? r.role_names.split(',') : [],
        roleCodes: r.role_codes ? r.role_codes.split(',') : [],
      })),
    };
  }
}

@Module({
  controllers: [AuthController],
})
export class AuthModule {}
