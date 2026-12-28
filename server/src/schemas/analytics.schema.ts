import { z } from 'zod';
import {
  monthKeySchema,
  objectIdSchema,
  providerSchema,
} from './common.schema.js';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const optionalMonthSchema = z.preprocess(emptyToUndefined, monthKeySchema.optional());
const optionalProviderSchema = z.preprocess(emptyToUndefined, providerSchema.optional());
const optionalProjectIdSchema = z.preprocess(emptyToUndefined, objectIdSchema.optional());

export const dashboardSummaryQuerySchema = z.object({
  month: optionalMonthSchema,
  provider: optionalProviderSchema,
  projectId: optionalProjectIdSchema,
});

export const dashboardTrendsQuerySchema = z.object({
  months: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(24).default(6),
  ),
  provider: optionalProviderSchema,
  projectId: optionalProjectIdSchema,
});

export const dashboardProviderBreakdownQuerySchema = z.object({
  month: optionalMonthSchema,
  projectId: optionalProjectIdSchema,
});

export const analyticsSpendingQuerySchema = z.object({
  month: optionalMonthSchema,
  months: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(24).default(6),
  ),
  provider: optionalProviderSchema,
  projectId: optionalProjectIdSchema,
});

export const analyticsForecastQuerySchema = z.object({
  month: optionalMonthSchema,
  provider: optionalProviderSchema,
  projectId: optionalProjectIdSchema,
});

export const analyticsProjectsQuerySchema = z.object({
  month: optionalMonthSchema,
});

export const optimizationRecommendationsQuerySchema = z.object({
  month: optionalMonthSchema,
  lowUtilizationThreshold: z.preprocess(
    emptyToUndefined,
    z.coerce.number().min(1).max(100).default(20),
  ),
});

export const demoResetSchema = z.object({
  confirm: z.literal('RESET_DEMO_DATA'),
});

export type DashboardSummaryQuery = z.infer<typeof dashboardSummaryQuerySchema>;
export type DashboardTrendsQuery = z.infer<typeof dashboardTrendsQuerySchema>;
export type DashboardProviderBreakdownQuery = z.infer<
  typeof dashboardProviderBreakdownQuerySchema
>;
export type AnalyticsSpendingQuery = z.infer<typeof analyticsSpendingQuerySchema>;
export type AnalyticsForecastQuery = z.infer<typeof analyticsForecastQuerySchema>;
export type AnalyticsProjectsQuery = z.infer<typeof analyticsProjectsQuerySchema>;
export type OptimizationRecommendationsQuery = z.infer<
  typeof optimizationRecommendationsQuerySchema
>;
export type DemoResetInput = z.infer<typeof demoResetSchema>;
