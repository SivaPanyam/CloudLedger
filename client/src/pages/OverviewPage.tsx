import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  Plus,
  ReceiptIndianRupee,
  Server,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { BudgetComparisonChart } from '../components/charts/BudgetComparisonChart';
import { CategoryBreakdownChart } from '../components/charts/CategoryBreakdownChart';
import { ProjectCostChart } from '../components/charts/ProjectCostChart';
import { ProviderBreakdownChart } from '../components/charts/ProviderBreakdownChart';
import { SpendTrendChart } from '../components/charts/SpendTrendChart';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { CurrencyDisplay } from '../components/ui/CurrencyDisplay';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { KpiGridSkeleton, LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { ProviderBadge } from '../components/ui/ProviderBadge';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  ApiError,
  apiGet,
  apiGetWithMeta,
  apiPatch,
  buildQueryString,
} from '../lib/api';
import {
  formatIstDateTime,
  formatMonthLabel,
  getCurrentIstMonth,
  getRecentMonths,
} from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import {
  CLOUD_PROVIDERS,
  type AlertItem,
  type AlertsMeta,
  type CloudProvider,
  type DashboardProviderBreakdown,
  type DashboardSummary,
  type DashboardTrends,
  type PaginationMeta,
  type Project,
} from '../lib/types';

