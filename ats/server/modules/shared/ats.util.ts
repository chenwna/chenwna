import type { Request } from 'express';
import { maskEmail, maskName, maskPhone } from '../../common/utils/mask';

export const parseJson = <T>(value: unknown, fallback: T): T => {
  if (value == null) return fallback;
  if (typeof value === 'string') {
    try { return JSON.parse(value) as T; } catch { return fallback; }
  }
  return value as T;
};

export const jsonArray = <T = string>(value: unknown): T[] => parseJson<T[]>(value, []);

export interface Actor { id: string | null; name: string | null; roles: string | null }

export const actorOf = (req: Request): Actor => ({
  id: req.authz?.platformUserId || req.appUser?.id || null,
  name: req.authz?.name || req.appUser?.name || null,
  roles: req.authz?.roles?.map((r) => r.code).join(',') || null,
});

export const hasPermission = (req: Request, code: string): boolean =>
  Boolean(req.authz?.isSystemAdmin || req.authz?.permissions?.includes(code));

export const nowSql = () => new Date();

export const toNumber = (value: unknown, fallback = 0): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

/** 对候选人敏感字段脱敏（列表/详情默认）。字段命名与查询别名保持一致 */
export const maskCandidate = <T extends Record<string, any>>(row: T, reveal = false): T => {
  if (!row || reveal) return row;
  const result: Record<string, any> = { ...row };
  if (result.candidate_name != null) result.candidate_name = maskName(result.candidate_name);
  if (result.name != null) result.name = maskName(result.name);
  if (result.phone != null) result.phone = maskPhone(result.phone);
  if (result.email != null) result.email = maskEmail(result.email);
  if (result.address_detail) result.address_detail = '******';
  if (result.recipient_email != null) result.recipient_email = maskEmail(result.recipient_email);
  return result as T;
};

export const maskList = <T extends Record<string, any>>(rows: T[]): T[] => rows.map((r) => maskCandidate(r));

export const statusLabelMaps: Record<string, Record<string, string>> = {};

export const buildApplicationFilters = (query: Record<string, any>, scopes: string[] | null | undefined) => {
  const clauses: string[] = [];
  const params: any[] = [];
  const eq = (sql: string, value: unknown) => {
    if (value === undefined || value === null || value === '') return;
    clauses.push(sql);
    params.push(value);
  };
  eq('a.status = ?', query.status);
  eq('a.job_id = ?', query.jobId);
  eq('a.company_id = ?', query.companyId);
  eq('c.education_level = ?', query.educationLevel);
  if (query.keyword) {
    clauses.push('(c.name LIKE ? OR c.phone LIKE ? OR a.application_no LIKE ? OR c.email LIKE ?)');
    const like = `%${query.keyword}%`;
    params.push(like, like, like, like);
  }
  if (query.startDate) { clauses.push('a.submitted_at >= ?'); params.push(new Date(`${query.startDate} 00:00:00`)); }
  if (query.endDate) { clauses.push('a.submitted_at <= ?'); params.push(new Date(`${query.endDate} 23:59:59`)); }
  if (scopes && scopes.length) {
    clauses.push(`a.company_id IN (${scopes.map(() => '?').join(',')})`);
    params.push(...scopes);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
};
