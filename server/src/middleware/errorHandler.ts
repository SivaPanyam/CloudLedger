import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';
import { sendError } from '../utils/response.js';

interface MongoDuplicateError {
  code?: number;
  keyPattern?: Record<string, unknown>;
}

interface JsonSyntaxError extends SyntaxError {
  status?: number;
  type?: string;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  if (err instanceof z.ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Validation failed',
      z.flattenError(err),
    );
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    sendError(res, 400, 'INVALID_ID', `Invalid ${err.path}: ${String(err.value)}`);
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const fields = Object.fromEntries(
      Object.entries(err.errors).map(([key, val]) => [key, val.message]),
    );
    sendError(res, 400, 'VALIDATION_ERROR', 'Database validation failed', { fields });
    return;
  }

  const mongoErr = err as MongoDuplicateError | undefined;
  if (mongoErr && typeof mongoErr === 'object' && mongoErr.code === 11000) {
    const duplicateFields = mongoErr.keyPattern ? Object.keys(mongoErr.keyPattern) : [];
    sendError(res, 409, 'DUPLICATE_KEY', 'A matching record already exists', {
      fields: duplicateFields,
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    sendError(res, status, 'UPLOAD_ERROR', err.message, { multerCode: err.code });
    return;
  }

  const jsonErr = err as JsonSyntaxError | undefined;
  if (
    jsonErr instanceof SyntaxError &&
    (jsonErr.status === 400 || jsonErr.type === 'entity.parse.failed')
  ) {
    sendError(res, 400, 'INVALID_JSON', 'Malformed JSON in request body');
    return;
  }

  logger.error(
    {
      err,
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
    },
    'Unhandled server error',
  );

  const message =
    env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err instanceof Error
        ? err.message
        : 'Internal server error';

  sendError(res, 500, 'INTERNAL_ERROR', message);
}
