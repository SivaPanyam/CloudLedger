import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Pencil,
  Plus,
  ReceiptIndianRupee,
  Trash2,
  Upload,
} from 'lucide-react';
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
import {
  ApiError,
  apiDelete,
  apiDownloadFile,
  apiGet,
  apiGetWithMeta,
  buildQueryString,
} from '../lib/api';
import {
  formatIstDate,
  formatMonthLabel,
  getCurrentIstMonth,
  getRecentMonths,
} from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import {
  CLOUD_PROVIDERS,
  type CloudProvider,
  type Expense,
  type ExpenseSource,
  type ExpenseSummary,
  type PaginationMeta,
  type Project,
} from '../lib/types';

export function ExpensesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [month, setMonth] = useState(getCurrentIstMonth);
  const [provider, setProvider] = useState<CloudProvider | ''>('');
  const [projectId, setProjectId] = useState('');
  const [source, setSource] = useState<ExpenseSource | ''>('');
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [page, setPage] = useState(1);

  const [exporting, setExporting] = useState(false);
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setSearch(searchParams.get('q') ?? '');
  }, [searchParams]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const monthOptions = getRecentMonths(12);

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
    month: month || undefined,
    provider: provider || undefined,
    projectId: projectId || undefined,
    source: source || undefined,
    search: debouncedSearch || undefined,
    page,
    limit: 20,
    sortBy: 'incurredAt',
    sortOrder: 'desc',
  };

  const expensesQuery = useQuery({
    queryKey: queryKeys.expenses.list(listParams),
    queryFn: () =>
      apiGetWithMeta<Expense[], PaginationMeta>(
        `/expenses${buildQueryString(listParams)}`,
      ),
  });

  const summaryParams = {
    month: month || getCurrentIstMonth(),
    provider: provider || undefined,
    projectId: projectId || undefined,
  };

  const summaryQuery = useQuery({
    queryKey: queryKeys.expenses.summary(summaryParams),
    queryFn: () =>
      apiGet<ExpenseSummary>(`/expenses/summary${buildQueryString(summaryParams)}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete<{ deletedId: string }>(`/expenses/${id}`),
    onSuccess: () => {
      toast.success('Expense deleted and alerts recalculated');
      setDeletingExpense(null);
      setDeleteError(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
    },
    onError: (err) => {
      setDeleteError(err instanceof ApiError ? err.message : 'Failed to delete expense.');
    },
  });

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const qs = buildQueryString({
        month: month || undefined,
        provider: provider || undefined,
        projectId: projectId || undefined,
        source: source || undefined,
        search: debouncedSearch || undefined,
      });
      await apiDownloadFile(`/expenses/export${qs}`, 'cloudledger-expenses.csv');
      toast.success('Expenses CSV downloaded');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'CSV export failed');
    } finally {
      setExporting(false);
    }
  };

  const columns: DataTableColumn<Expense>[] = [
    {
      key: 'date',
      header: 'Date (IST)',
      render: (e) => (
        <span className="text-xs whitespace-nowrap text-slate-600 dark:text-slate-300">
          {formatIstDate(e.incurredAt)}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'Description',
      render: (e) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900 dark:text-slate-100">
            {e.description}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {projectMap.get(e.projectId) ?? 'Unknown Project'} ·{' '}
            <span className="capitalize">{e.category}</span>
          </p>
        </div>
      ),
    },
    {
      key: 'provider',
      header: 'Provider',
      render: (e) => <ProviderBadge provider={e.provider} />,
    },
    {
      key: 'source',
      header: 'Source',
      render: (e) => <StatusBadge status={e.source} />,
    },
    {
      key: 'amount',
      header: 'Actual Amount',
      align: 'right',
      render: (e) => (
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          <CurrencyDisplay minor={e.amountMinor} />
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (e) => (
        <div className="flex items-center justify-end gap-1">
          <Link to={`/expenses/${e._id}/edit`}>
            <Button variant="ghost" size="sm" aria-label={`Edit ${e.description}`}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDeleteError(null);
              setDeletingExpense(e);
            }}
            aria-label={`Delete ${e.description}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
          </Button>
        </div>
      ),
    },
  ];

  const items = expensesQuery.data?.data ?? [];
  const meta = expensesQuery.data?.meta;
  const summary = summaryQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expense Ledger"
        description="Recorded cloud expenditure in INR. All entries are attributed to IST billing months."
        badge={<Badge tone="indigo">Actual Expenditure</Badge>}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              loading={exporting}
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() => void handleExportCsv()}
            >
              Export CSV
            </Button>
            <Link to="/expenses/import">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Upload className="h-3.5 w-3.5" />}
              >
                Import CSV
              </Button>
            </Link>
            <Link to="/expenses/new">
              <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Add Expense
              </Button>
            </Link>
          </>
        }
      />

      {/* Monthly Summary Bar */}
      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="py-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {formatMonthLabel(summary.month)} Total Spend
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                <CurrencyDisplay minor={summary.totalMinor} />
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Recorded Entries
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {summary.count}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Top Category
              </p>
              <p className="mt-1 text-xl font-bold capitalize text-indigo-600 dark:text-indigo-400">
                {summary.byCategory[0]?.category ?? '—'}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            label="Search description or category"
            placeholder="e.g. EC2, bandwidth..."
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
            label="Billing Month (IST)"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Months</option>
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)} ({m})
              </option>
            ))}
          </Select>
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
            label="Source"
            value={source}
            onChange={(e) => {
              setSource(e.target.value as ExpenseSource | '');
              setPage(1);
            }}
          >
            <option value="">All Sources</option>
            <option value="manual">Manual</option>
            <option value="csv">CSV Import</option>
            <option value="demo">Demo Seed</option>
          </Select>
        </CardContent>
      </Card>

      {expensesQuery.isPending ? (
        <LoadingSkeleton rows={6} />
      ) : expensesQuery.isError ? (
        <ErrorState
          message={
            expensesQuery.error instanceof ApiError
              ? expensesQuery.error.message
              : 'Failed to load expenses'
          }
          onRetry={() => void expensesQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ReceiptIndianRupee className="h-5 w-5" />}
          title="No expenses recorded"
          description="Record manual cloud charges or import billing CSV files to populate your ledger."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/expenses/new">
                <Button size="sm">Record Expense</Button>
              </Link>
              <Link to="/expenses/import">
                <Button variant="outline" size="sm">
                  Import CSV
                </Button>
              </Link>
            </div>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          getRowKey={(e) => e._id}
          meta={meta}
          onPageChange={setPage}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingExpense)}
        onClose={() => {
          setDeletingExpense(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (deletingExpense) {
            deleteMutation.mutate(deletingExpense._id);
          }
        }}
        title="Delete Expense Entry"
        description={`Delete "${deletingExpense?.description ?? ''}"? Budget utilization and threshold alerts for that billing month will be recalculated automatically.`}
        confirmLabel="Delete Expense"
        loading={deleteMutation.isPending}
        errorMessage={deleteError}
      />
    </div>
  );
}
