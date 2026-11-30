import { hasRole, type CurrentUser } from './roles';

// 对应数据库行（snake_case）；对外 API 由 serializer 转 camelCase。
export interface LedgerLike {
  status: string;
  created_by: string;
  handler_id: string;
  current_approver_id?: string | null;
  approved_by_me?: boolean;
}

export function canViewLedger(user: CurrentUser, ledger: LedgerLike): boolean {
  if (hasRole(user, 'admin')) return true;

  if (hasRole(user, 'approver')) {
    if (
      ledger.status === 'pending' &&
      ledger.current_approver_id === user.openId
    ) {
      return true;
    }
    if (ledger.approved_by_me) return true;
  }

  if (hasRole(user, 'member')) {
    return (
      ledger.created_by === user.openId || ledger.handler_id === user.openId
    );
  }
  return false;
}

export function canEditLedger(user: CurrentUser, ledger: LedgerLike): boolean {
  if (!['draft', 'rejected'].includes(ledger.status)) return false;
  if (hasRole(user, 'admin')) return true;
  return ledger.created_by === user.openId;
}

export function canDeleteLedger(user: CurrentUser, ledger: LedgerLike): boolean {
  if (ledger.status === 'pending') return false;
  if (hasRole(user, 'admin')) return true;
  return ledger.status === 'draft' && ledger.created_by === user.openId;
}
