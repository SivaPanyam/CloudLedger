import type { NextFunction, Request, Response } from 'express';
import { badRequest } from '../utils/errors.js';

const MAX_BODY_DEPTH = 32;
const PROHIBITED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

type BodySafetyIssue =
  | { code: 'INVALID_BODY_KEY'; message: string; details: { key: string } }
  | { code: 'PAYLOAD_TOO_DEEP'; message: string; details: { maxDepth: number } };

function checkBodySafety(value: unknown, depth = 0): BodySafetyIssue | null {
  if (value === null || typeof value !== 'object') {
    return null;
  }

  if (depth > MAX_BODY_DEPTH) {
    return {
      code: 'PAYLOAD_TOO_DEEP',
      message: 'Request body exceeds maximum nesting depth',
      details: { maxDepth: MAX_BODY_DEPTH },
    };
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const issue = checkBodySafety(item, depth + 1);
      if (issue) return issue;
    }
    return null;
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key.startsWith('$') || key.includes('.') || PROHIBITED_KEYS.has(key)) {
      return {
        code: 'INVALID_BODY_KEY',
        message: 'Request body contains prohibited key characters',
        details: { key },
      };
    }
    const nested = checkBodySafety(record[key], depth + 1);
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
    const issue = checkBodySafety(req.body);
    if (issue) {
      next(badRequest(issue.message, issue.code, issue.details));
      return;
    }
  }
  next();
}
