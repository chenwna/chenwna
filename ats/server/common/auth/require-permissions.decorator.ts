import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'ats:permissions';
export const REQUIRE_LOGIN_KEY = 'ats:requireLogin';

/** 接口所需的权限点；全部满足才放行 */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/** 只要求登录、不要求具体权限点 */
export const RequireLogin = () => SetMetadata(REQUIRE_LOGIN_KEY, true);
