export class AppError extends Error {
  constructor(
    public code: number,
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const ErrorCode = {
  VALIDATION: 40001,
  DUPLICATE_LEDGER_NO: 40002,
  CATEGORY_INVALID: 40003,
  HANDLER_INVALID: 40004,
  EXPORT_TOO_LARGE: 40005,
  UNAUTHENTICATED: 40100,
  FORBIDDEN: 40300,
  LEDGER_FORBIDDEN: 40301,
  NOT_FOUND: 40401,
  STATE_INVALID: 40901,
  APPROVER_NOT_CONFIGURED: 40902,
  CONFLICT: 40903,
  INTERNAL: 50000,
} as const;
