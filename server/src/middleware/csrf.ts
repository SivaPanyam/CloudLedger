import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { forbidden } from '../utils/errors.js';

export const CSRF_COOKIE_NAME = 'cl_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function issueCsrfCookie(res: Response): string {
  const token = crypto.randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: SEVEN_DAYS_MS,
  });
  return token;
}

export function clearCsrfCookie(res: Response): void {
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  });
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeOrigin(raw: string): string | null {
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function isOriginAllowed(req: Request, rawOrigin: string): boolean {
  const origin = normalizeOrigin(rawOrigin);
  if (!origin) return false;

  if (env.ALLOWED_ORIGINS.includes(origin)) {
    return true;
  }

  const host = req.get('host');
  if (host) {
    const sameOrigin = `${req.protocol}://${host}`;
    if (origin === sameOrigin) {
      return true;
    }
  }
  return false;
}

export function verifyCsrf(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const headerToken = req.header(CSRF_HEADER_NAME);
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];

  if (typeof headerToken === 'string' && headerToken.length > 0) {
    if (typeof cookieToken === 'string' && timingSafeMatch(headerToken, cookieToken)) {
      next();
      return;
    }
    next(forbidden('Invalid CSRF token', 'CSRF_TOKEN_INVALID'));
    return;
  }

  // Fallback for authenticated mutating requests: verify same-origin Origin header
  const origin = req.header('origin');
  if (typeof origin === 'string' && origin.length > 0) {
    if (isOriginAllowed(req, origin)) {
      next();
      return;
    }
    next(forbidden('Cross-origin request rejected', 'CSRF_ORIGIN_DENIED'));
    return;
  }

  const referer = req.header('referer');
  if (typeof referer === 'string' && referer.length > 0) {
    if (isOriginAllowed(req, referer)) {
      next();
      return;
    }
    next(forbidden('Cross-origin referer rejected', 'CSRF_ORIGIN_DENIED'));
    return;
  }

  next(forbidden('Missing CSRF token or allowed Origin header', 'CSRF_TOKEN_MISSING'));
}

export function verifyAuthOrigin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const origin = req.header('origin');
  if (typeof origin === 'string' && origin.length > 0) {
    if (!isOriginAllowed(req, origin)) {
      next(forbidden('Origin not permitted for authentication', 'CSRF_ORIGIN_DENIED'));
      return;
    }
    next();
    return;
  }

  const referer = req.header('referer');
  if (typeof referer === 'string' && referer.length > 0) {
    if (!isOriginAllowed(req, referer)) {
      next(forbidden('Referer not permitted for authentication', 'CSRF_ORIGIN_DENIED'));
      return;
    }
    next();
    return;
  }

  if (env.NODE_ENV === 'production') {
    next(forbidden('Origin header required for authentication', 'CSRF_ORIGIN_REQUIRED'));
    return;
  }

  next();
}
