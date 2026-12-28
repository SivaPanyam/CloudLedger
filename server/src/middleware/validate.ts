import type { NextFunction, Request, Response } from 'express';
import { z, type ZodType } from 'zod';
import { badRequest } from '../utils/errors.js';

export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(
        badRequest(
          'Request body validation failed',
          'VALIDATION_ERROR',
          z.flattenError(parsed.error),
        ),
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(
        badRequest(
          'Query parameter validation failed',
          'VALIDATION_ERROR',
          z.flattenError(parsed.error),
        ),
      );
      return;
    }
    // Express 5 req.query is read-only/getter; store validated query in res.locals.query
    res.locals.query = parsed.data;
    next();
  };
}

export function validateParams<T>(schema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      next(
        badRequest(
          'Route parameter validation failed',
          'VALIDATION_ERROR',
          z.flattenError(parsed.error),
        ),
      );
      return;
    }
    res.locals.params = parsed.data;
    next();
  };
}
