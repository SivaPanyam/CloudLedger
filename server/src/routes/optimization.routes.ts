import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import {
  optimizationRecommendationsQuerySchema,
  type OptimizationRecommendationsQuery,
} from '../schemas/analytics.schema.js';
import { getOptimizationRecommendations } from '../services/optimization.service.js';
import { sendSuccess } from '../utils/response.js';

export const optimizationRouter = Router();

optimizationRouter.use(requireAuth);

optimizationRouter.get(
  '/recommendations',
  validateQuery(optimizationRecommendationsQuerySchema),
  async (req, res) => {
    const query = res.locals.query as OptimizationRecommendationsQuery;
    const result = await getOptimizationRecommendations(req.user!.id, {
      month: query.month,
      lowUtilizationThreshold: query.lowUtilizationThreshold,
    });
    sendSuccess(res, result);
  },
);
