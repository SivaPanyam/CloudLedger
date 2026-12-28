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
  createProjectSchema,
  listProjectsQuerySchema,
  updateProjectSchema,
  type ListProjectsQuery,
} from '../schemas/project.schema.js';
import {
  archiveProject,
  createProject,
  deleteProject,
  getProjectById,
  listProjects,
  restoreProject,
  updateProject,
} from '../services/project.service.js';
import { sendSuccess } from '../utils/response.js';

export const projectsRouter = Router();

projectsRouter.use(requireAuth);

projectsRouter.get('/', validateQuery(listProjectsQuerySchema), async (req, res) => {
  const query = res.locals.query as ListProjectsQuery;
  const { items, meta } = await listProjects(req.user!.id, query);
  sendSuccess(res, items, 200, meta);
});

projectsRouter.post(
  '/',
  verifyCsrf,
  validateBody(createProjectSchema),
  async (req, res) => {
    const project = await createProject(req.user!.id, req.body);
    sendSuccess(res, project, 201);
  },
);

projectsRouter.get('/:id', validateParams(idParamSchema), async (req, res) => {
  const { id } = res.locals.params as { id: string };
  const project = await getProjectById(req.user!.id, id);
  sendSuccess(res, project);
});

projectsRouter.patch(
  '/:id',
  verifyCsrf,
  validateParams(idParamSchema),
  validateBody(updateProjectSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const project = await updateProject(req.user!.id, id, req.body);
    sendSuccess(res, project);
  },
);

const handleArchive = async (
  req: Parameters<Parameters<typeof projectsRouter.post>[1]>[0],
  res: Parameters<Parameters<typeof projectsRouter.post>[1]>[1],
) => {
  const { id } = res.locals.params as { id: string };
  const project = await archiveProject(req.user!.id, id);
  sendSuccess(res, project);
};

const handleRestore = async (
  req: Parameters<Parameters<typeof projectsRouter.post>[1]>[0],
  res: Parameters<Parameters<typeof projectsRouter.post>[1]>[1],
) => {
  const { id } = res.locals.params as { id: string };
  const project = await restoreProject(req.user!.id, id);
  sendSuccess(res, project);
};

projectsRouter.post('/:id/archive', verifyCsrf, validateParams(idParamSchema), handleArchive);
projectsRouter.patch('/:id/archive', verifyCsrf, validateParams(idParamSchema), handleArchive);
projectsRouter.post('/:id/restore', verifyCsrf, validateParams(idParamSchema), handleRestore);
projectsRouter.patch('/:id/restore', verifyCsrf, validateParams(idParamSchema), handleRestore);

projectsRouter.delete(
  '/:id',
  verifyCsrf,
  validateParams(idParamSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const result = await deleteProject(req.user!.id, id);
    sendSuccess(res, result);
  },
);
