import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import {
  listActivityQuerySchema,
  type ListActivityQuery,
} from '../schemas/alert.schema.js';
import { listActivity } from '../services/activity.service.js';
import { sendSuccess } from '../utils/response.js';

export const activityRouter = Router();

activityRouter.use(requireAuth);

activityRouter.get('/', validateQuery(listActivityQuerySchema), async (req, res) => {
  const query = res.locals.query as ListActivityQuery;
  const { items, meta } = await listActivity(req.user!.id, query);
  sendSuccess(res, items, 200, meta);
});
