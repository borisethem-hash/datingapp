/**
 * Application errors carry a stable machine code, an HTTP status and a Japanese message that is
 * safe to show to end users. Never put secrets or personal data in messages.
 */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const Errors = {
  unauthorized: () => new AppError("unauthorized", "ログインが必要です", 401),
  forbidden: (msg = "この操作を行う権限がありません") => new AppError("forbidden", msg, 403),
  notFound: (msg = "対象が見つかりません") => new AppError("not_found", msg, 404),
  conflict: (msg: string, code = "conflict") => new AppError(code, msg, 409),
  invalid: (msg: string, details?: Record<string, unknown>) => new AppError("invalid_input", msg, 422, details),
  rateLimited: () => new AppError("rate_limited", "リクエストが多すぎます。しばらくしてから再度お試しください", 429),
  suspended: () => new AppError("account_suspended", "アカウントが利用停止中のため、この操作はできません", 403),
  maintenance: (msg: string) => new AppError("maintenance", msg, 503),
  notConfigured: (service: string) =>
    new AppError("service_not_configured", `${service}が未設定のため利用できません（運営者による設定が必要です）`, 503),
  payment: (msg: string, code = "payment_error") => new AppError(code, msg, 402),
};

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

/** Postgres unique-violation / exclusion-violation detection across both drivers. */
export function pgErrorCode(e: unknown): string | undefined {
  if (typeof e === "object" && e !== null && "code" in e) {
    const code = (e as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

export function pgConstraint(e: unknown): string | undefined {
  if (typeof e === "object" && e !== null) {
    const o = e as { constraint?: unknown; constraint_name?: unknown };
    const c = o.constraint ?? o.constraint_name;
    return typeof c === "string" ? c : undefined;
  }
  return undefined;
}

export const PG_UNIQUE_VIOLATION = "23505";
export const PG_EXCLUSION_VIOLATION = "23P01";
export const PG_CHECK_VIOLATION = "23514";
