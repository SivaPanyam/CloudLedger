import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { globalLimiter } from './middleware/rateLimit.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { sanitizeBody } from './middleware/sanitizeBody.js';
import { activityRouter } from './routes/activity.routes.js';
import { alertsRouter } from './routes/alerts.routes.js';
import { analyticsRouter } from './routes/analytics.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { budgetsRouter } from './routes/budgets.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { expensesRouter } from './routes/expenses.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { optimizationRouter } from './routes/optimization.routes.js';
import { projectsRouter } from './routes/projects.routes.js';
import { resourcesRouter } from './routes/resources.routes.js';
import { settingsRouter } from './routes/settings.routes.js';
import { sendError } from './utils/response.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp(): express.Express {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY ? 1 : false);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.ALLOWED_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.requestId ?? '',
        autoLogging: {
          ignore: (req) => req.url === '/api/v1/health',
        },
      }),
    );
  }

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(sanitizeBody);

  app.use('/api', globalLimiter);

  const apiV1 = express.Router();
  apiV1.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  apiV1.use('/', healthRouter);
  apiV1.use('/auth', authRouter);
  apiV1.use('/projects', projectsRouter);
  apiV1.use('/resources', resourcesRouter);
  apiV1.use('/expenses', expensesRouter);
  apiV1.use('/budgets', budgetsRouter);
  apiV1.use('/alerts', alertsRouter);
  apiV1.use('/activity', activityRouter);
  apiV1.use('/dashboard', dashboardRouter);
  apiV1.use('/analytics', analyticsRouter);
  apiV1.use('/optimization', optimizationRouter);
  apiV1.use('/settings', settingsRouter);

  app.use('/api/v1', apiV1);

  // JSON 404 for unknown /api routes before static/SPA fallback
  app.use('/api', (_req, res) => {
    sendError(res, 404, 'NOT_FOUND', 'API route not found');
  });

  if (env.NODE_ENV === 'production') {
    const clientDistPath = path.resolve(__dirname, '../../client/dist');
    const indexHtmlPath = path.join(clientDistPath, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(clientDistPath));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use(errorHandler);

  return app;
}
