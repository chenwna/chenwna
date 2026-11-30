export interface AuthUser {
  id: string;
  name: string;
}

export interface AuthzRole {
  id: string;
  code: string;
  name: string;
  scopeCompanyId: string | null;
}

export interface AuthzContext {
  appUserId: string;
  platformUserId: string;
  name: string;
  roles: AuthzRole[];
  permissions: string[];
  /** null 表示不限公司 */
  companyScopes: string[] | null;
  isSystemAdmin: boolean;
}

export interface AppUserRow {
  id: string;
  miaoda_user_id: string;
  name: string;
  account: string | null;
  phone: string | null;
  email: string | null;
  company_id: string | null;
  avatar: string | null;
  status: string;
  last_login_at: Date | null;
}
