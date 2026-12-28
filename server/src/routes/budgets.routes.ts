import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.js';
import {
  createBudgetSchema,
  listBudgetsQuerySchema,
  updateBudgetSchema,
  type ListBudgetsQuery,
} from '../schemas/budget.schema.js';
import { idParamSchema } from '../schemas/common.schema.js';
import {
  createBudget,
  deactivateBudget,
  deleteBudget,
  getBudgetById,
  listBudgets,
  updateBudget,
} from '../services/budget.service.js';
import { sendSuccess } from '../utils/response.js';

export const budgetsRouter = Router();

budgetsRouter.use(requireAuth);

budgetsRouter.get('/', validateQuery(listBudgetsQuerySchema), async (req, res) => {
  const query = res.locals.query as ListBudgetsQuery;
  const { items, meta } = await listBudgets(req.user!.id, query);
  sendSuccess(res, items, 200, meta);
});

budgetsRouter.post(
  '/',
  verifyCsrf,
  validateBody(createBudgetSchema),
  async (req, res) => {
    const budget = await createBudget(req.user!.id, req.body);
    sendSuccess(res, budget, 201);
  },
);

budgetsRouter.get('/:id', validateParams(idParamSchema), async (req, res) => {
  const { id } = res.locals.params as { id: string };
  const budget = await getBudgetById(req.user!.id, id);
  sendSuccess(res, budget);
});

budgetsRouter.patch(
  '/:id',
  verifyCsrf,
  validateParams(idParamSchema),
  validateBody(updateBudgetSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const budget = await updateBudget(req.user!.id, id, req.body);
    sendSuccess(res, budget);
  },
);

const handleDeactivate = async (
  req: Parameters<Parameters<typeof budgetsRouter.post>[1]>[0],
  res: Parameters<Parameters<typeof budgetsRouter.post>[1]>[1],
) => {
  const { id } = res.locals.params as { id: string };
  const budget = await deactivateBudget(req.user!.id, id);
  sendSuccess(res, budget);
};

budgetsRouter.post('/:id/deactivate', verifyCsrf, validateParams(idParamSchema), handleDeactivate);
budgetsRouter.patch('/:id/deactivate', verifyCsrf, validateParams(idParamSchema), handleDeactivate);
budgetsRouter.post('/:id/archive', verifyCsrf, validateParams(idParamSchema), handleDeactivate);
budgetsRouter.patch('/:id/archive', verifyCsrf, validateParams(idParamSchema), handleDeactivate);

budgetsRouter.delete(
  '/:id',
  verifyCsrf,
  validateParams(idParamSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const result = await deleteBudget(req.user!.id, id);
    sendSuccess(res, result);
  },
);
