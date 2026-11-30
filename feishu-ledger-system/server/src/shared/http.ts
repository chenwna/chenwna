import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError, ErrorCode } from './errors';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function ok<T>(res: Response, data: T, message = 'ok') {
  return res.json({ code: 0, message, data });
}

export function parseIntParam(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

export function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(parseIntParam(query.page, 1), 1);
  const pageSize = parseIntParam(query.pageSize, 20);
  if (pageSize < 1 || pageSize > 100) {
    throw new AppError(ErrorCode.VALIDATION, 'pageSize 必须在 1-100 之间');
  }
  return { page, pageSize };
}

export function dateOnly(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}
