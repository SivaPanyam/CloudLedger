export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function badRequest(
  message = 'Bad request',
  code = 'BAD_REQUEST',
  details?: unknown,
): AppError {
  return new AppError(400, code, message, details);
}

export function unauthorized(
  message = 'Authentication required',
  code = 'UNAUTHORIZED',
  details?: unknown,
): AppError {
  return new AppError(401, code, message, details);
}

export function forbidden(
  message = 'Access denied',
  code = 'FORBIDDEN',
  details?: unknown,
): AppError {
  return new AppError(403, code, message, details);
}

export function notFound(
  message = 'Resource not found',
  code = 'NOT_FOUND',
  details?: unknown,
): AppError {
  return new AppError(404, code, message, details);
}

export function conflict(
  message = 'Resource conflict',
  code = 'CONFLICT',
  details?: unknown,
): AppError {
  return new AppError(409, code, message, details);
}
