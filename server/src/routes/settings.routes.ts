import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { validateBody } from '../middleware/validate.js';
import { UserModel } from '../models/user.model.js';
import { demoResetSchema } from '../schemas/analytics.schema.js';
import {
  DEFAULT_DEMO_EMAIL,
  seedDemoDataForUser,
} from '../seed/demoSeed.js';
import { forbidden, notFound } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.post(
  '/demo-reset',
  verifyCsrf,
  validateBody(demoResetSchema),
  async (req, res) => {
    const user = await UserModel.findById(req.user!.id).select('email').lean();
    if (!user) {
      throw notFound('User not found', 'USER_NOT_FOUND');
    }

    const demoEmail = (process.env.DEMO_USER_EMAIL ?? DEFAULT_DEMO_EMAIL)
      .trim()
      .toLowerCase();

    if (
      env.NODE_ENV === 'production' &&
      user.email !== demoEmail &&
      process.env.ALLOW_PROD_SEED !== 'true'
    ) {
      throw forbidden(
        'Demo workspace reset is disabled in production for non-demo accounts',
        'DEMO_RESET_FORBIDDEN',
      );
    }

    const summary = await seedDemoDataForUser(req.user!.id);
    sendSuccess(res, summary, 200);
  },
);
