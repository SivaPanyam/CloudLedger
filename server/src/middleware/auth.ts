import type { NextFunction, Request, Response } from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { isValidObjectId } from 'mongoose';
import { env } from '../config/env.js';
import { UserModel } from '../models/user.model.js';
import { unauthorized } from '../utils/errors.js';

export const AUTH_COOKIE_NAME = 'cl_auth';

interface JwtAuthPayload {
  sub: string;
  tokenVersion: number;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function signAuthToken(userId: string, tokenVersion: number): string {
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: userId, tokenVersion }, env.JWT_SECRET, options);
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: SEVEN_DAYS_MS,
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  });
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof token !== 'string' || token.length === 0) {
    next(unauthorized('Authentication cookie missing', 'AUTH_REQUIRED'));
    return;
  }

  let decoded: JwtAuthPayload;
  try {
    const verified = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
    if (
      typeof verified !== 'object' ||
      verified === null ||
      typeof verified.sub !== 'string' ||
      typeof (verified as Record<string, unknown>).tokenVersion !== 'number'
    ) {
      next(unauthorized('Invalid authentication token', 'INVALID_TOKEN'));
      return;
    }
    decoded = {
      sub: verified.sub,
      tokenVersion: (verified as Record<string, unknown>).tokenVersion as number,
    };
  } catch {
    next(unauthorized('Invalid or expired authentication token', 'INVALID_TOKEN'));
    return;
  }

  if (!isValidObjectId(decoded.sub)) {
    next(unauthorized('Invalid authentication token subject', 'INVALID_TOKEN'));
    return;
  }

  const user = await UserModel.findById(decoded.sub).lean();
  if (!user || user.tokenVersion !== decoded.tokenVersion) {
    next(unauthorized('Session is no longer valid', 'SESSION_REVOKED'));
    return;
  }

  req.user = {
    id: String(user._id),
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    currency: user.currency,
    timezone: user.timezone,
    tokenVersion: user.tokenVersion,
  };
  next();
}
