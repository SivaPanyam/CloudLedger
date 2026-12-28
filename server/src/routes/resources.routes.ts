import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.js';
import { idParamSchema } from '../schemas/common.schema.js';
import {
  createResourceSchema,
  listResourcesQuerySchema,
  updateResourceSchema,
  type ListResourcesQuery,
} from '../schemas/resource.schema.js';
import {
  createResource,
  deleteResource,
  getResourceById,
  listResources,
  updateResource,
} from '../services/resource.service.js';
import { sendSuccess } from '../utils/response.js';

export const resourcesRouter = Router();

resourcesRouter.use(requireAuth);

resourcesRouter.get('/', validateQuery(listResourcesQuerySchema), async (req, res) => {
  const query = res.locals.query as ListResourcesQuery;
  const { items, meta } = await listResources(req.user!.id, query);
  sendSuccess(res, items, 200, meta);
});

resourcesRouter.post(
  '/',
  verifyCsrf,
  validateBody(createResourceSchema),
  async (req, res) => {
    const resource = await createResource(req.user!.id, req.body);
    sendSuccess(res, resource, 201);
  },
);

resourcesRouter.get('/:id', validateParams(idParamSchema), async (req, res) => {
  const { id } = res.locals.params as { id: string };
  const resource = await getResourceById(req.user!.id, id);
  sendSuccess(res, resource);
});

resourcesRouter.patch(
  '/:id',
  verifyCsrf,
  validateParams(idParamSchema),
  validateBody(updateResourceSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const resource = await updateResource(req.user!.id, id, req.body);
    sendSuccess(res, resource);
  },
);

resourcesRouter.delete(
  '/:id',
  verifyCsrf,
  validateParams(idParamSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const result = await deleteResource(req.user!.id, id);
    sendSuccess(res, result);
  },
);
