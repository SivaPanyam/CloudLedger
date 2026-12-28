import { useQuery } from '@tanstack/react-query';
import { Info, TrendingDown, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { CategoryBreakdownChart } from '../components/charts/CategoryBreakdownChart';
import { ProjectCostChart } from '../components/charts/ProjectCostChart';
import { ProviderBreakdownChart } from '../components/charts/ProviderBreakdownChart';
import { SpendTrendChart } from '../components/charts/SpendTrendChart';
import { Badge } from '../components/ui/Badge';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { CurrencyDisplay } from '../components/ui/CurrencyDisplay';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ApiError, apiGet, apiGetWithMeta, buildQueryString } from '../lib/api';
import { formatMonthLabel, getCurrentIstMonth, getRecentMonths } from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import {
  CLOUD_PROVIDERS,
  type AnalyticsForecast,
  type AnalyticsProjects,
  type AnalyticsSpending,
  type CloudProvider,
  type PaginationMeta,
  type Project,
} from '../lib/types';

export function AnalyticsPage() {
  const [month, setMonth] = useState(getCurrentIstMonth);
  const [months, setMonths] = useState(6);
  const [provider, setProvider] = useState<CloudProvider | ''>('');
  const [projectId, setProjectId] = useState('');

  const monthOptions = getRecentMonths(12);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.list({ status: 'active', limit: 100 }),
    queryFn: () =>
      apiGetWithMeta<Project[], PaginationMeta>(
        `/projects${buildQueryString({ status: 'active', limit: 100, sort: 'name' })}`,
      ),
  });

  const scopeParams = {
    month,
    provider: provider || undefined,
    projectId: projectId || undefined,
  };

  const spendingQuery = useQuery({
    queryKey: queryKeys.analytics.spending({ ...scopeParams, months }),
    queryFn: () =>
      apiGet<AnalyticsSpending>(
        `/analytics/spending${buildQueryString({ ...scopeParams, months })}`,
      ),
  });

  const forecastQuery = useQuery({
    queryKey: queryKeys.analytics.forecast(scopeParams),
    queryFn: () =>
      apiGet<AnalyticsForecast>(`/analytics/forecast${buildQueryString(scopeParams)}`),
  });

  const analyticsProjectsQuery = useQuery({
    queryKey: queryKeys.analytics.projects({ month }),
    queryFn: () =>
      apiGet<AnalyticsProjects>(`/analytics/projects${buildQueryString({ month })}`),
  });

  const spending = spendingQuery.data;
  const forecast = forecastQuery.data;
  const projectsSummary = analyticsProjectsQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Spending Analytics & Run-Rate Forecast"
        description="MoM expenditure trends, provider & project comparisons, and deterministic IST month-end run-rate projections."
        badge={<Badge tone="indigo">Asia/Kolkata (IST)</Badge>}
      />

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Focus Month (IST)"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)} ({m})
              </option>
            ))}
          </Select>
          <Select
            label="Trend Window"
            value={String(months)}
            onChange={(e) => setMonths(Number(e.target.value))}
          >
            <option value="3">Last 3 Months</option>
            <option value="6">Last 6 Months</option>
            <option value="12">Last 12 Months</option>
          </Select>
          <Select
            label="Provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as CloudProvider | '')}
          >
            <option value="">All Providers</option>
            {CLOUD_PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p.toUpperCase()}
              </option>
            ))}
          </Select>
          <Select
            label="Project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
          >
            <option value="">All Projects</option>
            {(projectsQuery.data?.data ?? []).map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {/* Forecast & MoM Comparison */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Month-End Spending Forecast Card */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Month-End Spending Forecast"
            subtitle="Deterministic linear run-rate estimate based on elapsed IST days"
            action={
              <Badge tone="sky">Simple run-rate estimate, not ML</Badge>
            }
          />
          <CardContent className="space-y-4">
            {forecastQuery.isPending ? (
              <LoadingSkeleton rows={3} />
            ) : forecastQuery.isError ? (
              <ErrorState
                message={
                  forecastQuery.error instanceof ApiError
                    ? forecastQuery.error.message
                    : 'Failed to load forecast'
                }
                onRetry={() => void forecastQuery.refetch()}
              />
            ) : forecast ? (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Current Actual
                    </p>
                    <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                      <CurrencyDisplay minor={forecast.mtdActualMinor} />
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Projected Month-End
                    </p>
                    <p className="mt-1 text-lg font-bold text-indigo-600 dark:text-indigo-400">
                      {forecast.projectedMonthEndMinor !== null ? (
                        <CurrencyDisplay minor={forecast.projectedMonthEndMinor} />
                      ) : (
                        'Unavailable'
                      )}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Remaining Budget
                    </p>
                    <p className="mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                      {forecast.remainingBudgetMinor !== null ? (
                        <CurrencyDisplay minor={forecast.remainingBudgetMinor} />
                      ) : (
                        'No Budget'
                      )}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Forecast Overspend
                    </p>
                    <p
                      className={`mt-1 text-lg font-bold ${
                        forecast.forecastOverspendMinor &&
                        forecast.forecastOverspendMinor > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {forecast.forecastOverspendMinor !== null ? (
                        <CurrencyDisplay minor={forecast.forecastOverspendMinor} />
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <div className="space-y-1">
                    <p>
                      <strong className="text-slate-800 dark:text-slate-100">
                        Assumptions (Simple run-rate estimate, not ML):
                      </strong>{' '}
                      {forecast.assumptions}
                    </p>
                    <p className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      Basis: {forecast.basis} · Elapsed: {forecast.elapsedDays}/
                      {forecast.daysInMonth} days · Daily Avg:{' '}
                      {forecast.dailyAverageMinor !== null ? (
                        <CurrencyDisplay minor={forecast.dailyAverageMinor} />
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>

        {/* Month-over-Month Growth Card */}
        <Card>
          <CardHeader
            title="Month-over-Month Growth"
            subtitle="Actual recorded spend delta"
          />
          <CardContent className="space-y-4">
            {spendingQuery.isPending ? (
              <LoadingSkeleton rows={3} />
            ) : spending ? (
              <>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatMonthLabel(spending.comparison.currentMonth)}
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                    <CurrencyDisplay minor={spending.comparison.currentMonthTotalMinor} />
                  </p>
                </div>
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    vs {formatMonthLabel(spending.comparison.previousMonth)}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
                    <CurrencyDisplay minor={spending.comparison.previousMonthTotalMinor} />
                  </p>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                  <span className="text-slate-500 dark:text-slate-400">MoM Variance</span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                      spending.comparison.deltaMinor > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {spending.comparison.deltaMinor > 0 ? (
                      <TrendingUp className="h-3.5 w-3.5" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5" />
                    )}
                    <CurrencyDisplay minor={spending.comparison.deltaMinor} />
                    {spending.comparison.momDeltaPct !== null &&
                      ` (${spending.comparison.momDeltaPct > 0 ? '+' : ''}${spending.comparison.momDeltaPct.toFixed(1)}%)`}
                  </span>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SpendTrendChart
          title={`Daily Expenditure (${formatMonthLabel(month)})`}
          subtitle="IST day-by-day recorded charges"
          isMonthAxis={false}
          data={(spending?.dailySpend ?? []).map((d) => ({
            label: d.date,
            actualSpendMinor: d.totalMinor,
          }))}
          isLoading={spendingQuery.isPending}
          isError={spendingQuery.isError}
          onRetry={() => void spendingQuery.refetch()}
        />

        <SpendTrendChart
          title={`Monthly Expenditure (${months}-Month Window)`}
          subtitle="Recorded actual spend across recent IST months"
          isMonthAxis={true}
          data={(spending?.monthlySpend ?? []).map((m) => ({
            label: m.month,
            actualSpendMinor: m.totalMinor,
          }))}
          isLoading={spendingQuery.isPending}
          isError={spendingQuery.isError}
          onRetry={() => void spendingQuery.refetch()}
        />

        <ProviderBreakdownChart
          data={spending?.byProvider ?? []}
          isLoading={spendingQuery.isPending}
          isError={spendingQuery.isError}
        />

        <CategoryBreakdownChart
          data={spending?.byCategory ?? []}
          isLoading={spendingQuery.isPending}
          isError={spendingQuery.isError}
        />
      </div>

      {/* Project Spending Comparison */}
      <ProjectCostChart
        title="Project Cost Comparison (Actual vs Estimated Resource Run-Rate)"
        subtitle="Compares recorded monthly expenses against active cloud resource inventory estimates per project"
        showEstimated={true}
        data={projectsSummary.map((p) => ({
          name: p.name,
          actualSpendMinor: p.actualSpendMinor,
          estimatedMonthlyResourceCostMinor: p.estimatedMonthlyResourceCostMinor,
        }))}
        isLoading={analyticsProjectsQuery.isPending}
        isError={analyticsProjectsQuery.isError}
        onRetry={() => void analyticsProjectsQuery.refetch()}
      />

      {/* Project Matrix Table */}
      <Card>
        <CardHeader
          title={`Project Breakdown — ${formatMonthLabel(month)}`}
          subtitle="Actual expenditure, estimated resource inventory, and active budget utilization"
        />
        <CardContent>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <thead>
                <tr className="text-left text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 font-semibold uppercase">Project</th>
                  <th className="py-2.5 font-semibold uppercase">Status</th>
                  <th className="py-2.5 text-right font-semibold uppercase">
                    Actual Spend
                  </th>
                  <th className="py-2.5 text-right font-semibold uppercase">
                    Est. Resource/mo
                  </th>
                  <th className="py-2.5 text-right font-semibold uppercase">
                    Budget Limit
                  </th>
                  <th className="py-2.5 text-right font-semibold uppercase">
                    Utilization
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {projectsSummary.map((proj) => (
                  <tr key={proj.projectId}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {proj.name}
                    </td>
                    <td className="py-2.5">
                      <StatusBadge status={proj.status} />
                    </td>
                    <td className="py-2.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                      <CurrencyDisplay minor={proj.actualSpendMinor} />
                    </td>
                    <td className="py-2.5 text-right font-medium text-teal-700 dark:text-teal-400">
                      <CurrencyDisplay minor={proj.estimatedMonthlyResourceCostMinor} />
                    </td>
                    <td className="py-2.5 text-right text-slate-600 dark:text-slate-300">
                      {proj.budgetLimitMinor !== null ? (
                        <CurrencyDisplay minor={proj.budgetLimitMinor} />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                      {proj.utilizationPct !== null
                        ? `${proj.utilizationPct.toFixed(1)}%`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
