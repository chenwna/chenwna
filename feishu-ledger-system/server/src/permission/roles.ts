export type Role = 'admin' | 'approver' | 'member';

export type LedgerStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'voided';

export interface CurrentUser {
  openId: string;
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  departmentIds: string[];
  primaryDepartmentId?: string | null;
  primaryDepartmentName?: string | null;
  roles: Role[];
}

export const hasRole = (user: CurrentUser, role: Role): boolean =>
  user.roles.includes(role);

export const isAdmin = (user: CurrentUser): boolean => hasRole(user, 'admin');
