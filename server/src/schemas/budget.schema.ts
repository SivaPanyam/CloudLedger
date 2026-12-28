import { z } from 'zod';
import { ALERT_THRESHOLDS } from '../models/constants.js';
import {
  booleanQuerySchema,
  monthKeySchema,
  objectIdSchema,
  paginationQuerySchema,
  providerSchema,
  safePositiveMinorSchema,
} from './common.schema.js';

const thresholdPercentageSchema = z
  .number()
  .int()
  .refine((n): n is 80 | 90 | 100 => (ALERT_THRESHOLDS as readonly number[]).includes(n), {
    message: 'Thresholds must be 80, 90, or 100',
  });

const thresholdArraySchema = z
  .array(thresholdPercentageSchema)
  .min(1, 'At least one alert threshold is required')
  .max(3)
  .transform((arr) => [...new Set(arr)].sort((a, b) => a - b));

export const createBudgetSchema = z.object({
  projectId: objectIdSchema.nullable().optional().default(null),
  provider: providerSchema.nullable().optional().default(null),
  month: monthKeySchema,
  name: z.string().trim().min(1, 'Budget name is required').max(120),
  monthlyLimitMinor: safePositiveMinorSchema,
  currency: z.literal('INR').optional(),
  thresholdPercentages: thresholdArraySchema.optional().default([80, 90, 100]),
});

export const updateBudgetSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    monthlyLimitMinor: safePositiveMinorSchema.optional(),
    currency: z.literal('INR').optional(),
    thresholdPercentages: thresholdArraySchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one budget field must be provided',
  });

export const listBudgetsQuerySchema = paginationQuerySchema.extend({
  month: monthKeySchema.optional(),
  projectId: objectIdSchema.optional(),
  provider: providerSchema.optional(),
  active: booleanQuerySchema.optional(),
});

export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;
export type UpdateBudgetInput = z.infer<typeof updateBudgetSchema>;
export type ListBudgetsQuery = z.infer<typeof listBudgetsQuerySchema>;
