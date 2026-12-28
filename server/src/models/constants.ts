export const CLOUD_PROVIDERS = ['aws', 'azure', 'gcp', 'other'] as const;
export type CloudProvider = (typeof CLOUD_PROVIDERS)[number];

export const PROJECT_STATUSES = ['active', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const RESOURCE_STATUSES = ['running', 'stopped', 'idle', 'terminated'] as const;
export type ResourceStatus = (typeof RESOURCE_STATUSES)[number];

export const EXPENSE_SOURCES = ['manual', 'csv', 'demo'] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

export const ALERT_THRESHOLDS = [80, 90, 100] as const;
export type AlertThreshold = (typeof ALERT_THRESHOLDS)[number];

export const ALERT_SEVERITIES = ['warning', 'high', 'critical'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const ALERT_STATUSES = ['open', 'acknowledged', 'resolved'] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export const ALERT_RESOLVED_REASONS = [
  'spend_dropped',
  'budget_increased',
  'budget_archived',
] as const;
export type AlertResolvedReason = (typeof ALERT_RESOLVED_REASONS)[number];

export const IMPORT_BATCH_STATUSES = ['pending', 'committing', 'committed', 'failed'] as const;
export type ImportBatchStatus = (typeof IMPORT_BATCH_STATUSES)[number];

export const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
