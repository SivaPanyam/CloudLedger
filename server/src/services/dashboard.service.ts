import mongoose, { type Types } from 'mongoose';
import { evaluateBudgetThresholds } from '../domain/budget.js';
import {
  REPORTING_TIMEZONE,
  enumerateIstDatesInMonth,
  getIstMonthKey,
  getPreviousMonthKey,
  getRecentMonthKeys,
} from '../domain/dates.js';
import { calculateMonthEndForecast } from '../domain/forecast.js';
import { halfUpDivideBigInt } from '../domain/money.js';
import { ActivityLogModel } from '../models/activityLog.model.js';
import { AlertModel } from '../models/alert.model.js';
import { BudgetModel } from '../models/budget.model.js';
import { CloudResourceModel } from '../models/cloudResource.model.js';
import { CLOUD_PROVIDERS, type CloudProvider } from '../models/constants.js';
import { ExpenseModel } from '../models/expense.model.js';
import { ProjectModel } from '../models/project.model.js';
import { getOptimizationRecommendations } from './optimization.service.js';

interface ScopeFilter {
  provider?: CloudProvider;
  projectId?: string;
}

function toObjectId(id: Types.ObjectId | string): Types.ObjectId {
  return typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
}

function computePct(numerator: number, denominator: number): number {
  if (denominator <= 0 || numerator <= 0) return 0;
  const bps = halfUpDivideBigInt(
    BigInt(numerator) * 10_000n,
    BigInt(denominator),
  );
  return Number(bps) / 100;
}

function computeMomDeltaPct(
  currentMinor: number,
  previousMinor: number,
): number | null {
  if (previousMinor <= 0) {
    return null;
  }
  const diffBig = BigInt(currentMinor) - BigInt(previousMinor);
  const bps = halfUpDivideBigInt(diffBig * 10_000n, BigInt(previousMinor));
  return Number(bps) / 100;
}

function buildExpenseMatch(
  ownerId: Types.ObjectId,
  billingMonth: string | { $in: string[] },
  filter: ScopeFilter,
): Record<string, unknown> {
  const match: Record<string, unknown> = {
    ownerId,
    billingMonth,
  };
  if (filter.provider) {
    match.provider = filter.provider;
  }
  if (filter.projectId) {
    match.projectId = toObjectId(filter.projectId);
  }
  return match;
}

function buildResourceMatch(
  ownerId: Types.ObjectId,
  filter: ScopeFilter,
): Record<string, unknown> {
  const match: Record<string, unknown> = { ownerId };
  if (filter.provider) {
    match.provider = filter.provider;
  }
  if (filter.projectId) {
    match.projectId = toObjectId(filter.projectId);
  }
  return match;
}

interface LeanBudget {
  projectId: Types.ObjectId | null;
  provider: CloudProvider | null;
  month: string;
  monthlyLimitMinor: number;
  thresholdPercentages: number[];
}

function filterBudgetsForScope<T extends Pick<LeanBudget, 'projectId' | 'provider'>>(
  budgets: readonly T[],
  filter: ScopeFilter,
): T[] {
  return budgets.filter((b) => {
    if (filter.projectId && String(b.projectId ?? '') !== filter.projectId) {
      return false;
    }
    if (filter.provider && b.provider !== filter.provider) {
      return false;
    }
    return true;
  });
}

