import { hasRole, type CurrentUser } from '../permission/roles';

export interface LedgerFilter {
  ledgerNo?: string;
  categoryId?: string;
  dateFrom?: string;
  dateTo?: string;
  amountMin?: number;
  amountMax?: number;
  handlerId?: string;
  departmentId?: string;
  statuses?: string[];
  keyword?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

const SORT_COLUMNS: Record<string, string> = {
  occurredDate: 'l.occurred_date',
  amount: 'l.amount',
  createdAt: 'l._created_at',
  updatedAt: 'l._updated_at',
  ledgerNo: 'l.ledger_no',
};

export function buildLedgerWhere(
  user: CurrentUser,
  filter: LedgerFilter,
): { where: string; params: unknown[] } {
  const clauses: string[] = ['l.deleted_at IS NULL'];
  const params: unknown[] = [];
  const p = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (!hasRole(user, 'admin')) {
    const scopes: string[] = [];

    if (hasRole(user, 'approver')) {
      scopes.push(
        `(l.status = 'pending' AND l.current_approver_id = ${p(user.openId)})`,
      );
      scopes.push(
        `EXISTS (SELECT 1 FROM approval_record ar
                  WHERE ar.ledger_id = l.id AND ar.operator_id = ${p(user.openId)})`,
      );
    }

    if (hasRole(user, 'member')) {
      scopes.push(
        `((l._created_by).user_id = ${p(user.openId)} OR l.handler_id = ${p(user.openId)})`,
      );
    }

    clauses.push(`(${scopes.join(' OR ')})`);
  }

  if (filter.ledgerNo) {
    clauses.push(`l.ledger_no ILIKE ${p(`%${filter.ledgerNo}%`)}`);
  }
  if (filter.categoryId) {
    clauses.push(`l.category_id = ${p(filter.categoryId)}`);
  }
  if (filter.dateFrom) {
    clauses.push(`l.occurred_date >= ${p(filter.dateFrom)}::date`);
  }
  if (filter.dateTo) {
    clauses.push(`l.occurred_date <= ${p(filter.dateTo)}::date`);
  }
  if (filter.amountMin != null) {
    clauses.push(`l.amount >= ${p(filter.amountMin)}`);
  }
  if (filter.amountMax != null) {
    clauses.push(`l.amount <= ${p(filter.amountMax)}`);
  }
  if (filter.handlerId) {
    clauses.push(`l.handler_id = ${p(filter.handlerId)}`);
  }
  if (filter.departmentId) {
    clauses.push(`l.department_id = ${p(filter.departmentId)}`);
  }
  if (filter.statuses?.length) {
    clauses.push(`l.status = ANY(${p(filter.statuses)}::text[])`);
  }
  if (filter.keyword) {
    const kw = `%${filter.keyword}%`;
    clauses.push(
      `(l.project ILIKE ${p(kw)} OR l.counterparty ILIKE ${p(kw)} OR l.remark ILIKE ${p(kw)})`,
    );
  }

  return { where: clauses.join(' AND '), params };
}

export function buildLedgerOrderBy(filter: LedgerFilter): string {
  const column =
    SORT_COLUMNS[filter.sortBy ?? 'occurredDate'] ?? SORT_COLUMNS.occurredDate;
  const direction = filter.sortOrder === 'asc' ? 'ASC' : 'DESC';
  return `${column} ${direction}, l.id DESC`;
}

export function normalizeFilter(query: Record<string, unknown>): LedgerFilter {
  const statusParam = query.status;
  let statuses: string[] | undefined;
  if (typeof statusParam === 'string' && statusParam.trim()) {
    statuses = statusParam.split(',').filter(Boolean);
  } else if (Array.isArray(statusParam)) {
    statuses = statusParam.map(String);
  }

  const num = (value: unknown): number | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  };

  return {
    ledgerNo: typeof query.ledgerNo === 'string' ? query.ledgerNo.trim() : undefined,
    categoryId: typeof query.categoryId === 'string' ? query.categoryId : undefined,
    dateFrom: typeof query.dateFrom === 'string' ? query.dateFrom : undefined,
    dateTo: typeof query.dateTo === 'string' ? query.dateTo : undefined,
    amountMin: num(query.amountMin),
    amountMax: num(query.amountMax),
    handlerId: typeof query.handlerId === 'string' ? query.handlerId : undefined,
    departmentId:
      typeof query.departmentId === 'string' ? query.departmentId : undefined,
    statuses,
    keyword: typeof query.keyword === 'string' ? query.keyword.trim() : undefined,
    page: num(query.page),
    pageSize: num(query.pageSize),
    sortBy: typeof query.sortBy === 'string' ? query.sortBy : undefined,
    sortOrder: query.sortOrder === 'asc' ? 'asc' : 'desc',
  };
}
