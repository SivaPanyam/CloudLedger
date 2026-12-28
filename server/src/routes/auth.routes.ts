import { Router, type RequestHandler } from 'express';
import {
  clearAuthCookie,
  requireAuth,
  setAuthCookie,
} from '../middleware/auth.js';
import {
  CSRF_COOKIE_NAME,
  clearCsrfCookie,
  issueCsrfCookie,
  verifyAuthOrigin,
  verifyCsrf,
} from '../middleware/csrf.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../schemas/auth.schema.js';
import {
  changeUserPassword,
  getCurrentUser,
  loginUser,
  registerUser,
  updateUserProfile,
} from '../services/auth.service.js';
import { sendSuccess } from '../utils/response.js';

export const authRouter = Router();

authRouter.get('/csrf', (_req, res) => {
  const csrfToken = issueCsrfCookie(res);
  sendSuccess(res, { csrfToken });
});

authRouter.post(
  '/register',
  authLimiter,
  verifyAuthOrigin,
  validateBody(registerSchema),
  async (req, res) => {
    const { user, token } = await registerUser(req.body);
    setAuthCookie(res, token);
    issueCsrfCookie(res);
    sendSuccess(res, { user }, 201);
  },
);

authRouter.post(
  '/login',
  authLimiter,
  verifyAuthOrigin,
  validateBody(loginSchema),
  async (req, res) => {
    const { user, token } = await loginUser(req.body);
    setAuthCookie(res, token);
    issueCsrfCookie(res);
    sendSuccess(res, { user }, 200);
  },
);

authRouter.post('/logout', verifyCsrf, (_req, res) => {
  clearAuthCookie(res);
  clearCsrfCookie(res);
  sendSuccess(res, { loggedOut: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await getCurrentUser(req.user!.id);
  if (!req.cookies?.[CSRF_COOKIE_NAME]) {
    issueCsrfCookie(res);
  }
  sendSuccess(res, { user });
});

authRouter.patch(
  '/me',
  requireAuth,
  verifyCsrf,
  validateBody(updateProfileSchema),
  async (req, res) => {
    const user = await updateUserProfile(req.user!.id, req.body);
    sendSuccess(res, { user });
  },
);

const handleChangePassword: RequestHandler = async (req, res) => {
  const { user, token } = await changeUserPassword(req.user!.id, req.body);
  setAuthCookie(res, token);
  issueCsrfCookie(res);
  sendSuccess(res, { user });
};

authRouter.post(
  '/change-password',
  authLimiter,
  requireAuth,
  verifyCsrf,
  validateBody(changePasswordSchema),
  handleChangePassword,
);

authRouter.patch(
  '/password',
  authLimiter,
  requireAuth,
  verifyCsrf,
  validateBody(changePasswordSchema),
  handleChangePassword,
);