export function OverviewPage() {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(getCurrentIstMonth);
  const [provider, setProvider] = useState<CloudProvider | ''>('');
  const [projectId, setProjectId] = useState('');

  const monthOptions = getRecentMonths(12);

  const filterParams = {
    month,
    provider: provider || undefined,
    projectId: projectId || undefined,
  };

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.list({ status: 'active', limit: 100 }),
    queryFn: () =>
      apiGetWithMeta<Project[], PaginationMeta>(
        `/projects${buildQueryString({ status: 'active', limit: 100, sort: 'name' })}`,
      ),
  });

  const summaryQuery = useQuery({
    queryKey: queryKeys.dashboard.summary(filterParams),
    queryFn: () =>
      apiGet<DashboardSummary>(
        `/dashboard/summary${buildQueryString(filterParams)}`,
      ),
  });

  const trendsQuery = useQuery({
    queryKey: queryKeys.dashboard.trends({
      months: 6,
      provider: provider || undefined,
      projectId: projectId || undefined,
    }),
    queryFn: () =>
      apiGet<DashboardTrends>(
        `/dashboard/trends${buildQueryString({
          months: 6,
          provider: provider || undefined,
          projectId: projectId || undefined,
        })}`,
      ),
  });

  const breakdownQuery = useQuery({
    queryKey: queryKeys.dashboard.providerBreakdown({
      month,
      projectId: projectId || undefined,
    }),
    queryFn: () =>
      apiGet<DashboardProviderBreakdown>(
        `/dashboard/provider-breakdown${buildQueryString({
          month,
          projectId: projectId || undefined,
        })}`,
      ),
  });

  const unreadAlertsQuery = useQuery({
    queryKey: queryKeys.alerts.list({ read: false, activeOnly: true, limit: 5, overview: true }),
    queryFn: () =>
      apiGetWithMeta<AlertItem[], AlertsMeta>(
        `/alerts${buildQueryString({ read: false, activeOnly: true, limit: 5, page: 1 })}`,
      ),
  });

  const markReadMutation = useMutation({
    mutationFn: (alertId: string) => apiPatch<AlertItem>(`/alerts/${alertId}/read`),
    onSuccess: () => {
      toast.success('Alert marked as read');
      void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
    },
    onError: () => {
      toast.error('Failed to mark alert as read');
    },
  });

  const summary = summaryQuery.data;
  const projects = projectsQuery.data?.data ?? [];
  const unreadAlerts = unreadAlertsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="FinOps Overview"
        description="Executive ledger separating recorded actual expenditure from estimated cloud inventory run-rates."
        badge={<Badge tone="indigo">Reporting: {formatMonthLabel(month)} (IST)</Badge>}
        actions={
          <>
            <Link to="/expenses/new">
              <Button variant="outline" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Record Expense
              </Button>
            </Link>
            <Link to="/resources/new">
              <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Add Resource
              </Button>
            </Link>
          </>
        }
      />

      {/* Global Scope Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            label="Billing Month (IST)"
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
            label="Cloud Provider"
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
            {projects.map((proj) => (
              <option key={proj._id} value={proj._id}>
                {proj.name}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {/* KPI Cards */}
      {summaryQuery.isPending ? (
        <KpiGridSkeleton />
      ) : summaryQuery.isError ? (
        <ErrorState
          message={
            summaryQuery.error instanceof ApiError
              ? summaryQuery.error.message
              : 'Failed to load dashboard summary'
          }
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : summary ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* KPI 1: Actual Spend */}
            <Card>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    MTD Actual Spend
                  </span>
                  <ReceiptIndianRupee className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  <CurrencyDisplay minor={summary.actualSpend.mtdTotalMinor} />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Actual Expenditure • {summary.actualSpend.expenseCount} entries
                  </span>
                  {summary.actualSpend.momDeltaPct !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${
                        summary.actualSpend.momDeltaPct > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {summary.actualSpend.momDeltaPct > 0 ? (
                        <TrendingUp className="h-3 w-3" />
                      ) : (
                        <TrendingDown className="h-3 w-3" />
                      )}
                      {summary.actualSpend.momDeltaPct > 0 ? '+' : ''}
                      {summary.actualSpend.momDeltaPct.toFixed(1)}%
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* KPI 2: Active Resources (Estimated) */}
            <Card>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Active Resources
                  </span>
                  <Server className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                    {summary.estimatedResources.activeResourceCount}
                  </span>
                  <span className="text-xs font-medium text-teal-700 dark:text-teal-300">
                    <CurrencyDisplay
                      minor={summary.estimatedResources.totalMonthlyEstimatedMinor}
                    />
                    /mo est.
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Est. Inventory Cost • {summary.estimatedResources.runningCount} running,{' '}
                  {summary.estimatedResources.idleCount} idle,{' '}
                  {summary.estimatedResources.stoppedCount} stopped
                </p>
              </CardContent>
            </Card>

            {/* KPI 3: Budget Utilization */}
            <Card>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Budget Utilization
                  </span>
                  <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                  {summary.budgets.overallUtilizationPct !== null
                    ? `${summary.budgets.overallUtilizationPct.toFixed(1)}%`
                    : summary.budgets.count > 0
                      ? `${summary.budgets.count} Scoped`
                      : 'No Budgets'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {summary.budgets.overallUtilizationPct !== null ? (
                    <>
                      <CurrencyDisplay minor={summary.budgets.totalActualSpendMinor} /> of{' '}
                      <CurrencyDisplay minor={summary.budgets.totalLimitMinor} /> across{' '}
                      {summary.budgets.count} budget(s)
                    </>
                  ) : summary.budgets.count > 0 ? (
                    `Across ${summary.budgets.count} scoped budget(s); no exact-scope budget`
                  ) : (
                    'Create a budget to track threshold alerts'
                  )}
                </p>
              </CardContent>
            </Card>

            {/* KPI 4: Potential Savings */}
            <Card>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Est. Potential Savings
                  </span>
                  <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="text-2xl font-bold tracking-tight text-emerald-700 dark:text-emerald-400">
                  <CurrencyDisplay
                    minor={summary.optimization.totalPotentialMonthlySavingsMinor}
                  />
                  <span className="text-xs font-normal text-slate-500">/mo</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Upper-bound estimate • {summary.optimization.savingsEligibleCount} savings
                  {' · '}
                  {summary.optimization.concentrationRiskCount} governance risks
                </p>
              </CardContent>
            </Card>
          </div>

          {!summary.actualSpend.hasExpenses && (
            <EmptyState
              icon={<ReceiptIndianRupee className="h-5 w-5" />}
              title="No expenditure recorded yet"
              description={`No actual expense entries exist for ${formatMonthLabel(month)} under the active filters. Estimated resource inventory costs are tracked separately from recorded expenditure.`}
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Link to="/expenses/new">
                    <Button size="sm">Record Manual Expense</Button>
                  </Link>
                  <Link to="/expenses/import">
                    <Button variant="outline" size="sm">
                      Import CSV Expenses
                    </Button>
                  </Link>
                </div>
              }
            />
          )}

          {/* Charts Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SpendTrendChart
              data={(trendsQuery.data?.items ?? []).map((item) => ({
                label: item.month,
                actualSpendMinor: item.actualSpendMinor,
                budgetLimitMinor: item.budgetLimitMinor,
              }))}
              isLoading={trendsQuery.isPending}
              isError={trendsQuery.isError}
              onRetry={() => void trendsQuery.refetch()}
            />

            <BudgetComparisonChart
              data={trendsQuery.data?.items ?? []}
              isLoading={trendsQuery.isPending}
              isError={trendsQuery.isError}
              onRetry={() => void trendsQuery.refetch()}
            />

            <ProviderBreakdownChart
              data={summary.byProvider}
              isLoading={summaryQuery.isPending}
            />

            <CategoryBreakdownChart
              data={summary.byCategory}
              isLoading={summaryQuery.isPending}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <ProjectCostChart
              title="Actual Spend by Project"
              subtitle="Recorded monthly expenditure grouped by project"
              data={summary.byProject.map((p) => ({
                name: p.projectName,
                actualSpendMinor: p.totalMinor,
              }))}
            />

            {/* Strict Actual vs Estimated Provider Matrix */}
            <Card>
              <CardHeader
                title="Provider Ledger: Actual vs Estimated"
                subtitle="Recorded expenses kept strictly separate from resource inventory run-rates"
              />
              <CardContent>
                {breakdownQuery.isPending ? (
                  <LoadingSkeleton rows={4} />
                ) : breakdownQuery.isError ? (
                  <ErrorState onRetry={() => void breakdownQuery.refetch()} />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                      <thead>
                        <tr className="text-left text-slate-500 dark:text-slate-400">
                          <th className="py-2 font-semibold uppercase">Provider</th>
                          <th className="py-2 text-right font-semibold uppercase">
                            Actual Spend
                          </th>
                          <th className="py-2 text-right font-semibold uppercase">
                            Est. Resource/mo
                          </th>
                          <th className="py-2 text-right font-semibold uppercase">
                            Active Res.
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {(breakdownQuery.data?.items ?? []).map((row) => (
                          <tr key={row.provider}>
                            <td className="py-2.5">
                              <ProviderBadge provider={row.provider} />
                            </td>
                            <td className="py-2.5 text-right font-medium text-slate-900 dark:text-slate-100">
                              <CurrencyDisplay minor={row.actualSpendMinor} />
                            </td>
                            <td className="py-2.5 text-right font-medium text-teal-700 dark:text-teal-400">
                              <CurrencyDisplay
                                minor={row.estimatedMonthlyResourceCostMinor}
                              />
                            </td>
                            <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                              {row.activeResourceCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Operational Panels */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Unread Alerts */}
            <Card>
              <CardHeader
                title="Unread Alerts"
                subtitle={`${summary.alerts.unreadCount} unread · ${summary.alerts.activeCount} active`}
                action={
                  <Link
                    to="/budgets?tab=alerts"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    Manage <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <CardContent>
                {unreadAlerts.length === 0 ? (
                  <EmptyState
                    icon={<Bell className="h-4 w-4" />}
                    title="All caught up"
                    description="No unread threshold alerts."
                    className="py-6"
                  />
                ) : (
                  <div className="space-y-3">
                    {unreadAlerts.map((alert) => (
                      <div
                        key={alert._id}
                        className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {alert.title}
                          </p>
                          <StatusBadge status={alert.severity} />
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {alert.message}
                        </p>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-[10px] text-slate-400">
                            {formatIstDateTime(alert.triggeredAt)}
                          </span>
                          <button
                            type="button"
                            onClick={() => markReadMutation.mutate(alert._id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 cursor-pointer"
                          >
                            <Check className="h-3 w-3" />
                            Mark read
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Budget Risk Summary & Optimization Preview */}
            <Card>
              <CardHeader
                title="Budget Risk & Optimization"
                subtitle="Threshold health & top recommendations"
                action={
                  <Link
                    to="/optimization"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    Optimize <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <CardContent className="space-y-4">
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/30">
                    <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {summary.budgets.riskSummary.healthy}
                    </p>
                    <p className="text-[10px] text-emerald-700/80 dark:text-emerald-300">
                      Healthy
                    </p>
                  </div>
                  <div className="rounded-lg bg-amber-50 p-2 dark:bg-amber-950/30">
                    <p className="text-base font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                      {summary.budgets.riskSummary.warning}
                    </p>
                    <p className="text-[10px] text-amber-700/80 dark:text-amber-300">
                      80%+
                    </p>
                  </div>
                  <div className="rounded-lg bg-orange-50 p-2 dark:bg-orange-950/30">
                    <p className="text-base font-bold text-orange-700 dark:text-orange-400 tabular-nums">
                      {summary.budgets.riskSummary.high}
                    </p>
                    <p className="text-[10px] text-orange-700/80 dark:text-orange-300">
                      90%+
                    </p>
                  </div>
                  <div className="rounded-lg bg-rose-50 p-2 dark:bg-rose-950/30">
                    <p className="text-base font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                      {summary.budgets.riskSummary.exceeded}
                    </p>
                    <p className="text-[10px] text-rose-700/80 dark:text-rose-300">
                      Exceeded
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Top Optimization Opportunities
                  </p>
                  {summary.optimization.topRecommendations.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No optimization flags detected for this period.
                    </p>
                  ) : (
                    summary.optimization.topRecommendations.map((rec) => (
                      <div
                        key={`${rec.rule}-${rec.targetId}`}
                        className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                            {rec.targetName}
                          </span>
                          {rec.potentialMonthlySavingsMinor > 0 ? (
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              <CurrencyDisplay minor={rec.potentialMonthlySavingsMinor} />
                            </span>
                          ) : (
                            <Badge tone="sky">Governance</Badge>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {rec.title}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Top Expensive Resources & Recent Activity */}
            <Card>
              <CardHeader
                title="Top Expensive Resources"
                subtitle="Non-terminated inventory by estimated monthly cost"
                action={
                  <Link
                    to="/resources"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    Inventory <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <CardContent className="space-y-4">
                {summary.estimatedResources.topExpensiveResources.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No active cloud resources tracked yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {summary.estimatedResources.topExpensiveResources.map((res) => (
                      <Link
                        key={res.id}
                        to={`/resources/${res.id}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                              {res.name}
                            </p>
                            <ProviderBadge provider={res.provider} />
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {res.projectName} · {res.resourceType} · {res.region}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                            <CurrencyDisplay minor={res.estimatedMonthlyCostMinor} />
                          </p>
                          <StatusBadge status={res.status} className="mt-1" />
                        </div>
                      </Link>
                    ))}
                  </div>
                )}

                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <Activity className="h-3.5 w-3.5" /> Recent Activity
                    </span>
                    <Link
                      to="/activity"
                      className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400"
                    >
                      Full log
                    </Link>
                  </div>
                  {summary.recentActivity.length === 0 ? (
                    <p className="text-xs text-slate-500">No recent events.</p>
                  ) : (
                    <ul className="space-y-2">
                      {summary.recentActivity.slice(0, 4).map((act) => (
                        <li
                          key={act._id}
                          className="flex items-start justify-between gap-2 text-[11px]"
                        >
                          <span className="line-clamp-1 text-slate-600 dark:text-slate-300">
                            {act.description}
                          </span>
                          <span className="shrink-0 text-slate-400">
                            {formatIstDateTime(act.createdAt).split(',')[0]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      {/* Forecast Banner Notice */}
      {summary && summary.actualSpend.forecast.forecastOverspendMinor !== null && summary.actualSpend.forecast.forecastOverspendMinor > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold">
              Run-Rate Forecast Warning: Projected overspend of{' '}
              <CurrencyDisplay minor={summary.actualSpend.forecast.forecastOverspendMinor} />
            </p>
            <p className="mt-0.5 opacity-90">
              {summary.actualSpend.forecast.assumptions}{' '}
              <Link to="/analytics" className="underline font-medium">
                Inspect Analytics Forecast
              </Link>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
