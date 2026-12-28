import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import {
  analyticsForecastQuerySchema,
  analyticsProjectsQuerySchema,
  analyticsSpendingQuerySchema,
  type AnalyticsForecastQuery,
  type AnalyticsProjectsQuery,
  type AnalyticsSpendingQuery,
} from '../schemas/analytics.schema.js';
import {
  getAnalyticsForecast,
  getAnalyticsProjects,
  getAnalyticsSpending,
} from '../services/dashboard.service.js';
import { sendSuccess } from '../utils/response.js';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth);

analyticsRouter.get(
  '/spending',
  validateQuery(analyticsSpendingQuerySchema),
  async (req, res) => {
    const query = res.locals.query as AnalyticsSpendingQuery;
    const result = await getAnalyticsSpending(req.user!.id, query);
    sendSuccess(res, result);
  },
);

analyticsRouter.get(
  '/forecast',
  validateQuery(analyticsForecastQuerySchema),
  async (req, res) => {
    const query = res.locals.query as AnalyticsForecastQuery;
    const result = await getAnalyticsForecast(req.user!.id, query);
    sendSuccess(res, result);
  },
);

analyticsRouter.get(
  '/projects',
  validateQuery(analyticsProjectsQuerySchema),
  async (req, res) => {
    const query = res.locals.query as AnalyticsProjectsQuery;
    const result = await getAnalyticsProjects(req.user!.id, query);
    sendSuccess(res, result);
  },
);
