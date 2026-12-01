import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'ats:permissions';
export const REQUIRE_LOGIN_KEY = 'ats:requireLogin';

export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const RequireLogin = () => SetMetadata(REQUIRE_LOGIN_KEY, true);
