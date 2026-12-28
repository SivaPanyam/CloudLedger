import { z } from 'zod';
import { isValidDateString, parseIstDateToUtc } from '../domain/dates.js';
import { EXPENSE_SOURCES } from '../models/constants.js';
import {
  monthKeySchema,
  objectIdSchema,
  paginationQuerySchema,
  providerSchema,
  safePositiveMinorSchema,
} from './common.schema.js';

const ISO_DATETIME_WITH_OFFSET_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i;

const incurredAtSchema = z
  .union([z.date(), z.string().trim().min(1)])
  .transform((val, ctx): Date => {
    if (val instanceof Date) {
      if (Number.isNaN(val.getTime())) {
        ctx.addIssue({ code: 'custom', message: 'Invalid date' });
        return z.NEVER;
      }
      return val;
    }
    if (isValidDateString(val)) {
      return parseIstDateToUtc(val);
    }
    const isoMatch = ISO_DATETIME_WITH_OFFSET_REGEX.exec(val);
    if (!isoMatch || !isValidDateString(val.slice(0, 10))) {
      ctx.addIssue({
        code: 'custom',
        message:
          'incurredAt must be a valid YYYY-MM-DD or ISO-8601 datetime with timezone offset/Z',
      });
      return z.NEVER;
    }
    const parsed = new Date(val);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: 'custom',
        message:
          'incurredAt must be a valid YYYY-MM-DD or ISO-8601 datetime with timezone offset/Z',
      });
      return z.NEVER;
    }
    return parsed;
  });

export const createExpenseSchema = z.object({
  projectId: objectIdSchema,
  resourceId: objectIdSchema.nullable().optional().default(null),
  provider: providerSchema,
  category: z.string().trim().toLowerCase().min(1, 'Category is required').max(64),
  description: z.string().trim().min(1, 'Description is required').max(500),
  amountMinor: safePositiveMinorSchema,
  currency: z.literal('INR').optional(),
  incurredAt: incurredAtSchema,
});

export const updateExpenseSchema = z
  .object({
    projectId: objectIdSchema.optional(),
    resourceId: objectIdSchema.nullable().optional(),
    provider: providerSchema.optional(),
    category: z.string().trim().toLowerCase().min(1).max(64).optional(),
    description: z.string().trim().min(1).max(500).optional(),
    amountMinor: safePositiveMinorSchema.optional(),
    currency: z.literal('INR').optional(),
    incurredAt: incurredAtSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one expense field must be provided',
  });

const expenseFilterFields = {
  month: monthKeySchema.optional(),
  projectId: objectIdSchema.optional(),
  resourceId: objectIdSchema.optional(),
  provider: providerSchema.optional(),
  category: z.string().trim().toLowerCase().max(64).optional(),
  source: z.enum(EXPENSE_SOURCES).optional(),
  search: z.string().trim().max(120).optional(),
};

export const listExpensesQuerySchema = paginationQuerySchema.extend({
  ...expenseFilterFields,
  sortBy: z.enum(['incurredAt', 'amountMinor', 'createdAt']).default('incurredAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const exportExpensesQuerySchema = z.object({
  ...expenseFilterFields,
});

export const expenseSummaryQuerySchema = z.object({
  month: monthKeySchema.optional(),
  projectId: objectIdSchema.optional(),
  provider: providerSchema.optional(),
});

export const commitImportSchema = z.object({
  batchId: objectIdSchema,
  skipDuplicates: z.boolean().default(true),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
export type ListExpensesQuery = z.infer<typeof listExpensesQuerySchema>;
export type ExportExpensesQuery = z.infer<typeof exportExpensesQuerySchema>;
export type ExpenseSummaryQuery = z.infer<typeof expenseSummaryQuerySchema>;
export type CommitImportInput = z.infer<typeof commitImportSchema>;
