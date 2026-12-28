import type { Types } from 'mongoose';
import { BudgetModel } from '../models/budget.model.js';
import { CloudResourceModel } from '../models/cloudResource.model.js';
import { ExpenseModel } from '../models/expense.model.js';
import { ProjectModel, type ProjectDocument } from '../models/project.model.js';
import type {
  CreateProjectInput,
  ListProjectsQuery,
  UpdateProjectInput,
} from '../schemas/project.schema.js';
import { conflict, notFound } from '../utils/errors.js';
import { escapeRegex } from '../utils/regex.js';
import { buildPaginationMeta, type PaginationMeta } from '../utils/response.js';
import { logActivity } from './activity.service.js';

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: number }).code === 11000
  );
}

export async function assertProjectExistsAndActive(
  ownerId: Types.ObjectId | string,
  projectId: Types.ObjectId | string,
): Promise<ProjectDocument> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId });
  if (!project) {
    throw notFound('Project not found', 'PROJECT_NOT_FOUND');
  }
  if (project.status === 'archived') {
    throw conflict(
      'Operation is not allowed on an archived project',
      'PROJECT_ARCHIVED',
    );
  }
  return project;
}

export async function createProject(
  ownerId: Types.ObjectId | string,
  input: CreateProjectInput,
): Promise<ProjectDocument> {
  try {
    const project = await ProjectModel.create({
      ownerId,
      name: input.name,
      normalizedName: input.name.trim().toLowerCase(),
      description: input.description ?? '',
      status: 'active',
      currency: 'INR',
      archivedAt: null,
    });

    await logActivity({
      ownerId,
      action: 'project.created',
      entityType: 'project',
      entityId: project._id,
      description: `Created project "${project.name}"`,
    });

    return project;
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw conflict('A project with this name already exists', 'PROJECT_NAME_EXISTS');
    }
    throw err;
  }
}

export async function listProjects(
  ownerId: Types.ObjectId | string,
  query: ListProjectsQuery,
): Promise<{ items: ProjectDocument[]; meta: PaginationMeta }> {
  const filter: Record<string, unknown> = { ownerId };
  if (query.status !== 'all') {
    filter.status = query.status;
  }
  if (query.search && query.search.length > 0) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: rx }, { description: rx }];
  }

  const sortMap: Record<ListProjectsQuery['sort'], Record<string, 1 | -1>> = {
    name: { name: 1 },
    '-name': { name: -1 },
    createdAt: { createdAt: 1 },
    '-createdAt': { createdAt: -1 },
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    ProjectModel.find(filter)
      .sort(sortMap[query.sort])
      .skip(skip)
      .limit(query.limit)
      .lean(),
    ProjectModel.countDocuments(filter),
  ]);

  return {
    items: items as unknown as ProjectDocument[],
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getProjectById(
  ownerId: Types.ObjectId | string,
  projectId: string,
): Promise<ProjectDocument> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId }).lean();
  if (!project) {
    throw notFound('Project not found', 'PROJECT_NOT_FOUND');
  }
  return project as unknown as ProjectDocument;
}

export async function updateProject(
  ownerId: Types.ObjectId | string,
  projectId: string,
  input: UpdateProjectInput,
): Promise<ProjectDocument> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId });
  if (!project) {
    throw notFound('Project not found', 'PROJECT_NOT_FOUND');
  }

  if (input.name !== undefined) {
    project.name = input.name;
    project.normalizedName = input.name.trim().toLowerCase();
  }
  if (input.description !== undefined) {
    project.description = input.description;
  }

  try {
    await project.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw conflict('A project with this name already exists', 'PROJECT_NAME_EXISTS');
    }
    throw err;
  }

  await logActivity({
    ownerId,
    action: 'project.updated',
    entityType: 'project',
    entityId: project._id,
    description: `Updated project "${project.name}"`,
    metadata: { updatedFields: Object.keys(input) },
  });

  return project;
}

export async function archiveProject(
  ownerId: Types.ObjectId | string,
  projectId: string,
): Promise<ProjectDocument> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId });
  if (!project) {
    throw notFound('Project not found', 'PROJECT_NOT_FOUND');
  }

  if (project.status !== 'archived') {
    project.status = 'archived';
    project.archivedAt = new Date();
    await project.save();

    await logActivity({
      ownerId,
      action: 'project.archived',
      entityType: 'project',
      entityId: project._id,
      description: `Archived project "${project.name}"`,
    });
  }

  return project;
}

export async function restoreProject(
  ownerId: Types.ObjectId | string,
  projectId: string,
): Promise<ProjectDocument> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId });
  if (!project) {
    throw notFound('Project not found', 'PROJECT_NOT_FOUND');
  }

  if (project.status !== 'active') {
    project.status = 'active';
    project.archivedAt = null;
    await project.save();

    await logActivity({
      ownerId,
      action: 'project.restored',
      entityType: 'project',
      entityId: project._id,
      description: `Restored project "${project.name}"`,
    });
  }

  return project;
}

export async function deleteProject(
  ownerId: Types.ObjectId | string,
  projectId: string,
): Promise<{ deletedId: string }> {
  const project = await ProjectModel.findOne({ _id: projectId, ownerId });
  if (!project) {
    throw notFound('Project not found', 'PROJECT_NOT_FOUND');
  }

  const [hasResource, hasExpense, hasBudget] = await Promise.all([
    CloudResourceModel.exists({ ownerId, projectId: project._id }),
    ExpenseModel.exists({ ownerId, projectId: project._id }),
    BudgetModel.exists({ ownerId, projectId: project._id }),
  ]);

  if (hasResource || hasExpense || hasBudget) {
    throw conflict(
      'Cannot delete project while resources, expenses, or budgets reference it. Archive it instead.',
      'PROJECT_IN_USE',
    );
  }

  await ProjectModel.deleteOne({ _id: project._id, ownerId });

  await logActivity({
    ownerId,
    action: 'project.deleted',
    entityType: 'project',
    entityId: project._id,
    description: `Deleted project "${project.name}"`,
  });

  return { deletedId: String(project._id) };
}
