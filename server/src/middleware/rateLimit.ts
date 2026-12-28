import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { sendError } from '../utils/response.js';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

function createRateLimiter(max: number) {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (_req, res) => {
      sendError(
        res,
        429,
        'RATE_LIMIT_EXCEEDED',
        'Too many requests, please try again later',
      );
    },
  });
}

export const globalLimiter = createRateLimiter(300);
export const authLimiter = createRateLimiter(30);
export const importLimiter = createRateLimiter(20);
export const demoResetLimiter = createRateLimiter(5);
