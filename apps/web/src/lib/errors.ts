/**
 * Errors raised by server-side services. UI/route code maps `code` to HTTP status and copy;
 * `message` is safe to log but is not shown verbatim to users.
 */
export type ServiceErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation"
  | "conflict"
  | "limit_reached"
  | "birth_time_required"
  | "ambiguous_birth_time"
  | "nonexistent_birth_time"
  | "unavailable"
  | "internal";

export class ServiceError extends Error {
  constructor(
    public readonly code: ServiceErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export const HTTP_STATUS: Record<ServiceErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  validation: 422,
  conflict: 409,
  limit_reached: 429,
  birth_time_required: 422,
  ambiguous_birth_time: 422,
  nonexistent_birth_time: 422,
  unavailable: 503,
  internal: 500,
};

/** Shape of errors returned by supabase-js / PostgREST. */
export interface PostgrestLikeError {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

/** Translate a database error into a ServiceError without leaking internals. */
export function fromDbError(err: PostgrestLikeError, context: string): ServiceError {
  switch (err.code) {
    case "23505":
      return new ServiceError("conflict", `${context}: already exists`);
    case "23514":
    case "22P02":
    case "22007":
    case "22008":
      return new ServiceError("validation", `${context}: invalid value`);
    case "23503":
      return new ServiceError("not_found", `${context}: referenced record not found`);
    case "42501":
      return new ServiceError("forbidden", `${context}: not permitted`);
    case "PGRST116":
    case "P0002":
      return new ServiceError("not_found", `${context}: not found`);
    default:
      return new ServiceError("internal", `${context}: database error`, { code: err.code });
  }
}
