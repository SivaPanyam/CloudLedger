import type { Response } from 'express';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number,
): PaginationMeta {
  const safeLimit = Math.max(1, limit);
  const safeTotal = Math.max(0, total);
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / safeLimit);
  return {
    page,
    limit: safeLimit,
    total: safeTotal,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1 && totalPages > 0,
  };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  status = 200,
  meta?: Record<string, unknown> | PaginationMeta,
): Response {
  const payload: {
    success: true;
    data: T;
    meta?: Record<string, unknown> | PaginationMeta;
  } = {
    success: true,
    data,
  };
  if (meta !== undefined) {
    payload.meta = meta;
  }
  return res.status(status).json(payload);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
): Response {
  const requestId =
    typeof res.locals?.requestId === 'string'
      ? res.locals.requestId
      : (res.getHeader('X-Request-Id') as string | undefined);

  const errorBody: {
    code: string;
    message: string;
    details?: unknown;
  } = {
    code,
    message,
  };
  if (details !== undefined) {
    errorBody.details = details;
  }

  return res.status(statusCode).json({
    success: false,
    error: errorBody,
    ...(requestId ? { requestId } : {}),
  });
}
