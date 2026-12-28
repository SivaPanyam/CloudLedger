import { z } from 'zod';
import { ALERT_SEVERITIES, ALERT_STATUSES } from '../models/constants.js';
import {
  booleanQuerySchema,
  monthKeySchema,
  objectIdSchema,
  paginationQuerySchema,
} from './common.schema.js';

export const listAlertsQuerySchema = paginationQuerySchema.extend({
  status: z.enum([...ALERT_STATUSES, 'all']).optional(),
  activeOnly: booleanQuerySchema.optional(),
  month: monthKeySchema.optional(),
  severity: z.enum(ALERT_SEVERITIES).optional(),
  read: booleanQuerySchema.optional(),
  projectId: objectIdSchema.optional(),
});

export const listActivityQuerySchema = paginationQuerySchema.extend({
  entityType: z.string().trim().max(64).optional(),
});

export type ListAlertsQuery = z.infer<typeof listAlertsQuerySchema>;
export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>;
