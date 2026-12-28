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
import { Textarea } from '../components/ui/Textarea';
import {
  ApiError,
  apiGet,
  apiGetWithMeta,
  apiPatch,
  apiPost,
  buildQueryString,
} from '../lib/api';
import { getIstDateKey } from '../lib/dates';
import { isValidRupeeInput, minorToRupeeInput, parseRupeesToMinor } from '../lib/money';
import { queryKeys } from '../lib/queryKeys';
import {
  CLOUD_PROVIDERS,
  type CloudResource,
  type Expense,
  type PaginationMeta,
  type Project,
} from '../lib/types';

const expenseFormSchema = z.object({
  projectId: z.string().min(1, 'Project is required'),
  resourceId: z.string(),
  provider: z.enum(['aws', 'azure', 'gcp', 'other']),
  category: z.string().trim().min(1, 'Category is required').max(64),
  description: z.string().trim().min(1, 'Description is required').max(500),
  amountInr: z
    .string()
    .trim()
    .refine((v) => isValidRupeeInput(v, false), {
      message: 'Enter a positive INR amount (e.g. 4500.00)',
    }),
  incurredDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid YYYY-MM-DD date is required'),
});

type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

export function ExpenseFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.list({ status: 'active', limit: 100 }),
    queryFn: () =>
      apiGetWithMeta<Project[], PaginationMeta>(
        `/projects${buildQueryString({ status: 'active', limit: 100, sort: 'name' })}`,
      ),
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.expenses.detail(id ?? ''),
    queryFn: () => apiGet<Expense>(`/expenses/${id}`),
    enabled: isEdit,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: {
      projectId: '',
      resourceId: '',
      provider: 'aws',
      category: 'compute',
      description: '',
      amountInr: '',
      incurredDate: getIstDateKey(new Date()),
    },
  });

  const selectedProjectId = watch('projectId');

  const resourcesQuery = useQuery({
    queryKey: queryKeys.resources.list({
      projectId: selectedProjectId || undefined,
      limit: 100,
    }),
    queryFn: () =>
      apiGetWithMeta<CloudResource[], PaginationMeta>(
        `/resources${buildQueryString({ projectId: selectedProjectId, limit: 100 })}`,
      ),
    enabled: Boolean(selectedProjectId),
  });

  useEffect(() => {
    if (isEdit && detailQuery.data) {
      const e = detailQuery.data;
      reset({
        projectId: e.projectId,
        resourceId: e.resourceId ?? '',
        provider: e.provider,
        category: e.category,
        description: e.description,
        amountInr: minorToRupeeInput(e.amountMinor),
        incurredDate: getIstDateKey(new Date(e.incurredAt)),
      });
    }
  }, [isEdit, detailQuery.data, reset]);

  const saveMutation = useMutation({
    mutationFn: async (values: ExpenseFormValues) => {
      const payload = {
        projectId: values.projectId,
        resourceId: values.resourceId ? values.resourceId : null,
        provider: values.provider,
        category: values.category.toLowerCase(),
        description: values.description,
        amountMinor: parseRupeesToMinor(values.amountInr),
        incurredAt: values.incurredDate,
      };
      if (isEdit && id) {
        return apiPatch<Expense>(`/expenses/${id}`, payload);
      }
      return apiPost<Expense>('/expenses', payload);
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Expense updated' : 'Expense recorded');
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
      navigate('/expenses');
    },
    onError: (err) => {
      setServerError(err instanceof ApiError ? err.message : 'Failed to save expense');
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
            : 'Expense not found'
        }
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  const projects = projectsQuery.data?.data ?? [];
  const projectResources = resourcesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit Expense' : 'Record Manual Expense'}
        description="Log actual cloud billing charges in INR. Dates are mapped to Asia/Kolkata (IST) billing months."
        actions={
          <Link to="/expenses">
            <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />}>
              Back to Expenses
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
              <Select
                label="Project"
                error={errors.projectId?.message}
                {...register('projectId', {
                  onChange: () => {
                    setValue('resourceId', '');
                  },
                })}
              >
                <option value="">Select active project...</option>
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </Select>

              <Select
                label="Linked Cloud Resource (optional)"
                disabled={!selectedProjectId}
                error={errors.resourceId?.message}
                {...register('resourceId')}
              >
                <option value="">None (project-level expense)</option>
                {projectResources.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.name} ({r.provider.toUpperCase()} · {r.resourceType})
                  </option>
                ))}
              </Select>

              <Select
                label="Cloud Provider"
                error={errors.provider?.message}
                {...register('provider')}
              >
                {CLOUD_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p.toUpperCase()}
                  </option>
                ))}
              </Select>

              <Input
                label="Category"
                placeholder="e.g. compute, database, storage, network"
                error={errors.category?.message}
                {...register('category')}
              />

              <Input
                label="Amount (INR)"
                placeholder="e.g. 4500.00"
                hint="Positive decimal up to 2 decimal places"
                error={errors.amountInr?.message}
                {...register('amountInr')}
              />

              <Input
                label="Incurred Date (IST)"
                type="date"
                error={errors.incurredDate?.message}
                {...register('incurredDate')}
              />
            </div>

            <Textarea
              label="Description"
              placeholder="e.g. EC2 m6i.large monthly compute invoice"
              error={errors.description?.message}
              {...register('description')}
            />

            {serverError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {serverError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <Link to="/expenses">
                <Button variant="outline">Cancel</Button>
              </Link>
              <Button type="submit" loading={isSubmitting || saveMutation.isPending}>
                {isEdit ? 'Save Changes' : 'Record Expense'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
