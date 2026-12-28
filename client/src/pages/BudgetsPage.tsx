import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Bell,
  Check,
  CheckCheck,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '../components/ui/Badge';
import { BudgetProgress } from '../components/ui/BudgetProgress';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CurrencyDisplay } from '../components/ui/CurrencyDisplay';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { ProviderBadge } from '../components/ui/ProviderBadge';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  ApiError,
  apiDelete,
  apiGetWithMeta,
  apiPatch,
  apiPost,
  buildQueryString,
} from '../lib/api';
import {
  formatIstDateTime,
  formatMonthLabel,
  getCurrentIstMonth,
  getRecentMonths,
} from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import type {
  AlertItem,
  AlertSeverity,
  AlertsMeta,
  AlertStatus,
  Budget,
  PaginationMeta,
} from '../lib/types';

export function BudgetsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const activeTab = searchParams.get('tab') === 'alerts' ? 'alerts' : 'budgets';

  // Budgets filters
  const [budgetMonth, setBudgetMonth] = useState(getCurrentIstMonth);
  const [budgetActive, setBudgetActive] = useState<'all' | 'true' | 'false'>('true');
  const [deletingBudget, setDeletingBudget] = useState<Budget | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Alerts filters
  const [alertStatus, setAlertStatus] = useState<AlertStatus | 'all'>('all');
  const [alertSeverity, setAlertSeverity] = useState<AlertSeverity | ''>('');
  const [alertPage, setAlertPage] = useState(1);

  const monthOptions = getRecentMonths(12);

  const budgetParams = {
    month: budgetMonth || undefined,
    active: budgetActive === 'all' ? undefined : budgetActive,
    limit: 50,
    page: 1,
  };

  const budgetsQuery = useQuery({
    queryKey: queryKeys.budgets.list(budgetParams),
    queryFn: () =>
      apiGetWithMeta<Budget[], PaginationMeta>(
        `/budgets${buildQueryString(budgetParams)}`,
      ),
  });

  const alertParams = {
    status: alertStatus,
    severity: alertSeverity || undefined,
    page: alertPage,
    limit: 20,
  };

  const alertsQuery = useQuery({
    queryKey: queryKeys.alerts.list(alertParams),
    queryFn: () =>
      apiGetWithMeta<AlertItem[], AlertsMeta>(
        `/alerts${buildQueryString(alertParams)}`,
      ),
  });

  const invalidateBudgetAndAlerts = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
  };

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => apiPost<Budget>(`/budgets/${id}/deactivate`),
    onSuccess: () => {
      toast.success('Budget deactivated and open alerts resolved');
      invalidateBudgetAndAlerts();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to deactivate budget');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete<{ deletedId: string }>(`/budgets/${id}`),
    onSuccess: () => {
      toast.success('Budget deleted');
      setDeletingBudget(null);
      setDeleteError(null);
      invalidateBudgetAndAlerts();
    },
    onError: (err) => {
      setDeleteError(err instanceof ApiError ? err.message : 'Failed to delete budget.');
    },
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiPatch<AlertItem>(`/alerts/${id}/read`),
    onSuccess: () => {
      toast.success('Alert marked as read');
      invalidateBudgetAndAlerts();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to mark alert read');
    },
  });

  const acknowledgeMutation = useMutation({
    mutationFn: (id: string) => apiPatch<AlertItem>(`/alerts/${id}/acknowledge`),
    onSuccess: () => {
      toast.success('Alert acknowledged');
      invalidateBudgetAndAlerts();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to acknowledge alert');
    },
  });

  const budgets = budgetsQuery.data?.data ?? [];
  const alerts = alertsQuery.data?.data ?? [];
  const alertsMeta = alertsQuery.data?.meta;
  const unreadCount = alertsMeta?.unreadCount ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Budgets & Threshold Alerts"
        description="Configure monthly INR spending guardrails (80%, 90%, 100%) and audit triggered threshold alerts."
        actions={
          <Link to="/budgets/new">
            <Button leftIcon={<Plus className="h-4 w-4" />}>Create Budget</Button>
          </Link>
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'budgets'
              ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <ShieldAlert className="h-4 w-4" />
          Budgets ({budgets.length})
        </button>
        <button
          type="button"
          onClick={() => setSearchParams({ tab: 'alerts' })}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
            activeTab === 'alerts'
              ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Bell className="h-4 w-4" />
          Alerts
          {unreadCount > 0 && (
            <Badge tone="rose" className="tabular-nums">
              {unreadCount} unread
            </Badge>
          )}
        </button>
      </div>

      {activeTab === 'budgets' ? (
        <div className="space-y-6">
          <Card>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Billing Month (IST)"
                value={budgetMonth}
                onChange={(e) => setBudgetMonth(e.target.value)}
              >
                <option value="">All Months</option>
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)} ({m})
                  </option>
                ))}
              </Select>
              <Select
                label="Budget State"
                value={budgetActive}
                onChange={(e) =>
                  setBudgetActive(e.target.value as 'all' | 'true' | 'false')
                }
              >
                <option value="true">Active Only</option>
                <option value="false">Archived / Deactivated</option>
                <option value="all">All Budgets</option>
              </Select>
            </CardContent>
          </Card>

          {budgetsQuery.isPending ? (
            <LoadingSkeleton rows={4} />
          ) : budgetsQuery.isError ? (
            <ErrorState
              message={
                budgetsQuery.error instanceof ApiError
                  ? budgetsQuery.error.message
                  : 'Failed to load budgets'
              }
              onRetry={() => void budgetsQuery.refetch()}
            />
          ) : budgets.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="h-5 w-5" />}
              title="No budgets configured"
              description="Create a monthly INR budget at global, project, or provider scope to trigger 80/90/100% threshold alerts."
              action={
                <Link to="/budgets/new">
                  <Button leftIcon={<Plus className="h-4 w-4" />}>Create Budget</Button>
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {budgets.map((budget) => (
                <Card key={budget.id}>
                  <CardContent className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            {budget.name}
                          </h3>
                          <StatusBadge
                            status={budget.active ? budget.highestSeverity : 'archived'}
                          />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{formatMonthLabel(budget.month)}</span>
                          <span>·</span>
                          <span>{budget.projectName ?? 'All Projects (Global)'}</span>
                          <span>·</span>
                          <ProviderBadge provider={budget.provider} />
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {budget.active && (
                          <>
                            <Link to={`/budgets/${budget.id}/edit`}>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Edit ${budget.name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => deactivateMutation.mutate(budget.id)}
                              title="Deactivate / archive budget"
                              aria-label={`Deactivate ${budget.name}`}
                            >
                              <Archive className="h-3.5 w-3.5 text-amber-600" />
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setDeleteError(null);
                            setDeletingBudget(budget);
                          }}
                          aria-label={`Delete ${budget.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Actual Spend</p>
                        <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          <CurrencyDisplay minor={budget.actualSpendMinor} />
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Monthly Limit</p>
                        <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          <CurrencyDisplay minor={budget.monthlyLimitMinor} />
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Remaining</p>
                        <p
                          className={`mt-0.5 font-semibold ${
                            budget.isExceeded
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          <CurrencyDisplay minor={budget.remainingMinor} />
                        </p>
                      </div>
                    </div>

                    <BudgetProgress
                      utilizationPct={budget.utilizationPct}
                      thresholds={budget.thresholdPercentages}
                    />

                    {budget.forecast.projectedMonthEndMinor !== null && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Run-rate projection:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          <CurrencyDisplay minor={budget.forecast.projectedMonthEndMinor} />
                        </strong>
                        {budget.forecast.forecastOverspendMinor !== null &&
                          budget.forecast.forecastOverspendMinor > 0 && (
                            <span className="ml-1.5 text-rose-600 dark:text-rose-400">
                              (projected overspend{' '}
                              <CurrencyDisplay
                                minor={budget.forecast.forecastOverspendMinor}
                              />
                              )
                            </span>
                          )}
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Alert Status"
                value={alertStatus}
                onChange={(e) => {
                  setAlertStatus(e.target.value as AlertStatus | 'all');
                  setAlertPage(1);
                }}
              >
                <option value="all">All (Active &amp; Resolved)</option>
                <option value="open">Open</option>
                <option value="acknowledged">Acknowledged</option>
                <option value="resolved">Resolved History</option>
              </Select>
              <Select
                label="Severity"
                value={alertSeverity}
                onChange={(e) => {
                  setAlertSeverity(e.target.value as AlertSeverity | '');
                  setAlertPage(1);
                }}
              >
                <option value="">All Severities</option>
                <option value="warning">Warning (80%)</option>
                <option value="high">High (90%)</option>
                <option value="critical">Critical (100%+)</option>
              </Select>
            </CardContent>
          </Card>

          {alertsQuery.isPending ? (
            <LoadingSkeleton rows={5} />
          ) : alertsQuery.isError ? (
            <ErrorState
              message={
                alertsQuery.error instanceof ApiError
                  ? alertsQuery.error.message
                  : 'Failed to load alerts'
              }
              onRetry={() => void alertsQuery.refetch()}
            />
          ) : alerts.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title="No alerts match the current filters"
              description="Threshold alerts are automatically created when monthly expenditure crosses 80%, 90%, or 100% of an active budget."
            />
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => (
                <Card key={alert._id}>
                  <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={alert.severity} />
                        <StatusBadge status={alert.status} />
                        {!alert.read && <Badge tone="indigo">Unread</Badge>}
                        <ProviderBadge provider={alert.provider} />
                        <span className="text-xs text-slate-500">
                          {formatMonthLabel(alert.month)} · {alert.threshold}% threshold
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {alert.title}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {alert.message}
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Triggered: {formatIstDateTime(alert.triggeredAt)}</span>
                        {alert.acknowledgedAt && (
                          <span>
                            Acknowledged: {formatIstDateTime(alert.acknowledgedAt)}
                          </span>
                        )}
                        {alert.resolvedAt && (
                          <span>
                            Resolved: {formatIstDateTime(alert.resolvedAt)} (
                            {alert.resolvedReason ?? 'resolved'})
                          </span>
                        )}
                        {alert.reopenedCount > 0 && (
                          <span className="tabular-nums">
                            Reopened {alert.reopenedCount}x
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!alert.read && (
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                          onClick={() => markReadMutation.mutate(alert._id)}
                          loading={markReadMutation.isPending}
                        >
                          Mark Read
                        </Button>
                      )}
                      {alert.status === 'open' && (
                        <Button
                          variant="primary"
                          size="sm"
                          leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
                          onClick={() => acknowledgeMutation.mutate(alert._id)}
                          loading={acknowledgeMutation.isPending}
                        >
                          Acknowledge
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}

              {alertsMeta && alertsMeta.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
                  <span className="tabular-nums">
                    Page {alertsMeta.page} of {alertsMeta.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!alertsMeta.hasPrevPage}
                      onClick={() => setAlertPage((p) => p - 1)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!alertsMeta.hasNextPage}
                      onClick={() => setAlertPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingBudget)}
        onClose={() => {
          setDeletingBudget(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (deletingBudget) {
            deleteMutation.mutate(deletingBudget.id);
          }
        }}
        title="Delete Budget"
        description={`Delete "${deletingBudget?.name ?? ''}"? Budgets that have triggered historical alerts cannot be deleted and should be deactivated/archived instead.`}
        confirmLabel="Delete Budget"
        loading={deleteMutation.isPending}
        errorMessage={deleteError}
      />
    </div>
  );
}
