import { useQuery } from '@tanstack/react-query';
import { Activity, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { Select } from '../components/ui/Select';
import { ApiError, apiGetWithMeta, buildQueryString } from '../lib/api';
import { formatIstDateTime } from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import type { ActivityLogItem, PaginationMeta } from '../lib/types';

const ENTITY_TYPES = [
  { value: '', label: 'All Categories' },
  { value: 'expense', label: 'Expenses' },
  { value: 'resource', label: 'Cloud Resources' },
  { value: 'budget', label: 'Budgets' },
  { value: 'alert', label: 'Budget Alerts' },
  { value: 'project', label: 'Projects' },
  { value: 'import_batch', label: 'CSV Imports' },
  { value: 'user', label: 'Account & Security' },
];

export function ActivityPage() {
  const [entityType, setEntityType] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);

  const params = {
    entityType: entityType || undefined,
    page,
    limit: 25,
  };

  const activityQuery = useQuery({
    queryKey: queryKeys.activity.list(params),
    queryFn: () =>
      apiGetWithMeta<ActivityLogItem[], PaginationMeta>(
        `/activity${buildQueryString(params)}`,
      ),
  });

  const rawItems = activityQuery.data?.data ?? [];
  const items = actionFilter
    ? rawItems.filter((item) =>
        item.action.toLowerCase().includes(actionFilter.toLowerCase()),
      )
    : rawItems;
  const meta = activityQuery.data?.meta;

  const uniqueActions = [...new Set(rawItems.map((i) => i.action))];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity Audit Log"
        description="Chronological record of FinOps mutations, CSV imports, alert acknowledgements, and security events."
      />

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Category (Entity Type)"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setActionFilter('');
              setPage(1);
            }}
          >
            {ENTITY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>

          <Select
            label="Action (on current page)"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          >
            <option value="">All Actions</option>
            {uniqueActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {activityQuery.isPending ? (
        <LoadingSkeleton rows={6} />
      ) : activityQuery.isError ? (
        <ErrorState
          message={
            activityQuery.error instanceof ApiError
              ? activityQuery.error.message
              : 'Failed to load activity log'
          }
          onRetry={() => void activityQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title="No activity events found"
          description="Workspace actions such as expense creation, CSV imports, and budget updates appear here."
        />
      ) : (
        <Card>
          <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {items.map((item) => (
              <div
                key={item._id}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="indigo">{item.entityType}</Badge>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      {item.action}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {item.description}
                  </p>
                </div>
                <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {formatIstDateTime(item.createdAt)}
                </span>
              </div>
            ))}

            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between px-5 py-3 text-xs text-slate-500 dark:text-slate-400">
                <span className="tabular-nums">
                  Page {meta.page} of {meta.totalPages} ({meta.total} events)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!meta.hasPrevPage}
                    onClick={() => setPage((p) => p - 1)}
                    leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!meta.hasNextPage}
                    onClick={() => setPage((p) => p + 1)}
                    rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
