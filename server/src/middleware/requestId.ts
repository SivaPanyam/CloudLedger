import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.header('X-Request-Id');
  const id =
    typeof incoming === 'string' && SAFE_REQUEST_ID_REGEX.test(incoming.trim())
      ? incoming.trim()
      : crypto.randomUUID();

  req.requestId = id;
  res.locals.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
