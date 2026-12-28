import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Info, ShieldAlert, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '../components/ui/Badge';
import { Card, CardContent } from '../components/ui/Card';
import { CurrencyDisplay } from '../components/ui/CurrencyDisplay';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Input } from '../components/ui/Input';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { ProviderBadge } from '../components/ui/ProviderBadge';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { ApiError, apiGet, buildQueryString } from '../lib/api';
import { formatMonthLabel, getCurrentIstMonth, getRecentMonths } from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import type {
  OptimizationRecommendationsResponse,
  OptimizationRuleCode,
} from '../lib/types';

const RULE_LABELS: Record<OptimizationRuleCode, string> = {
  IDLE_RESOURCE: 'Idle Resource',
  LOW_UTILIZATION: 'Low Utilization',
  EXPENSIVE_STOPPED: 'Expensive Stopped Resource',
  PROJECT_CONCENTRATION: 'Project Spend Concentration',
};

export function OptimizationPage() {
  const [month, setMonth] = useState(getCurrentIstMonth);
  const [thresholdInput, setThresholdInput] = useState('20');
  const debouncedThreshold = useDebouncedValue(thresholdInput, 350);

  const parsedThreshold = Number(debouncedThreshold);
  const lowUtilizationThreshold =
    Number.isFinite(parsedThreshold) && parsedThreshold >= 1 && parsedThreshold <= 100
      ? parsedThreshold
      : 20;

  const monthOptions = getRecentMonths(12);

  const optQuery = useQuery({
    queryKey: queryKeys.optimization.recommendations({
      month,
      lowUtilizationThreshold,
    }),
    queryFn: () =>
      apiGet<OptimizationRecommendationsResponse>(
        `/optimization/recommendations${buildQueryString({
          month,
          lowUtilizationThreshold,
        })}`,
      ),
  });

  const data = optQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cost Optimization & Governance"
        description="Deterministic, explainable FinOps rules evaluating idle resources, low utilization, stopped waste, and spend concentration."
        badge={<Badge tone="emerald">Deterministic Rules</Badge>}
      />

      {/* Configurable Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Evaluation Month (IST)"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)} ({m})
              </option>
            ))}
          </Select>

          <Input
            label="Low Utilization Threshold (%)"
            type="number"
            min={1}
            max={100}
            value={thresholdInput}
            onChange={(e) => setThresholdInput(e.target.value)}
            hint="Running resources with fresh telemetry (<=14d) below this % are flagged"
          />
        </CardContent>
      </Card>

      {optQuery.isPending ? (
        <LoadingSkeleton rows={5} />
      ) : optQuery.isError ? (
        <ErrorState
          message={
            optQuery.error instanceof ApiError
              ? optQuery.error.message
              : 'Failed to evaluate optimization recommendations'
          }
          onRetry={() => void optQuery.refetch()}
        />
      ) : data ? (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Eligible Upper-Bound Monthly Savings
                  </span>
                  <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                  <CurrencyDisplay minor={data.totalPotentialMonthlySavingsMinor} />
                  <span className="text-xs font-normal text-slate-500">/mo</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {data.savingsEligibleCount} cost-saving resource recommendation(s)
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Concentration Governance Risks
                  </span>
                  <ShieldAlert className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                </div>
                <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {data.concentrationRiskCount}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Projects accounting for &ge;50% of monthly spend (0 direct savings)
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Methodology Disclaimer */}
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <div>
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                Savings Methodology &amp; Guardrails
              </p>
              <p className="mt-0.5 leading-relaxed">{data.methodology}</p>
            </div>
          </div>

          {/* Recommendations List */}
          {data.items.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="h-5 w-5" />}
              title="No optimization flags found"
              description={`All active resources and project allocations look healthy for ${formatMonthLabel(month)} at the ${data.lowUtilizationThreshold}% threshold.`}
            />
          ) : (
            <div className="space-y-4">
              {data.items.map((item) => (
                <Card key={`${item.rule}-${item.targetId}`}>
                  <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={item.category === 'cost_savings' ? 'emerald' : 'sky'}
                        >
                          {RULE_LABELS[item.rule]}
                        </Badge>
                        <StatusBadge status={item.severity} />
                        {item.provider && <ProviderBadge provider={item.provider} />}
                        {item.category === 'cost_savings' && (
                          <span className="text-xs text-slate-500 tabular-nums">
                            Up to {item.savingsUpperBoundPct}% savings
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </h3>

                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>Rationale:</strong> {item.rationale}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>Recommended Action:</strong> {item.recommendedAction}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <div className="text-right">
                        <p className="text-[11px] uppercase tracking-wider text-slate-400">
                          {item.category === 'cost_savings'
                            ? 'Est. Savings/mo'
                            : 'Governance Flag'}
                        </p>
                        <p
                          className={`text-base font-bold ${
                            item.potentialMonthlySavingsMinor > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {item.potentialMonthlySavingsMinor > 0 ? (
                            <CurrencyDisplay minor={item.potentialMonthlySavingsMinor} />
                          ) : (
                            'Review Allocation'
                          )}
                        </p>
                      </div>

                      <Link
                        to={
                          item.targetType === 'resource'
                            ? `/resources/${item.targetId}`
                            : '/projects'
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                      >
                        Inspect {item.targetType} <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
