import type { Types } from 'mongoose';
import { ActivityLogModel, type ActivityLogDocument } from '../models/activityLog.model.js';
import { buildPaginationMeta, type PaginationMeta } from '../utils/response.js';

const SECRET_KEY_PATTERN =
  /(password|passwordhash|token|secret|authorization|cookie|cl_auth|cl_csrf|apikey|api_key)/i;

function sanitizeMetadata(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_PATTERN.test(k)) {
        continue;
      }
      out[k] = sanitizeMetadata(v, depth + 1);
    }
    return out;
  }
  return value;
}

export interface LogActivityInput {
  ownerId: Types.ObjectId | string;
  action: string;
  entityType: string;
  entityId?: string | Types.ObjectId | null;
  description: string;
  metadata?: Record<string, unknown>;
}

export async function logActivity(input: LogActivityInput): Promise<ActivityLogDocument> {
  const sanitizedMeta =
    input.metadata !== undefined
      ? (sanitizeMetadata(input.metadata) as Record<string, unknown>)
      : {};

  return ActivityLogModel.create({
    ownerId: input.ownerId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ? String(input.entityId) : null,
    description: input.description,
    currency: 'INR',
    metadata: sanitizedMeta,
  });
}

export async function listActivity(
  ownerId: Types.ObjectId | string,
  query: { entityType?: string; page: number; limit: number },
): Promise<{ items: ActivityLogDocument[]; meta: PaginationMeta }> {
  const filter: Record<string, unknown> = { ownerId };
  if (query.entityType && query.entityType.length > 0) {
    filter.entityType = query.entityType;
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    ActivityLogModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    ActivityLogModel.countDocuments(filter),
  ]);

  return {
    items: items as unknown as ActivityLogDocument[],
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}
