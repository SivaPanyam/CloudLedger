import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CurrencyDisplay } from '../components/ui/CurrencyDisplay';
import { DataTable, type DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { ProviderBadge } from '../components/ui/ProviderBadge';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  ApiError,
  apiDelete,
  apiGet,
  apiGetWithMeta,
  buildQueryString,
} from '../lib/api';
import { formatIstDate, formatIstDateTime } from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import type { CloudResource, Expense, PaginationMeta, Project } from '../lib/types';

export function ResourceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const resourceQuery = useQuery({
    queryKey: queryKeys.resources.detail(id ?? ''),
    queryFn: () => apiGet<CloudResource>(`/resources/${id}`),
    enabled: Boolean(id),
  });

  const projectQuery = useQuery({
    queryKey: queryKeys.projects.detail(resourceQuery.data?.projectId ?? ''),
    queryFn: () => apiGet<Project>(`/projects/${resourceQuery.data?.projectId}`),
    enabled: Boolean(resourceQuery.data?.projectId),
  });

  const linkedExpensesQuery = useQuery({
    queryKey: queryKeys.expenses.list({ resourceId: id, limit: 10 }),
    queryFn: () =>
      apiGetWithMeta<Expense[], PaginationMeta>(
        `/expenses${buildQueryString({ resourceId: id, limit: 10, page: 1 })}`,
      ),
    enabled: Boolean(id),
  });

  const deleteMutation = useMutation({
    mutationFn: () => apiDelete<{ deletedId: string }>(`/resources/${id}`),
    onSuccess: () => {
      toast.success('Resource deleted');
      void queryClient.invalidateQueries({ queryKey: queryKeys.resources.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      navigate('/resources');
    },
    onError: (err) => {
      setDeleteError(
        err instanceof ApiError ? err.message : 'Unable to delete resource.',
      );
    },
  });

  if (resourceQuery.isPending) {
    return <LoadingSkeleton rows={6} />;
  }

  if (resourceQuery.isError || !resourceQuery.data) {
    return (
      <ErrorState
        message={
          resourceQuery.error instanceof ApiError
            ? resourceQuery.error.message
            : 'Resource not found'
        }
        onRetry={() => void resourceQuery.refetch()}
      />
    );
  }

  const res = resourceQuery.data;
  const linkedExpenses = linkedExpensesQuery.data?.data ?? [];

  const expenseColumns: DataTableColumn<Expense>[] = [
    {
      key: 'date',
      header: 'Date (IST)',
      render: (e) => <span className="text-xs">{formatIstDate(e.incurredAt)}</span>,
    },
    {
      key: 'description',
      header: 'Description',
      render: (e) => <span className="font-medium">{e.description}</span>,
    },
    {
      key: 'category',
      header: 'Category',
      render: (e) => <Badge>{e.category}</Badge>,
    },
    {
      key: 'amount',
      header: 'Actual Amount',
      align: 'right',
      render: (e) => (
        <span className="font-semibold">
          <CurrencyDisplay minor={e.amountMinor} />
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={res.name}
        description={`${res.resourceType} · ${res.region}`}
        badge={
          <div className="flex items-center gap-2">
            <ProviderBadge provider={res.provider} />
            <StatusBadge status={res.status} />
          </div>
        }
        actions={
          <>
            <Link to="/resources">
              <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Back
              </Button>
            </Link>
            <Link to={`/resources/${res._id}/edit`}>
              <Button variant="outline" leftIcon={<Pencil className="h-4 w-4" />}>
                Edit
              </Button>
            </Link>
            <Button
              variant="danger"
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
            >
              Delete
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Resource Specifications" />
          <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Project</p>
              <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {projectQuery.data?.name ?? res.projectId}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                External Resource ID
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-900 dark:text-slate-100">
                {res.externalResourceId ?? '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Estimated Monthly Run-Rate
              </p>
              <p className="mt-0.5 text-base font-bold text-teal-700 dark:text-teal-400">
                <CurrencyDisplay minor={res.estimatedMonthlyCostMinor} />
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Utilization Telemetry
              </p>
              <p className="mt-0.5 font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {res.utilizationPercentage !== null
                  ? `${res.utilizationPercentage}%`
                  : 'Not measured'}
                {res.utilizationMeasuredAt && (
                  <span className="ml-2 text-xs text-slate-500">
                    ({formatIstDateTime(res.utilizationMeasuredAt)})
                  </span>
                )}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tags</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {res.tags.length === 0 ? (
                  <span className="text-xs text-slate-400">No tags</span>
                ) : (
                  res.tags.map((tag) => <Badge key={tag}>{tag}</Badge>)
                )}
              </div>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">Notes</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {res.notes || 'No notes recorded.'}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Lifecycle Timestamps" />
          <CardContent className="space-y-3 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">Created (IST)</p>
              <p className="mt-0.5 font-medium">{formatIstDateTime(res.createdAt)}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Last Updated (IST)</p>
              <p className="mt-0.5 font-medium">{formatIstDateTime(res.updatedAt)}</p>
            </div>
            {res.terminatedAt && (
              <div>
                <p className="text-slate-500 dark:text-slate-400">Terminated (IST)</p>
                <p className="mt-0.5 font-medium text-rose-600 dark:text-rose-400">
                  {formatIstDateTime(res.terminatedAt)}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Linked Recorded Expenses"
          subtitle="Actual expenditure entries referencing this resource"
        />
        <CardContent>
          {linkedExpensesQuery.isPending ? (
            <LoadingSkeleton rows={3} />
          ) : linkedExpenses.length === 0 ? (
            <EmptyState
              title="No expenses linked directly to this resource"
              description="Expenses can optionally reference a specific cloud resource."
            />
          ) : (
            <DataTable
              columns={expenseColumns}
              rows={linkedExpenses}
              getRowKey={(e) => e._id}
            />
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete Resource"
        description={`Delete "${res.name}"? If any expenses reference this resource, deletion will be blocked (409).`}
        confirmLabel="Delete Resource"
        loading={deleteMutation.isPending}
        errorMessage={deleteError}
      />
    </div>
  );
}
