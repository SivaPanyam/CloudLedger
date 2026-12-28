import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { ErrorState } from '../components/ui/ErrorState';
import { Input } from '../components/ui/Input';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { Select } from '../components/ui/Select';
import {
  ApiError,
  apiGet,
  apiGetWithMeta,
  apiPatch,
  apiPost,
  buildQueryString,
} from '../lib/api';
import { formatMonthLabel, getCurrentIstMonth, getRecentMonths } from '../lib/dates';
import { isValidRupeeInput, minorToRupeeInput, parseRupeesToMinor } from '../lib/money';
import { queryKeys } from '../lib/queryKeys';
import {
  ALERT_THRESHOLDS,
  CLOUD_PROVIDERS,
  type Budget,
  type PaginationMeta,
  type Project,
} from '../lib/types';

const budgetFormSchema = z.object({
  name: z.string().trim().min(1, 'Budget name is required').max(120),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Valid YYYY-MM month required'),
  projectId: z.string(),
  provider: z.string(),
  monthlyLimitInr: z
    .string()
    .trim()
    .refine((v) => isValidRupeeInput(v, false), {
      message: 'Enter a positive INR limit (e.g. 50000.00)',
    }),
  threshold80: z.boolean(),
  threshold90: z.boolean(),
  threshold100: z.boolean(),
}).refine((data) => data.threshold80 || data.threshold90 || data.threshold100, {
  path: ['threshold80'],
  message: 'Select at least one alert threshold',
});

type BudgetFormValues = z.infer<typeof budgetFormSchema>;

export function BudgetFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const monthOptions = getRecentMonths(12);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.list({ status: 'active', limit: 100 }),
    queryFn: () =>
      apiGetWithMeta<Project[], PaginationMeta>(
        `/projects${buildQueryString({ status: 'active', limit: 100, sort: 'name' })}`,
      ),
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.budgets.detail(id ?? ''),
    queryFn: () => apiGet<Budget>(`/budgets/${id}`),
    enabled: isEdit,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BudgetFormValues>({
    resolver: zodResolver(budgetFormSchema),
    defaultValues: {
      name: '',
      month: getCurrentIstMonth(),
      projectId: '',
      provider: '',
      monthlyLimitInr: '',
      threshold80: true,
      threshold90: true,
      threshold100: true,
    },
  });

  useEffect(() => {
    if (isEdit && detailQuery.data) {
      const b = detailQuery.data;
      reset({
        name: b.name,
        month: b.month,
        projectId: b.projectId ?? '',
        provider: b.provider ?? '',
        monthlyLimitInr: minorToRupeeInput(b.monthlyLimitMinor),
        threshold80: b.thresholdPercentages.includes(80),
        threshold90: b.thresholdPercentages.includes(90),
        threshold100: b.thresholdPercentages.includes(100),
      });
    }
  }, [isEdit, detailQuery.data, reset]);

  const saveMutation = useMutation({
    mutationFn: async (values: BudgetFormValues) => {
      const thresholdPercentages = ALERT_THRESHOLDS.filter((t) => {
        if (t === 80) return values.threshold80;
        if (t === 90) return values.threshold90;
        return values.threshold100;
      });
      const monthlyLimitMinor = parseRupeesToMinor(values.monthlyLimitInr);

      if (isEdit && id) {
        return apiPatch<Budget>(`/budgets/${id}`, {
          name: values.name,
          monthlyLimitMinor,
          thresholdPercentages,
        });
      }

      return apiPost<Budget>('/budgets', {
        name: values.name,
        month: values.month,
        projectId: values.projectId || null,
        provider: values.provider || null,
        monthlyLimitMinor,
        thresholdPercentages,
      });
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Budget updated' : 'Budget created');
      void queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      navigate('/budgets');
    },
    onError: (err) => {
      setServerError(err instanceof ApiError ? err.message : 'Failed to save budget');
    },
  });

  if (isEdit && detailQuery.isPending) {
    return <LoadingSkeleton rows={5} />;
  }

  if (isEdit && detailQuery.isError) {
    return (
      <ErrorState
        message={
          detailQuery.error instanceof ApiError
            ? detailQuery.error.message
            : 'Budget not found'
        }
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  const projects = projectsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit Monthly Budget' : 'Create Monthly Budget'}
        description="Set INR spend limits globally, per project, or per cloud provider with automated threshold alerts."
        actions={
          <Link to="/budgets">
            <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />}>
              Back to Budgets
            </Button>
          </Link>
        }
      />

      <Card>
        <CardContent>
          <form
            onSubmit={handleSubmit((values) => {
              setServerError(null);
              saveMutation.mutate(values);
            })}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Budget Name"
                placeholder="e.g. Core Platform AWS Monthly Cap"
                error={errors.name?.message}
                {...register('name')}
              />

              <Input
                label="Monthly Limit (INR)"
                placeholder="e.g. 50000.00"
                hint="Positive INR amount (stored as integer paise)"
                error={errors.monthlyLimitInr?.message}
                {...register('monthlyLimitInr')}
              />

              <Select
                label="Billing Month (IST)"
                disabled={isEdit}
                error={errors.month?.message}
                {...register('month')}
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)} ({m})
                  </option>
                ))}
              </Select>

              <Select
                label="Project Scope"
                disabled={isEdit}
                hint={isEdit ? 'Scope cannot be changed after creation' : undefined}
                {...register('projectId')}
              >
                <option value="">All Projects (Global)</option>
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </Select>

              <Select
                label="Provider Scope"
                disabled={isEdit}
                hint={isEdit ? 'Scope cannot be changed after creation' : undefined}
                {...register('provider')}
              >
                <option value="">All Cloud Providers</option>
                {CLOUD_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p.toUpperCase()}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Alert Thresholds
              </p>
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    {...register('threshold80')}
                  />
                  80% (Warning)
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    {...register('threshold90')}
                  />
                  90% (High)
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    {...register('threshold100')}
                  />
                  100% (Critical / Exceeded)
                </label>
              </div>
              {errors.threshold80?.message && (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {errors.threshold80.message}
                </p>
              )}
            </div>

            {serverError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {serverError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <Link to="/budgets">
                <Button variant="outline">Cancel</Button>
              </Link>
              <Button type="submit" loading={isSubmitting || saveMutation.isPending}>
                {isEdit ? 'Save Changes' : 'Create Budget'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
