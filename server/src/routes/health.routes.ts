import { Router } from 'express';
import { isDbReady, supportsTransactions } from '../config/db.js';
import { sendError, sendSuccess } from '../utils/response.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/ready', (_req, res) => {
  if (!isDbReady()) {
    sendError(res, 503, 'NOT_READY', 'Database connection is not ready');
    return;
  }

  sendSuccess(res, {
    status: 'ready',
    db: 'connected',
    transactionsSupported: supportsTransactions(),
  });
});
