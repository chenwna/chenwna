import { Controller, Get, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { MysqlService } from '../../database/mysql.service';
import { RequireLogin } from '../../common/auth/require-permissions.decorator';

@Controller('api/admin')
export class AuthController {
  constructor(private readonly db: MysqlService) {}

  @Get('me')
  @RequireLogin()
  async me(@Req() req: Request) {
    if (!req.appUser) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: '请先登录' });
    const user = await this.db.queryOne<any>(
      `SELECT id, miaoda_user_id, name, account, phone, email, company_id, avatar, status, last_login_at, created_at
         FROM app_users WHERE miaoda_user_id = ? LIMIT 1`,
      [req.appUser.id],
    );
    if (!user) throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: '当前账号未在应用用户表中配置' });
    const authz = req.authz;
    return {
      ...user,
      roles: authz?.roles || [],
      permissions: authz?.permissions || [],
      is_system_admin: Boolean(authz?.isSystemAdmin),
    };
  }

  @Get('dev-users')
  async devUsers() {
    const users = await this.db.query<any>(
      `SELECT u.id, u.miaoda_user_id, u.name, u.account, u.email, u.status,
              GROUP_CONCAT(DISTINCT r.code) AS role_codes,
              GROUP_CONCAT(DISTINCT r.name) AS role_names
         FROM app_users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
        GROUP BY u.id
        ORDER BY u.created_at ASC`,
    );
    return users.map((u) => ({
      ...u,
      role_codes: u.role_codes ? String(u.role_codes).split(',') : [],
      role_names: u.role_names ? String(u.role_names).split(',') : [],
    }));
  }
}
