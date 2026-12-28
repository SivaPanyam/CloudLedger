import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import {
  dashboardProviderBreakdownQuerySchema,
  dashboardSummaryQuerySchema,
  dashboardTrendsQuerySchema,
  type DashboardProviderBreakdownQuery,
  type DashboardSummaryQuery,
  type DashboardTrendsQuery,
} from '../schemas/analytics.schema.js';
import {
  getDashboardProviderBreakdown,
  getDashboardSummary,
  getDashboardTrends,
} from '../services/dashboard.service.js';
import { sendSuccess } from '../utils/response.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

dashboardRouter.get(
  '/summary',
  validateQuery(dashboardSummaryQuerySchema),
  async (req, res) => {
    const query = res.locals.query as DashboardSummaryQuery;
    const summary = await getDashboardSummary(req.user!.id, query);
    sendSuccess(res, summary);
  },
);

dashboardRouter.get(
  '/trends',
  validateQuery(dashboardTrendsQuerySchema),
  async (req, res) => {
    const query = res.locals.query as DashboardTrendsQuery;
    const trends = await getDashboardTrends(req.user!.id, query);
    sendSuccess(res, trends);
  },
);

dashboardRouter.get(
  '/provider-breakdown',
  validateQuery(dashboardProviderBreakdownQuerySchema),
  async (req, res) => {
    const query = res.locals.query as DashboardProviderBreakdownQuery;
    const breakdown = await getDashboardProviderBreakdown(req.user!.id, query);
    sendSuccess(res, breakdown);
  },
);