function resolveScopedBudgetLimitMinor(
  budgets: readonly Pick<LeanBudget, 'projectId' | 'provider' | 'monthlyLimitMinor'>[],
  filter: ScopeFilter,
): number | null {
  if (budgets.length === 0) return null;

  if (filter.projectId && filter.provider) {
    const exact = budgets.filter(
      (b) =>
        String(b.projectId ?? '') === filter.projectId &&
        b.provider === filter.provider,
    );
    if (exact.length > 0) {
      return exact.reduce((acc, b) => acc + b.monthlyLimitMinor, 0);
    }
    return null;
  }

  if (filter.projectId) {
    const projectOnly = budgets.filter(
      (b) => String(b.projectId ?? '') === filter.projectId && b.provider === null,
    );
    if (projectOnly.length > 0) {
      return projectOnly.reduce((acc, b) => acc + b.monthlyLimitMinor, 0);
    }
    const anyForProject = budgets.filter(
      (b) => String(b.projectId ?? '') === filter.projectId,
    );
    return anyForProject.length > 0
      ? anyForProject.reduce((acc, b) => acc + b.monthlyLimitMinor, 0)
      : null;
  }

  if (filter.provider) {
    const providerGlobal = budgets.filter(
      (b) => b.projectId === null && b.provider === filter.provider,
    );
    if (providerGlobal.length > 0) {
      return providerGlobal.reduce((acc, b) => acc + b.monthlyLimitMinor, 0);
    }
    const anyForProvider = budgets.filter((b) => b.provider === filter.provider);
    return anyForProvider.length > 0
      ? anyForProvider.reduce((acc, b) => acc + b.monthlyLimitMinor, 0)
      : null;
  }

  // Unfiltered: prefer global budget (projectId: null, provider: null) to avoid double-counting sub-budgets
  const globalBudgets = budgets.filter(
    (b) => b.projectId === null && b.provider === null,
  );
  if (globalBudgets.length > 0) {
    return globalBudgets.reduce((acc, b) => acc + b.monthlyLimitMinor, 0);
  }

  return budgets.reduce((acc, b) => acc + b.monthlyLimitMinor, 0);
}

