import { z } from 'zod';
import { RESOURCE_STATUSES } from '../models/constants.js';
import {
  objectIdSchema,
  paginationQuerySchema,
  providerSchema,
  safeNonNegativeMinorSchema,
} from './common.schema.js';

const optionalDateTimeSchema = z
  .union([z.date(), z.string().trim().datetime({ offset: true }), z.string().trim().datetime()])
  .transform((val) => (val instanceof Date ? val : new Date(val)))
  .nullable()
  .optional();

const tagsArraySchema = z
  .array(z.string().trim().min(1).max(32))
  .max(10, 'At most 10 tags are allowed');

export const createResourceSchema = z.object({
  projectId: objectIdSchema,
  name: z.string().trim().min(1, 'Resource name is required').max(120),
  resourceType: z.string().trim().toLowerCase().min(1, 'Resource type is required').max(64),
  provider: providerSchema,
  region: z.string().trim().min(1, 'Region is required').max(64),
  externalResourceId: z.string().trim().max(128).nullable().optional().default(null),
  status: z.enum(RESOURCE_STATUSES).optional().default('running'),
  estimatedMonthlyCostMinor: safeNonNegativeMinorSchema,
  currency: z.literal('INR').optional(),
  utilizationPercentage: z.number().min(0).max(100).nullable().optional().default(null),
  utilizationMeasuredAt: optionalDateTimeSchema.default(null),
  tags: tagsArraySchema.optional().default([]),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const updateResourceSchema = z
  .object({
    projectId: objectIdSchema.optional(),
    name: z.string().trim().min(1).max(120).optional(),
    resourceType: z.string().trim().toLowerCase().min(1).max(64).optional(),
    provider: providerSchema.optional(),
    region: z.string().trim().min(1).max(64).optional(),
    externalResourceId: z.string().trim().max(128).nullable().optional(),
    status: z.enum(RESOURCE_STATUSES).optional(),
    estimatedMonthlyCostMinor: safeNonNegativeMinorSchema.optional(),
    currency: z.literal('INR').optional(),
    utilizationPercentage: z.number().min(0).max(100).nullable().optional(),
    utilizationMeasuredAt: optionalDateTimeSchema,
    tags: tagsArraySchema.optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one resource field must be provided',
  });

export const listResourcesQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  provider: providerSchema.optional(),
  status: z.enum([...RESOURCE_STATUSES, 'all']).optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z
    .enum(['name', 'estimatedMonthlyCostMinor', 'createdAt', 'status'])
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateResourceInput = z.infer<typeof createResourceSchema>;
export type UpdateResourceInput = z.infer<typeof updateResourceSchema>;
export type ListResourcesQuery = z.infer<typeof listResourcesQuerySchema>;
