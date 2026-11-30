import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, ErrorCode } from '../../shared/errors';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = req.header('x-request-id') ?? '';

  if (err instanceof ZodError) {
    res.status(400).json({
      code: ErrorCode.VALIDATION,
      message: err.issues[0]?.message ?? '参数校验失败',
      requestId,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json({
      code: err.code,
      message: err.message,
      requestId,
    });
    return;
  }

  const pgCode = (err as any)?.code;
  if (pgCode === 'LIMIT_FILE_SIZE') {
    res.status(400).json({
      code: ErrorCode.VALIDATION,
      message: '附件不能超过 20MB',
      requestId,
    });
    return;
  }
  if (pgCode === '23505') {
    res.status(400).json({
      code: ErrorCode.DUPLICATE_LEDGER_NO,
      message: '数据已存在，请检查台账编号、类别编码或角色绑定是否重复',
      requestId,
    });
    return;
  }
  if (pgCode === '23503') {
    res.status(400).json({
      code: ErrorCode.VALIDATION,
      message: '关联数据不存在，请刷新后重试',
      requestId,
    });
    return;
  }

  console.error('[unhandled]', requestId, err);
  res.status(500).json({
    code: ErrorCode.INTERNAL,
    message: '系统内部错误，请稍后重试',
    requestId,
  });
}