export async function getDashboardSummary(
  ownerId: Types.ObjectId | string,
  options: {
    month?: string;
    provider?: CloudProvider;
    projectId?: string;
    now?: Date;
  } = {},
) {
  const now = options.now ?? new Date();
  const month = options.month ?? getIstMonthKey(now);
  const previousMonth = getPreviousMonthKey(month);
  const ownerObjectId = toObjectId(ownerId);
  const scopeFilter: ScopeFilter = {
    provider: options.provider,
    projectId: options.projectId,
  };

  const currentMatch = buildExpenseMatch(ownerObjectId, month, scopeFilter);
  const prevMatch = buildExpenseMatch(ownerObjectId, previousMonth, scopeFilter);
  const resourceMatch = buildResourceMatch(ownerObjectId, scopeFilter);

  const [
    expenseFacetArr,
    prevAggArr,
    allMonthBuckets,
    resourceStatusAgg,
    topExpensiveResourcesRaw,
    activeBudgets,
    unreadAlertsCount,
    activeAlertsCount,
    recentActivity,
    optimizationResult,
    projects,
  ] = await Promise.all([
    ExpenseModel.aggregate<{
      totals: Array<{ totalMinor: number; count: number }>;
      byProvider: Array<{ _id: CloudProvider; totalMinor: number; count: number }>;
      byCategory: Array<{ _id: string; totalMinor: number; count: number }>;
      byProject: Array<{ _id: Types.ObjectId; totalMinor: number; count: number }>;
      daily: Array<{ _id: string; totalMinor: number; count: number }>;
    }>([
      { $match: currentMatch },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
          ],
          byProvider: [
            {
              $group: {
                _id: '$provider',
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
            { $sort: { totalMinor: -1 } },
          ],
          byCategory: [
            {
              $group: {
                _id: '$category',
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
            { $sort: { totalMinor: -1 } },
          ],
          byProject: [
            {
              $group: {
                _id: '$projectId',
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
            { $sort: { totalMinor: -1 } },
          ],
          daily: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$incurredAt',
                    timezone: REPORTING_TIMEZONE,
                  },
                },
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]),
    ExpenseModel.aggregate<{ totalMinor: number }>([
      { $match: prevMatch },
      { $group: { _id: null, totalMinor: { $sum: '$amountMinor' } } },
    ]),
    ExpenseModel.aggregate<{
      _id: { projectId: Types.ObjectId; provider: CloudProvider };
      totalMinor: number;
    }>([
      { $match: { ownerId: ownerObjectId, billingMonth: month } },
      {
        $group: {
          _id: { projectId: '$projectId', provider: '$provider' },
          totalMinor: { $sum: '$amountMinor' },
        },
      },
    ]),
    CloudResourceModel.aggregate<{
      _id: string;
      count: number;
      totalEstimatedMinor: number;
    }>([
      { $match: resourceMatch },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalEstimatedMinor: { $sum: '$estimatedMonthlyCostMinor' },
        },
      },
    ]),
    CloudResourceModel.find({
      ...resourceMatch,
      status: { $ne: 'terminated' },
    })
      .sort({ estimatedMonthlyCostMinor: -1, _id: 1 })
      .limit(5)
      .lean(),
    BudgetModel.find({
      ownerId: ownerObjectId,
      active: true,
      month,
    }).lean(),
    AlertModel.countDocuments({
      ownerId: ownerObjectId,
      read: false,
      status: { $in: ['open', 'acknowledged'] },
    }),
    AlertModel.countDocuments({
      ownerId: ownerObjectId,
      status: { $in: ['open', 'acknowledged'] },
    }),
    ActivityLogModel.find({ ownerId: ownerObjectId })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
    getOptimizationRecommendations(ownerId, { month, now }),
    ProjectModel.find({ ownerId: ownerObjectId })
      .select('_id name')
      .lean(),
  ]);

  const projectNameMap = new Map(
    projects.map((p) => [String(p._id), p.name]),
  );

  // Actual Spend (strictly from Expense)
  const facet = expenseFacetArr[0];
  const mtdTotalMinor = facet?.totals[0]?.totalMinor ?? 0;
  const expenseCount = facet?.totals[0]?.count ?? 0;
  const previousMonthTotalMinor = prevAggArr[0]?.totalMinor ?? 0;
  const momDeltaPct = computeMomDeltaPct(mtdTotalMinor, previousMonthTotalMinor);

  // Scoped budgets & risk summary
  const scopedBudgets = filterBudgetsForScope(activeBudgets, scopeFilter);
  const riskSummary = { healthy: 0, warning: 0, high: 0, exceeded: 0 };
  let budgetsTotalLimitMinor = 0;
  let budgetsTotalActualSpendMinor = 0;

  for (const budget of scopedBudgets) {
    const bProjId = budget.projectId ? String(budget.projectId) : null;
    let budgetActualMinor = 0;
    for (const bucket of allMonthBuckets) {
      if (bProjId !== null && String(bucket._id.projectId) !== bProjId) continue;
      if (budget.provider !== null && bucket._id.provider !== budget.provider) continue;
      budgetActualMinor += bucket.totalMinor;
    }

    budgetsTotalLimitMinor += budget.monthlyLimitMinor;
    budgetsTotalActualSpendMinor += budgetActualMinor;

    const evalResult = evaluateBudgetThresholds(
      budgetActualMinor,
      budget.monthlyLimitMinor,
      budget.thresholdPercentages,
    );
    if (evalResult.highestSeverity === 'critical') {
      riskSummary.exceeded += 1;
    } else if (evalResult.highestSeverity === 'high') {
      riskSummary.high += 1;
    } else if (evalResult.highestSeverity === 'warning') {
      riskSummary.warning += 1;
    } else {
      riskSummary.healthy += 1;
    }
  }

  const scopedBudgetLimitForForecast = resolveScopedBudgetLimitMinor(
    activeBudgets,
    scopeFilter,
  );
  const forecast = calculateMonthEndForecast({
    mtdActualMinor: mtdTotalMinor,
    monthKey: month,
    now,
    monthlyLimitMinor: scopedBudgetLimitForForecast,
  });

  // Estimated Resources (strictly from non-terminated CloudResource)
  let runningCount = 0;
  let idleCount = 0;
  let stoppedCount = 0;
  let terminatedCount = 0;
  let totalMonthlyEstimatedMinor = 0;

  for (const row of resourceStatusAgg) {
    if (row._id === 'running') {
      runningCount = row.count;
      totalMonthlyEstimatedMinor += row.totalEstimatedMinor;
    } else if (row._id === 'idle') {
      idleCount = row.count;
      totalMonthlyEstimatedMinor += row.totalEstimatedMinor;
    } else if (row._id === 'stopped') {
      stoppedCount = row.count;
      totalMonthlyEstimatedMinor += row.totalEstimatedMinor;
    } else if (row._id === 'terminated') {
      terminatedCount = row.count;
    }
  }

  const activeResourceCount = runningCount + idleCount + stoppedCount;

  // Daily trend zero-filled for every IST day in month
  const dailyMap = new Map(
    (facet?.daily ?? []).map((d) => [d._id, { totalMinor: d.totalMinor, count: d.count }]),
  );
  const dailyTrend = enumerateIstDatesInMonth(month).map((date) => {
    const entry = dailyMap.get(date);
    return {
      date,
      totalMinor: entry?.totalMinor ?? 0,
      count: entry?.count ?? 0,
    };
  });

  return {
    month,
    currency: 'INR' as const,
    actualSpend: {
      mtdTotalMinor,
      previousMonthTotalMinor,
      momDeltaPct,
      expenseCount,
      hasExpenses: expenseCount > 0,
      forecast,
    },
    estimatedResources: {
      activeResourceCount,
      runningCount,
      idleCount,
      stoppedCount,
      terminatedCount,
      totalMonthlyEstimatedMinor,
      topExpensiveResources: topExpensiveResourcesRaw.map((r) => ({
        id: String(r._id),
        name: r.name,
        provider: r.provider,
        resourceType: r.resourceType,
        region: r.region,
        status: r.status,
        projectId: String(r.projectId),
        projectName: projectNameMap.get(String(r.projectId)) ?? 'Unknown Project',
        estimatedMonthlyCostMinor: r.estimatedMonthlyCostMinor,
        utilizationPercentage: r.utilizationPercentage ?? null,
      })),
    },
    budgets: {
      count: scopedBudgets.length,
      totalLimitMinor: budgetsTotalLimitMinor,
      totalActualSpendMinor: budgetsTotalActualSpendMinor,
      overallUtilizationPct: computePct(
        budgetsTotalActualSpendMinor,
        budgetsTotalLimitMinor,
      ),
      riskSummary,
    },
    optimization: {
      totalPotentialMonthlySavingsMinor:
        optimizationResult.totalPotentialMonthlySavingsMinor,
      savingsEligibleCount: optimizationResult.savingsEligibleCount,
      concentrationRiskCount: optimizationResult.concentrationRiskCount,
      topRecommendations: optimizationResult.items.slice(0, 3),
    },
    alerts: {
      unreadCount: unreadAlertsCount,
      activeCount: activeAlertsCount,
    },
    recentActivity,
    byProvider: (facet?.byProvider ?? []).map((p) => ({
      provider: p._id,
      totalMinor: p.totalMinor,
      count: p.count,
    })),
    byCategory: (facet?.byCategory ?? []).map((c) => ({
      category: c._id,
      totalMinor: c.totalMinor,
      count: c.count,
    })),
    byProject: (facet?.byProject ?? []).map((p) => ({
      projectId: String(p._id),
      projectName: projectNameMap.get(String(p._id)) ?? 'Unknown Project',
      totalMinor: p.totalMinor,
      count: p.count,
    })),
    dailyTrend,
  };
}

export async function getDashboardTrends(
  ownerId: Types.ObjectId | string,
  options: {
    months?: number;
    provider?: CloudProvider;
    projectId?: string;
    now?: Date;
  } = {},
) {
  const now = options.now ?? new Date();
  const monthsCount = options.months ?? 6;
  const endMonth = getIstMonthKey(now);
  const monthKeys = getRecentMonthKeys(endMonth, monthsCount);
  const ownerObjectId = toObjectId(ownerId);
  const scopeFilter: ScopeFilter = {
    provider: options.provider,
    projectId: options.projectId,
  };

  const expenseMatch = buildExpenseMatch(
    ownerObjectId,
    { $in: monthKeys },
    scopeFilter,
  );

  const [expenseAgg, budgets] = await Promise.all([
    ExpenseModel.aggregate<{
      _id: string;
      actualSpendMinor: number;
      expenseCount: number;
    }>([
      { $match: expenseMatch },
      {
        $group: {
          _id: '$billingMonth',
          actualSpendMinor: { $sum: '$amountMinor' },
          expenseCount: { $sum: 1 },
        },
      },
    ]),
    BudgetModel.find({
      ownerId: ownerObjectId,
      active: true,
      month: { $in: monthKeys },
    })
      .select('month projectId provider monthlyLimitMinor')
      .lean(),
  ]);

  const spendByMonth = new Map(
    expenseAgg.map((e) => [
      e._id,
      { actualSpendMinor: e.actualSpendMinor, expenseCount: e.expenseCount },
    ]),
  );

  const budgetsByMonth = new Map<string, typeof budgets>();
  for (const b of budgets) {
    const list = budgetsByMonth.get(b.month) ?? [];
    list.push(b);
    budgetsByMonth.set(b.month, list);
  }

  const items = monthKeys.map((month) => {
    const spend = spendByMonth.get(month);
    const actualSpendMinor = spend?.actualSpendMinor ?? 0;
    const expenseCount = spend?.expenseCount ?? 0;
    const monthBudgets = budgetsByMonth.get(month) ?? [];
    const budgetLimitMinor = resolveScopedBudgetLimitMinor(
      monthBudgets,
      scopeFilter,
    );
    const utilizationPct =
      budgetLimitMinor !== null && budgetLimitMinor > 0
        ? computePct(actualSpendMinor, budgetLimitMinor)
        : null;

    return {
      month,
      actualSpendMinor,
      expenseCount,
      budgetLimitMinor,
      utilizationPct,
    };
  });

  return {
    months: monthKeys.length,
    currency: 'INR' as const,
    items,
  };
}

export async function getDashboardProviderBreakdown(
  ownerId: Types.ObjectId | string,
  options: {
    month?: string;
    projectId?: string;
    now?: Date;
  } = {},
) {
  const now = options.now ?? new Date();
  const month = options.month ?? getIstMonthKey(now);
  const ownerObjectId = toObjectId(ownerId);
  const scopeFilter: ScopeFilter = { projectId: options.projectId };

  const expenseMatch = buildExpenseMatch(ownerObjectId, month, scopeFilter);
  const resourceMatch = buildResourceMatch(ownerObjectId, scopeFilter);

  const [expenseAgg, resourceAgg] = await Promise.all([
    ExpenseModel.aggregate<{
      _id: CloudProvider;
      actualSpendMinor: number;
      expenseCount: number;
    }>([
      { $match: expenseMatch },
      {
        $group: {
          _id: '$provider',
          actualSpendMinor: { $sum: '$amountMinor' },
          expenseCount: { $sum: 1 },
        },
      },
    ]),
    CloudResourceModel.aggregate<{
      _id: { provider: CloudProvider; isTerminated: boolean };
      estimatedMinor: number;
      count: number;
    }>([
      { $match: resourceMatch },
      {
        $group: {
          _id: {
            provider: '$provider',
            isTerminated: { $eq: ['$status', 'terminated'] },
          },
          estimatedMinor: { $sum: '$estimatedMonthlyCostMinor' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const expenseMap = new Map(expenseAgg.map((e) => [e._id, e]));
  const activeResourceMap = new Map<
    CloudProvider,
    { estimatedMinor: number; count: number }
  >();
  const terminatedResourceMap = new Map<CloudProvider, number>();

  for (const r of resourceAgg) {
    if (r._id.isTerminated) {
      terminatedResourceMap.set(r._id.provider, r.count);
    } else {
      activeResourceMap.set(r._id.provider, {
        estimatedMinor: r.estimatedMinor,
        count: r.count,
      });
    }
  }

  let totalActualSpendMinor = 0;
  let totalEstimatedMonthlyResourceCostMinor = 0;
  let totalExpenseCount = 0;
  let totalActiveResourceCount = 0;
  let totalTerminatedResourceCount = 0;

  const items = CLOUD_PROVIDERS.map((provider) => {
    const exp = expenseMap.get(provider);
    const activeRes = activeResourceMap.get(provider);
    const terminatedCount = terminatedResourceMap.get(provider) ?? 0;

    const actualSpendMinor = exp?.actualSpendMinor ?? 0;
    const expenseCount = exp?.expenseCount ?? 0;
    const estimatedMonthlyResourceCostMinor = activeRes?.estimatedMinor ?? 0;
    const activeResourceCount = activeRes?.count ?? 0;

    totalActualSpendMinor += actualSpendMinor;
    totalEstimatedMonthlyResourceCostMinor += estimatedMonthlyResourceCostMinor;
    totalExpenseCount += expenseCount;
    totalActiveResourceCount += activeResourceCount;
    totalTerminatedResourceCount += terminatedCount;

    return {
      provider,
      actualSpendMinor,
      expenseCount,
      estimatedMonthlyResourceCostMinor,
      activeResourceCount,
      terminatedResourceCount: terminatedCount,
    };
  });

  return {
    month,
    currency: 'INR' as const,
    items,
    totals: {
      actualSpendMinor: totalActualSpendMinor,
      estimatedMonthlyResourceCostMinor: totalEstimatedMonthlyResourceCostMinor,
      expenseCount: totalExpenseCount,
      activeResourceCount: totalActiveResourceCount,
      terminatedResourceCount: totalTerminatedResourceCount,
    },
  };
}

export async function getAnalyticsSpending(
  ownerId: Types.ObjectId | string,
  options: {
    month?: string;
    months?: number;
    provider?: CloudProvider;
    projectId?: string;
    now?: Date;
  } = {},
) {
  const now = options.now ?? new Date();
  const month = options.month ?? getIstMonthKey(now);
  const previousMonth = getPreviousMonthKey(month);
  const monthsCount = options.months ?? 6;
  const monthKeys = getRecentMonthKeys(month, monthsCount);
  const ownerObjectId = toObjectId(ownerId);
  const scopeFilter: ScopeFilter = {
    provider: options.provider,
    projectId: options.projectId,
  };

  const currentMatch = buildExpenseMatch(ownerObjectId, month, scopeFilter);
  const prevMatch = buildExpenseMatch(ownerObjectId, previousMonth, scopeFilter);
  const rangeMatch = buildExpenseMatch(
    ownerObjectId,
    { $in: monthKeys },
    scopeFilter,
  );

  const [currentFacetArr, prevAggArr, monthlyAgg] = await Promise.all([
    ExpenseModel.aggregate<{
      totals: Array<{ totalMinor: number; count: number }>;
      daily: Array<{ _id: string; totalMinor: number; count: number }>;
      byCategory: Array<{ _id: string; totalMinor: number; count: number }>;
      byProvider: Array<{ _id: CloudProvider; totalMinor: number; count: number }>;
    }>([
      { $match: currentMatch },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
          ],
          daily: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$incurredAt',
                    timezone: REPORTING_TIMEZONE,
                  },
                },
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
          ],
          byCategory: [
            {
              $group: {
                _id: '$category',
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
            { $sort: { totalMinor: -1 } },
          ],
          byProvider: [
            {
              $group: {
                _id: '$provider',
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
            { $sort: { totalMinor: -1 } },
          ],
        },
      },
    ]),
    ExpenseModel.aggregate<{ totalMinor: number }>([
      { $match: prevMatch },
      { $group: { _id: null, totalMinor: { $sum: '$amountMinor' } } },
    ]),
    ExpenseModel.aggregate<{ _id: string; totalMinor: number; count: number }>([
      { $match: rangeMatch },
      {
        $group: {
          _id: '$billingMonth',
          totalMinor: { $sum: '$amountMinor' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const facet = currentFacetArr[0];
  const currentMonthTotalMinor = facet?.totals[0]?.totalMinor ?? 0;
  const previousMonthTotalMinor = prevAggArr[0]?.totalMinor ?? 0;

  const dailyMap = new Map(
    (facet?.daily ?? []).map((d) => [d._id, { totalMinor: d.totalMinor, count: d.count }]),
  );
  const dailySpend = enumerateIstDatesInMonth(month).map((date) => {
    const entry = dailyMap.get(date);
    return {
      date,
      totalMinor: entry?.totalMinor ?? 0,
      count: entry?.count ?? 0,
    };
  });

  const monthlyMap = new Map(
    monthlyAgg.map((m) => [m._id, { totalMinor: m.totalMinor, count: m.count }]),
  );
  const monthlySpend = monthKeys.map((m) => {
    const entry = monthlyMap.get(m);
    return {
      month: m,
      totalMinor: entry?.totalMinor ?? 0,
      count: entry?.count ?? 0,
    };
  });

  return {
    month,
    months: monthsCount,
    currency: 'INR' as const,
    dailySpend,
    monthlySpend,
    byCategory: (facet?.byCategory ?? []).map((c) => ({
      category: c._id,
      totalMinor: c.totalMinor,
      count: c.count,
      sharePct: computePct(c.totalMinor, currentMonthTotalMinor),
    })),
    byProvider: (facet?.byProvider ?? []).map((p) => ({
      provider: p._id,
      totalMinor: p.totalMinor,
      count: p.count,
      sharePct: computePct(p.totalMinor, currentMonthTotalMinor),
    })),
    comparison: {
      currentMonth: month,
      currentMonthTotalMinor,
      previousMonth,
      previousMonthTotalMinor,
      deltaMinor: currentMonthTotalMinor - previousMonthTotalMinor,
      momDeltaPct: computeMomDeltaPct(
        currentMonthTotalMinor,
        previousMonthTotalMinor,
      ),
    },
  };
}

export async function getAnalyticsForecast(
  ownerId: Types.ObjectId | string,
  options: {
    month?: string;
    provider?: CloudProvider;
    projectId?: string;
    now?: Date;
  } = {},
) {
  const now = options.now ?? new Date();
  const month = options.month ?? getIstMonthKey(now);
  const ownerObjectId = toObjectId(ownerId);
  const scopeFilter: ScopeFilter = {
    provider: options.provider,
    projectId: options.projectId,
  };

  const expenseMatch = buildExpenseMatch(ownerObjectId, month, scopeFilter);

  const [expenseAgg, activeBudgets] = await Promise.all([
    ExpenseModel.aggregate<{ totalMinor: number }>([
      { $match: expenseMatch },
      { $group: { _id: null, totalMinor: { $sum: '$amountMinor' } } },
    ]),
    BudgetModel.find({
      ownerId: ownerObjectId,
      active: true,
      month,
    })
      .select('projectId provider monthlyLimitMinor')
      .lean(),
  ]);

  const mtdActualMinor = expenseAgg[0]?.totalMinor ?? 0;
  const budgetLimitMinor = resolveScopedBudgetLimitMinor(
    activeBudgets,
    scopeFilter,
  );

  const forecast = calculateMonthEndForecast({
    mtdActualMinor,
    monthKey: month,
    now,
    monthlyLimitMinor: budgetLimitMinor,
  });

  return {
    month,
    currency: 'INR' as const,
    budgetLimitMinor,
    ...forecast,
  };
}

export async function getAnalyticsProjects(
  ownerId: Types.ObjectId | string,
  options: {
    month?: string;
    now?: Date;
  } = {},
) {
  const now = options.now ?? new Date();
  const month = options.month ?? getIstMonthKey(now);
  const ownerObjectId = toObjectId(ownerId);

  const [projects, expenseAgg, resourceAgg, projectBudgets] = await Promise.all([
    ProjectModel.find({ ownerId: ownerObjectId }).sort({ name: 1 }).lean(),
    ExpenseModel.aggregate<{
      _id: Types.ObjectId;
      actualSpendMinor: number;
      expenseCount: number;
    }>([
      { $match: { ownerId: ownerObjectId, billingMonth: month } },
      {
        $group: {
          _id: '$projectId',
          actualSpendMinor: { $sum: '$amountMinor' },
          expenseCount: { $sum: 1 },
        },
      },
    ]),
    CloudResourceModel.aggregate<{
      _id: Types.ObjectId;
      estimatedMonthlyResourceCostMinor: number;
      resourceCount: number;
    }>([
      { $match: { ownerId: ownerObjectId, status: { $ne: 'terminated' } } },
      {
        $group: {
          _id: '$projectId',
          estimatedMonthlyResourceCostMinor: { $sum: '$estimatedMonthlyCostMinor' },
          resourceCount: { $sum: 1 },
        },
      },
    ]),
    BudgetModel.find({
      ownerId: ownerObjectId,
      active: true,
      month,
      projectId: { $ne: null },
    })
      .select('projectId provider monthlyLimitMinor')
      .lean(),
  ]);

  const expenseMap = new Map(expenseAgg.map((e) => [String(e._id), e]));
  const resourceMap = new Map(resourceAgg.map((r) => [String(r._id), r]));
  const budgetsByProject = new Map<string, typeof projectBudgets>();
  for (const b of projectBudgets) {
    const pid = String(b.projectId);
    const list = budgetsByProject.get(pid) ?? [];
    list.push(b);
    budgetsByProject.set(pid, list);
  }

  const items = projects.map((project) => {
    const pid = String(project._id);
    const exp = expenseMap.get(pid);
    const res = resourceMap.get(pid);
    const pBudgets = budgetsByProject.get(pid) ?? [];

    const actualSpendMinor = exp?.actualSpendMinor ?? 0;
    const expenseCount = exp?.expenseCount ?? 0;
    const estimatedMonthlyResourceCostMinor =
      res?.estimatedMonthlyResourceCostMinor ?? 0;
    const resourceCount = res?.resourceCount ?? 0;

    let budgetLimitMinor: number | null = null;
    if (pBudgets.length > 0) {
      const projectWide = pBudgets.filter((b) => b.provider === null);
      if (projectWide.length > 0) {
        budgetLimitMinor = projectWide.reduce(
          (sum, b) => sum + b.monthlyLimitMinor,
          0,
        );
      } else {
        budgetLimitMinor = pBudgets.reduce(
          (sum, b) => sum + b.monthlyLimitMinor,
          0,
        );
      }
    }

    const utilizationPct =
      budgetLimitMinor !== null && budgetLimitMinor > 0
        ? computePct(actualSpendMinor, budgetLimitMinor)
        : null;

    return {
      projectId: pid,
      name: project.name,
      status: project.status,
      actualSpendMinor,
      expenseCount,
      estimatedMonthlyResourceCostMinor,
      resourceCount,
      budgetLimitMinor,
      utilizationPct,
    };
  });

  return {
    month,
    currency: 'INR' as const,
    items,
  };
}
