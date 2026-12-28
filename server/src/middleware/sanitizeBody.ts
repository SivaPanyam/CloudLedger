import type { NextFunction, Request, Response } from 'express';
import { badRequest } from '../utils/errors.js';

function findUnsafeKey(value: unknown, depth = 0): string | null {
  if (depth > 32 || value === null || typeof value !== 'object') {
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findUnsafeKey(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor') {
      return key;
    }
    const nested = findUnsafeKey(record[key], depth + 1);
    if (nested) return nested;
  }
  return null;
}

export function sanitizeBody(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (req.body !== undefined) {
    const unsafeKey = findUnsafeKey(req.body);
    if (unsafeKey) {
      next(
        badRequest(
          'Request body contains prohibited key characters',
          'INVALID_BODY_KEY',
          { key: unsafeKey },
        ),
      );
      return;
    }
  }
  next();
}
