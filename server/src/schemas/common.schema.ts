import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { isValidDateString, isValidMonthKey } from '../domain/dates.js';
import { MAX_SINGLE_AMOUNT_MINOR } from '../domain/money.js';
import { CLOUD_PROVIDERS } from '../models/constants.js';

export const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => isValidObjectId(val), { message: 'Invalid ObjectId' });

export const idParamSchema = z.object({
  id: objectIdSchema,
});

export const monthKeySchema = z
  .string()
  .trim()
  .refine((val) => isValidMonthKey(val), {
    message: 'Month must be a valid YYYY-MM key',
  });

export const dateStringSchema = z
  .string()
  .trim()
  .refine((val) => isValidDateString(val), {
    message: 'Date must be a valid YYYY-MM-DD calendar date',
  });

export const providerSchema = z.enum(CLOUD_PROVIDERS);

export const safePositiveMinorSchema = z
  .number()
  .int('Amount must be an integer in minor units (paise)')
  .min(1, 'Amount must be at least 1 paisa')
  .max(MAX_SINGLE_AMOUNT_MINOR, `Amount cannot exceed ${MAX_SINGLE_AMOUNT_MINOR} paise`);

export const safeNonNegativeMinorSchema = z
  .number()
  .int('Amount must be an integer in minor units (paise)')
  .min(0, 'Amount cannot be negative')
  .max(MAX_SINGLE_AMOUNT_MINOR, `Amount cannot exceed ${MAX_SINGLE_AMOUNT_MINOR} paise`);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true');
