import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { demoResetLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { UserModel } from '../models/user.model.js';
import { demoResetSchema } from '../schemas/analytics.schema.js';
import {
  DEFAULT_DEMO_EMAIL,
  seedDemoDataForUser,
} from '../seed/demoSeed.js';
import { conflict, forbidden, notFound } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const settingsRouter = Router();
const activeDemoResets = new Set<string>();

settingsRouter.use(requireAuth);

settingsRouter.post(
  '/demo-reset',
  verifyCsrf,
  demoResetLimiter,
  validateBody(demoResetSchema),
  async (req, res) => {
    const ownerId = req.user!.id;
    if (activeDemoResets.has(ownerId)) {
      throw conflict(
        'Demo workspace reset is already in progress',
        'DEMO_RESET_IN_PROGRESS',
      );
    }

    activeDemoResets.add(ownerId);
    try {
      const user = await UserModel.findById(ownerId).select('email').lean();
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

      const summary = await seedDemoDataForUser(ownerId);
      sendSuccess(res, summary, 200);
    } finally {
      activeDemoResets.delete(ownerId);
    }
  },
);
