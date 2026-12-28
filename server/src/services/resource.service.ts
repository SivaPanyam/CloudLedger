import type { Types } from 'mongoose';
import {
  CloudResourceModel,
  type CloudResourceDocument,
} from '../models/cloudResource.model.js';
import { ExpenseModel } from '../models/expense.model.js';
import type {
  CreateResourceInput,
  ListResourcesQuery,
  UpdateResourceInput,
} from '../schemas/resource.schema.js';
import { conflict, notFound } from '../utils/errors.js';
import { escapeRegex } from '../utils/regex.js';
import { buildPaginationMeta, type PaginationMeta } from '../utils/response.js';
import { logActivity } from './activity.service.js';
import { assertProjectExistsAndActive } from './project.service.js';

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: number }).code === 11000
  );
}

export async function createResource(
  ownerId: Types.ObjectId | string,
  input: CreateResourceInput,
): Promise<CloudResourceDocument> {
  await assertProjectExistsAndActive(ownerId, input.projectId);

  const normalizedExternalId =
    typeof input.externalResourceId === 'string' &&
    input.externalResourceId.trim().length > 0
      ? input.externalResourceId.trim()
      : null;

  try {
    const resource = await CloudResourceModel.create({
      ownerId,
      projectId: input.projectId,
      name: input.name,
      resourceType: input.resourceType,
      provider: input.provider,
      region: input.region,
      externalResourceId: normalizedExternalId,
      status: input.status ?? 'running',
      estimatedMonthlyCostMinor: input.estimatedMonthlyCostMinor,
      currency: 'INR',
      utilizationPercentage: input.utilizationPercentage ?? null,
      utilizationMeasuredAt: input.utilizationMeasuredAt ?? null,
      tags: input.tags ?? [],
      notes: input.notes ?? '',
      terminatedAt: input.status === 'terminated' ? new Date() : null,
    });

    await logActivity({
      ownerId,
      action: 'resource.created',
      entityType: 'resource',
      entityId: resource._id,
      description: `Created ${resource.provider.toUpperCase()} resource "${resource.name}"`,
      metadata: {
        provider: resource.provider,
        resourceType: resource.resourceType,
        projectId: String(resource.projectId),
      },
    });

    return resource;
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw conflict(
        'A resource with this externalResourceId already exists',
        'DUPLICATE_EXTERNAL_RESOURCE_ID',
      );
    }
    throw err;
  }
}

export async function listResources(
  ownerId: Types.ObjectId | string,
  query: ListResourcesQuery,
): Promise<{ items: CloudResourceDocument[]; meta: PaginationMeta }> {
  const filter: Record<string, unknown> = { ownerId };
  if (query.projectId) {
    filter.projectId = query.projectId;
  }
  if (query.provider) {
    filter.provider = query.provider;
  }
  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }
  if (query.search && query.search.length > 0) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [
      { name: rx },
      { resourceType: rx },
      { region: rx },
      { externalResourceId: rx },
      { tags: rx },
    ];
  }

  const dir = query.sortOrder === 'asc' ? 1 : -1;
  const sort: Record<string, 1 | -1> = { [query.sortBy]: dir, _id: -1 };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    CloudResourceModel.find(filter).sort(sort).skip(skip).limit(query.limit).lean(),
    CloudResourceModel.countDocuments(filter),
  ]);

  return {
    items: items as unknown as CloudResourceDocument[],
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getResourceById(
  ownerId: Types.ObjectId | string,
  resourceId: string,
): Promise<CloudResourceDocument> {
  const resource = await CloudResourceModel.findOne({ _id: resourceId, ownerId }).lean();
  if (!resource) {
    throw notFound('Cloud resource not found', 'RESOURCE_NOT_FOUND');
  }
  return resource as unknown as CloudResourceDocument;
}

export async function updateResource(
  ownerId: Types.ObjectId | string,
  resourceId: string,
  input: UpdateResourceInput,
): Promise<CloudResourceDocument> {
  const resource = await CloudResourceModel.findOne({ _id: resourceId, ownerId });
  if (!resource) {
    throw notFound('Cloud resource not found', 'RESOURCE_NOT_FOUND');
  }

  if (
    input.projectId !== undefined &&
    input.projectId !== String(resource.projectId)
  ) {
    const hasExpenses = await ExpenseModel.exists({
      ownerId,
      resourceId: resource._id,
    });
    if (hasExpenses) {
      throw conflict(
        'Cannot change projectId while expenses reference this resource',
        'RESOURCE_REFERENCED_BY_EXPENSES',
      );
    }
    await assertProjectExistsAndActive(ownerId, input.projectId);
    resource.projectId = input.projectId as unknown as Types.ObjectId;
  }

  if (input.name !== undefined) resource.name = input.name;
  if (input.resourceType !== undefined) resource.resourceType = input.resourceType;
  if (input.provider !== undefined) resource.provider = input.provider;
  if (input.region !== undefined) resource.region = input.region;
  if (input.externalResourceId !== undefined) {
    const trimmed =
      typeof input.externalResourceId === 'string'
        ? input.externalResourceId.trim()
        : '';
    resource.externalResourceId = trimmed.length > 0 ? trimmed : null;
  }
  if (input.estimatedMonthlyCostMinor !== undefined) {
    resource.estimatedMonthlyCostMinor = input.estimatedMonthlyCostMinor;
  }
  if (input.utilizationPercentage !== undefined) {
    resource.utilizationPercentage = input.utilizationPercentage;
  }
  if (input.utilizationMeasuredAt !== undefined) {
    resource.utilizationMeasuredAt = input.utilizationMeasuredAt;
  }
  if (input.tags !== undefined) resource.tags = input.tags;
  if (input.notes !== undefined) resource.notes = input.notes;

  if (input.status !== undefined) {
    if (input.status === 'terminated' && resource.status !== 'terminated') {
      resource.terminatedAt = new Date();
    } else if (input.status !== 'terminated' && resource.status === 'terminated') {
      resource.terminatedAt = null;
    }
    resource.status = input.status;
  }

  try {
    await resource.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw conflict(
        'A resource with this externalResourceId already exists',
        'DUPLICATE_EXTERNAL_RESOURCE_ID',
      );
    }
    throw err;
  }

  await logActivity({
    ownerId,
    action: 'resource.updated',
    entityType: 'resource',
    entityId: resource._id,
    description: `Updated resource "${resource.name}"`,
    metadata: { updatedFields: Object.keys(input) },
  });

  return resource;
}

export async function deleteResource(
  ownerId: Types.ObjectId | string,
  resourceId: string,
): Promise<{ deletedId: string }> {
  const resource = await CloudResourceModel.findOne({ _id: resourceId, ownerId });
  if (!resource) {
    throw notFound('Cloud resource not found', 'RESOURCE_NOT_FOUND');
  }

  const hasExpenses = await ExpenseModel.exists({
    ownerId,
    resourceId: resource._id,
  });
  if (hasExpenses) {
    throw conflict(
      'Cannot delete resource while expenses reference it',
      'RESOURCE_REFERENCED_BY_EXPENSES',
    );
  }

  await CloudResourceModel.deleteOne({ _id: resource._id, ownerId });

  await logActivity({
    ownerId,
    action: 'resource.deleted',
    entityType: 'resource',
    entityId: resource._id,
    description: `Deleted resource "${resource.name}"`,
  });

  return { deletedId: String(resource._id) };
}
