import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Pencil, Plus, Server, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CurrencyDisplay } from '../components/ui/CurrencyDisplay';
import { DataTable, type DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Input } from '../components/ui/Input';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { ProviderBadge } from '../components/ui/ProviderBadge';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { ApiError, apiDelete, apiGetWithMeta, buildQueryString } from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import {
  CLOUD_PROVIDERS,
  RESOURCE_STATUSES,
  type CloudProvider,
  type CloudResource,
  type PaginationMeta,
  type Project,
  type ResourceStatus,
} from '../lib/types';

export function ResourcesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [provider, setProvider] = useState<CloudProvider | ''>('');
  const [status, setStatus] = useState<ResourceStatus | 'all'>('all');
  const [projectId, setProjectId] = useState('');
  const [sortBy, setSortBy] = useState<
    'createdAt' | 'estimatedMonthlyCostMinor' | 'name' | 'status'
  >('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [deletingResource, setDeletingResource] = useState<CloudResource | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const q = searchParams.get('q') ?? '';
    setSearch(q);
  }, [searchParams]);

  const debouncedSearch = useDebouncedValue(search, 300);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.list({ status: 'all', limit: 100 }),
    queryFn: () =>
      apiGetWithMeta<Project[], PaginationMeta>(
        `/projects${buildQueryString({ status: 'all', limit: 100, sort: 'name' })}`,
      ),
  });

  const projectMap = new Map(
    (projectsQuery.data?.data ?? []).map((p) => [p._id, p.name]),
  );

  const listParams = {
    search: debouncedSearch || undefined,
    provider: provider || undefined,
    status: status === 'all' ? undefined : status,
    projectId: projectId || undefined,
    sortBy,
    sortOrder,
    page,
    limit: 20,
  };

  const resourcesQuery = useQuery({
    queryKey: queryKeys.resources.list(listParams),
    queryFn: () =>
      apiGetWithMeta<CloudResource[], PaginationMeta>(
        `/resources${buildQueryString(listParams)}`,
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete<{ deletedId: string }>(`/resources/${id}`),
    onSuccess: () => {
      toast.success('Resource deleted');
      setDeletingResource(null);
      setDeleteError(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.resources.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.optimization.all });
    },
    onError: (err) => {
      setDeleteError(
        err instanceof ApiError
          ? err.message
          : 'Failed to delete cloud resource.',
      );
    },
  });

  const columns: DataTableColumn<CloudResource>[] = [
    {
      key: 'name',
      header: 'Resource',
      render: (res) => (
        <div>
          <Link
            to={`/resources/${res._id}`}
            className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
          >
            {res.name}
          </Link>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {res.resourceType} · {res.region}
          </p>
        </div>
      ),
    },
    {
      key: 'project',
      header: 'Project',
      render: (res) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">
          {projectMap.get(res.projectId) ?? '—'}
        </span>
      ),
    },
    {
      key: 'provider',
      header: 'Provider',
      render: (res) => <ProviderBadge provider={res.provider} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (res) => <StatusBadge status={res.status} />,
    },
    {
      key: 'utilization',
      header: 'Utilization',
      align: 'right',
      render: (res) => (
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {res.utilizationPercentage !== null
            ? `${res.utilizationPercentage.toFixed(0)}%`
            : '—'}
        </span>
      ),
    },
    {
      key: 'estimatedCost',
      header: 'Est. Monthly Cost',
      align: 'right',
      render: (res) => (
        <span className="font-semibold text-teal-700 dark:text-teal-400">
          <CurrencyDisplay minor={res.estimatedMonthlyCostMinor} />
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (res) => (
        <div className="flex items-center justify-end gap-1">
          <Link to={`/resources/${res._id}`}>
            <Button variant="ghost" size="sm" aria-label={`Inspect ${res.name}`}>
              <Eye className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <Link to={`/resources/${res._id}/edit`}>
            <Button variant="ghost" size="sm" aria-label={`Edit ${res.name}`}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDeleteError(null);
              setDeletingResource(res);
            }}
            aria-label={`Delete ${res.name}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
          </Button>
        </div>
      ),
    },
  ];

  const items = resourcesQuery.data?.data ?? [];
  const meta = resourcesQuery.data?.meta;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cloud Resources"
        description="Inventory of provisioned infrastructure and estimated monthly run-rates (kept separate from actual ledger expenses)."
        badge={<Badge tone="indigo">Inventory Estimates</Badge>}
        actions={
          <Link to="/resources/new">
            <Button leftIcon={<Plus className="h-4 w-4" />}>Add Resource</Button>
          </Link>
        }
      />

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            label="Search name, type, region, tag"
            placeholder="e.g. ec2, ap-south-1..."
            value={search}
            onChange={(e) => {
              const val = e.target.value;
              setSearch(val);
              setPage(1);
              if (searchParams.has('q')) {
                setSearchParams(val ? { q: val } : {});
              }
            }}
          />
          <Select
            label="Provider"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value as CloudProvider | '');
              setPage(1);
            }}
          >
            <option value="">All Providers</option>
            {CLOUD_PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p.toUpperCase()}
              </option>
            ))}
          </Select>
          <Select
            label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as ResourceStatus | 'all');
              setPage(1);
            }}
          >
            <option value="all">All Statuses</option>
            {RESOURCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>
          <Select
            label="Project"
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Projects</option>
            {(projectsQuery.data?.data ?? []).map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select
            label="Sort"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, order] = e.target.value.split(':') as [
                typeof sortBy,
                typeof sortOrder,
              ];
              setSortBy(field);
              setSortOrder(order);
              setPage(1);
            }}
          >
            <option value="createdAt:desc">Newest first</option>
            <option value="estimatedMonthlyCostMinor:desc">Highest cost</option>
            <option value="estimatedMonthlyCostMinor:asc">Lowest cost</option>
            <option value="name:asc">Name (A-Z)</option>
            <option value="status:asc">Status</option>
          </Select>
        </CardContent>
      </Card>

      {resourcesQuery.isPending ? (
        <LoadingSkeleton rows={6} />
      ) : resourcesQuery.isError ? (
        <ErrorState
          message={
            resourcesQuery.error instanceof ApiError
              ? resourcesQuery.error.message
              : 'Failed to load resources'
          }
          onRetry={() => void resourcesQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Server className="h-5 w-5" />}
          title="No cloud resources match"
          description="Add your cloud instances, databases, and storage volumes to track estimated monthly costs and idle optimization candidates."
          action={
            <Link to="/resources/new">
              <Button leftIcon={<Plus className="h-4 w-4" />}>Add Resource</Button>
            </Link>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          getRowKey={(r) => r._id}
          meta={meta}
          onPageChange={setPage}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingResource)}
        onClose={() => {
          setDeletingResource(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (deletingResource) {
            deleteMutation.mutate(deletingResource._id);
          }
        }}
        title="Delete Cloud Resource"
        description={`Delete "${deletingResource?.name ?? ''}"? Resources linked to existing expense entries cannot be deleted to preserve ledger audit integrity.`}
        confirmLabel="Delete Resource"
        loading={deleteMutation.isPending}
        errorMessage={deleteError}
      />
    </div>
  );
}
