import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { validateParams, validateQuery } from '../middleware/validate.js';
import {
  listAlertsQuerySchema,
  type ListAlertsQuery,
} from '../schemas/alert.schema.js';
import { idParamSchema } from '../schemas/common.schema.js';
import {
  acknowledgeAlert,
  listAlerts,
  markAlertRead,
} from '../services/alert.service.js';
import { sendSuccess } from '../utils/response.js';

export const alertsRouter = Router();

alertsRouter.use(requireAuth);

alertsRouter.get('/', validateQuery(listAlertsQuerySchema), async (req, res) => {
  const query = res.locals.query as ListAlertsQuery;
  const { items, meta } = await listAlerts(req.user!.id, query);
  sendSuccess(res, items, 200, meta);
});

alertsRouter.patch(
  '/:id/read',
  verifyCsrf,
  validateParams(idParamSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const alert = await markAlertRead(req.user!.id, id);
    sendSuccess(res, alert);
  },
);

alertsRouter.patch(
  '/:id/acknowledge',
  verifyCsrf,
  validateParams(idParamSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const alert = await acknowledgeAlert(req.user!.id, id);
    sendSuccess(res, alert);
  },
);
