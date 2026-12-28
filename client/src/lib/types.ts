export type CloudProvider = 'aws' | 'azure' | 'gcp' | 'other';
export type ProjectStatus = 'active' | 'archived';
export type ResourceStatus = 'running' | 'stopped' | 'idle' | 'terminated';
export type ExpenseSource = 'manual' | 'csv' | 'demo';
export type AlertThreshold = 80 | 90 | 100;
export type AlertSeverity = 'warning' | 'high' | 'critical';
export type AlertStatus = 'open' | 'acknowledged' | 'resolved';
export type AlertResolvedReason =
  | 'spend_dropped'
  | 'budget_increased'
  | 'budget_archived';

export const CLOUD_PROVIDERS: readonly CloudProvider[] = ['aws', 'azure', 'gcp', 'other'];
export const RESOURCE_STATUSES: readonly ResourceStatus[] = [
  'running',
  'stopped',
  'idle',
  'terminated',
];
export const ALERT_THRESHOLDS: readonly AlertThreshold[] = [80, 90, 100];

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ApiSuccessResponse<T, M = Record<string, unknown>> {
  success: true;
  data: T;
  meta?: M;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorBody;
  requestId?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'user';
  currency: 'INR';
  timezone: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  _id: string;
  ownerId: string;
  name: string;
  normalizedName: string;
  description: string;
  status: ProjectStatus;
  currency: 'INR';
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CloudResource {
  _id: string;
  ownerId: string;
  projectId: string;
  name: string;
  resourceType: string;
  provider: CloudProvider;
  region: string;
  externalResourceId: string | null;
  status: ResourceStatus;
  estimatedMonthlyCostMinor: number;
  currency: 'INR';
  utilizationPercentage: number | null;
  utilizationMeasuredAt: string | null;
  tags: string[];
  notes: string;
  terminatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Expense {
  _id: string;
  ownerId: string;
  projectId: string;
  resourceId: string | null;
  provider: CloudProvider;
  category: string;
  description: string;
  amountMinor: number;
  currency: 'INR';
  incurredAt: string;
  billingMonth: string;
  source: ExpenseSource;
  importBatchId: string | null;
  dedupHash: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseSummary {
  month: string;
  currency: 'INR';
  totalMinor: number;
  count: number;
  byProvider: Array<{ provider: CloudProvider; totalMinor: number; count: number }>;
  byCategory: Array<{ category: string; totalMinor: number; count: number }>;
  byProject: Array<{
    projectId: string;
    projectName: string;
    totalMinor: number;
    count: number;
  }>;
}

export interface StagedImportRow {
  rowNumber: number;
  date: string;
  provider: CloudProvider;
  projectId: string;
  projectName: string;
  category: string;
  description: string;
  amountMinor: number;
  currency: 'INR';
  incurredAt: string;
  billingMonth: string;
  dedupHash: string;
  isDuplicate: boolean;
  duplicateSource: 'csv' | 'db' | null;
}

export interface ImportRowError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface ImportPreviewResult {
  batchId: string;
  filename: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  previewRows: StagedImportRow[];
  errors: ImportRowError[];
  expiresAt: string;
}

export interface ImportCommitResult {
  batchId: string;
  status: 'committed';
  insertedCount: number;
  skippedDuplicates: number;
  affectedMonths: string[];
}

export type ForecastBasis = 'run_rate' | 'closed_month' | 'future_month' | 'invalid';

export interface MonthEndForecast {
  mtdActualMinor: number;
  projectedMonthEndMinor: number | null;
  elapsedDays: number;
  daysInMonth: number;
  elapsedFraction: number;
  dailyAverageMinor: number | null;
  remainingBudgetMinor: number | null;
  forecastOverspendMinor: number | null;
  basis: ForecastBasis;
  assumptions: string;
}

export interface Budget {
  id: string;
  ownerId: string;
  projectId: string | null;
  projectName: string | null;
  provider: CloudProvider | null;
  month: string;
  name: string;
  monthlyLimitMinor: number;
  currency: 'INR';
  thresholdPercentages: number[];
  active: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  actualSpendMinor: number;
  utilizationPct: number;
  crossedThresholds: number[];
  uncrossedThresholds: number[];
  remainingMinor: number;
  isExceeded: boolean;
  highestSeverity: 'none' | AlertSeverity;
  forecast: MonthEndForecast;
}

export interface AlertItem {
  _id: string;
  ownerId: string;
  budgetId: string;
  projectId: string | null;
  provider: CloudProvider | null;
  month: string;
  threshold: AlertThreshold;
  severity: AlertSeverity;
  title: string;
  message: string;
  status: AlertStatus;
  read: boolean;
  currency: 'INR';
  monthlyLimitMinor: number;
  actualSpendAtTriggerMinor: number;
  actualSpendLatestMinor: number;
  triggeredAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resolvedReason: AlertResolvedReason | null;
  reopenedCount: number;
  createdAt: string;
  updatedAt: string;
}

export type AlertsMeta = PaginationMeta & {
  unreadCount: number;
};

export interface ActivityLogItem {
  _id: string;
  ownerId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  description: string;
  currency: 'INR';
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export type OptimizationRuleCode =
  | 'IDLE_RESOURCE'
  | 'LOW_UTILIZATION'
  | 'EXPENSIVE_STOPPED'
  | 'PROJECT_CONCENTRATION';

export type OptimizationSeverity = 'high' | 'medium' | 'low';

export interface OptimizationRecommendationItem {
  rule: OptimizationRuleCode;
  category: 'cost_savings' | 'governance';
  severity: OptimizationSeverity;
  targetType: 'resource' | 'project';
  targetId: string;
  targetName: string;
  projectId: string;
  provider?: CloudProvider;
  potentialMonthlySavingsMinor: number;
  savingsUpperBoundPct: number;
  title: string;
  rationale: string;
  recommendedAction: string;
}

export interface OptimizationRecommendationsResponse {
  month: string;
  currency: 'INR';
  lowUtilizationThreshold: number;
  items: OptimizationRecommendationItem[];
  totalPotentialMonthlySavingsMinor: number;
  savingsEligibleCount: number;
  concentrationRiskCount: number;
  methodology: string;
}

export interface DashboardSummary {
  month: string;
  currency: 'INR';
  actualSpend: {
    mtdTotalMinor: number;
    previousMonthTotalMinor: number;
    momDeltaPct: number | null;
    expenseCount: number;
    hasExpenses: boolean;
    forecast: MonthEndForecast;
  };
  estimatedResources: {
    activeResourceCount: number;
    runningCount: number;
    idleCount: number;
    stoppedCount: number;
    terminatedCount: number;
    totalMonthlyEstimatedMinor: number;
    topExpensiveResources: Array<{
      id: string;
      name: string;
      provider: CloudProvider;
      resourceType: string;
      region: string;
      status: ResourceStatus;
      projectId: string;
      projectName: string;
      estimatedMonthlyCostMinor: number;
      utilizationPercentage: number | null;
    }>;
  };
  budgets: {
    count: number;
    totalLimitMinor: number;
    totalActualSpendMinor: number;
    overallUtilizationPct: number | null;
    riskSummary: {
      healthy: number;
      warning: number;
      high: number;
      exceeded: number;
    };
  };
  optimization: {
    totalPotentialMonthlySavingsMinor: number;
    savingsEligibleCount: number;
    concentrationRiskCount: number;
    topRecommendations: OptimizationRecommendationItem[];
  };
  alerts: {
    unreadCount: number;
    activeCount: number;
  };
  recentActivity: ActivityLogItem[];
  byProvider: Array<{ provider: CloudProvider; totalMinor: number; count: number }>;
  byCategory: Array<{ category: string; totalMinor: number; count: number }>;
  byProject: Array<{
    projectId: string;
    projectName: string;
    totalMinor: number;
    count: number;
  }>;
  dailyTrend: Array<{ date: string; totalMinor: number; count: number }>;
}

export interface DashboardTrends {
  months: number;
  currency: 'INR';
  items: Array<{
    month: string;
    actualSpendMinor: number;
    expenseCount: number;
    budgetLimitMinor: number | null;
    utilizationPct: number | null;
  }>;
}

export interface DashboardProviderBreakdown {
  month: string;
  currency: 'INR';
  items: Array<{
    provider: CloudProvider;
    actualSpendMinor: number;
    expenseCount: number;
    estimatedMonthlyResourceCostMinor: number;
    activeResourceCount: number;
    terminatedResourceCount: number;
  }>;
  totals: {
    actualSpendMinor: number;
    estimatedMonthlyResourceCostMinor: number;
    expenseCount: number;
    activeResourceCount: number;
    terminatedResourceCount: number;
  };
}

export interface AnalyticsSpending {
  month: string;
  months: number;
  currency: 'INR';
  dailySpend: Array<{ date: string; totalMinor: number; count: number }>;
  monthlySpend: Array<{ month: string; totalMinor: number; count: number }>;
  byCategory: Array<{
    category: string;
    totalMinor: number;
    count: number;
    sharePct: number;
  }>;
  byProvider: Array<{
    provider: CloudProvider;
    totalMinor: number;
    count: number;
    sharePct: number;
  }>;
  comparison: {
    currentMonth: string;
    currentMonthTotalMinor: number;
    previousMonth: string;
    previousMonthTotalMinor: number;
    deltaMinor: number;
    momDeltaPct: number | null;
  };
}

export interface AnalyticsForecast extends MonthEndForecast {
  month: string;
  currency: 'INR';
  budgetLimitMinor: number | null;
}

export interface AnalyticsProjects {
  month: string;
  currency: 'INR';
  items: Array<{
    projectId: string;
    name: string;
    status: ProjectStatus;
    actualSpendMinor: number;
    expenseCount: number;
    estimatedMonthlyResourceCostMinor: number;
    resourceCount: number;
    budgetLimitMinor: number | null;
    utilizationPct: number | null;
  }>;
}

export interface DemoResetSummary {
  ownerId: string;
  currentMonth: string;
  projectsCount: number;
  resourcesCount: number;
  expensesCount: number;
  budgetsCount: number;
  alertsCount: number;
}
