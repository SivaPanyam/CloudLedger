import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { Dialog } from '../components/ui/Dialog';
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
import { isValidRupeeInput, minorToRupeeInput, parseRupeesToMinor } from '../lib/money';
import { queryKeys } from '../lib/queryKeys';
import {
  CLOUD_PROVIDERS,
  RESOURCE_STATUSES,
  type CloudResource,
  type PaginationMeta,
  type Project,
} from '../lib/types';

const resourceFormSchema = z.object({
  projectId: z.string().min(1, 'Project is required'),
  name: z.string().trim().min(1, 'Resource name is required').max(120),
  resourceType: z.string().trim().min(1, 'Resource type is required').max(64),
  provider: z.enum(['aws', 'azure', 'gcp', 'other']),
  region: z.string().trim().min(1, 'Region is required').max(64),
  externalResourceId: z.string().trim().max(128),
  status: z.enum(['running', 'stopped', 'idle', 'terminated']),
  estimatedMonthlyCostInr: z
    .string()
    .trim()
    .refine((v) => isValidRupeeInput(v, true), {
      message: 'Enter a valid non-negative INR amount (e.g. 4500.00)',
    }),
  utilizationPercentage: z
    .string()
    .trim()
    .refine(
      (v) => {
        if (v === '') return true;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 && n <= 100;
      },
      { message: 'Utilization must be between 0 and 100' },
    ),
  tagsText: z.string().max(350),
  notes: z.string().trim().max(1000),
});

type ResourceFormValues = z.infer<typeof resourceFormSchema>;

const quickProjectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(100),
  description: z.string().trim().max(500),
});

type QuickProjectValues = z.infer<typeof quickProjectSchema>;

export function ResourceFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [projectModalOpen, setProjectModalOpen] = useState(false);

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.list({ status: 'active', limit: 100 }),
    queryFn: () =>
      apiGetWithMeta<Project[], PaginationMeta>(
        `/projects${buildQueryString({ status: 'active', limit: 100, sort: 'name' })}`,
      ),
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.resources.detail(id ?? ''),
    queryFn: () => apiGet<CloudResource>(`/resources/${id}`),
    enabled: isEdit,
  });

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ResourceFormValues>({
    resolver: zodResolver(resourceFormSchema),
    defaultValues: {
      projectId: '',
      name: '',
      resourceType: 'ec2',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: '',
      status: 'running',
      estimatedMonthlyCostInr: '0.00',
      utilizationPercentage: '',
      tagsText: '',
      notes: '',
    },
  });

  const quickProjectForm = useForm<QuickProjectValues>({
    resolver: zodResolver(quickProjectSchema),
    defaultValues: { name: '', description: '' },
  });

  useEffect(() => {
    if (isEdit && detailQuery.data) {
      const r = detailQuery.data;
      reset({
        projectId: r.projectId,
        name: r.name,
        resourceType: r.resourceType,
        provider: r.provider,
        region: r.region,
        externalResourceId: r.externalResourceId ?? '',
        status: r.status,
        estimatedMonthlyCostInr: minorToRupeeInput(r.estimatedMonthlyCostMinor),
        utilizationPercentage:
          r.utilizationPercentage !== null ? String(r.utilizationPercentage) : '',
        tagsText: r.tags.join(', '),
        notes: r.notes ?? '',
      });
    }
  }, [isEdit, detailQuery.data, reset]);

  const createProjectMutation = useMutation({
    mutationFn: (values: QuickProjectValues) => apiPost<Project>('/projects', values),
    onSuccess: (created) => {
      toast.success(`Project "${created.name}" created`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      setValue('projectId', created._id, { shouldValidate: true });
      setProjectModalOpen(false);
      quickProjectForm.reset();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to create project');
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (values: ResourceFormValues) => {
      const tags = values.tagsText
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
        .slice(0, 10);

      const utilTrimmed = values.utilizationPercentage.trim();
      const utilizationPercentage = utilTrimmed === '' ? null : Number(utilTrimmed);

      let utilizationMeasuredAt: string | null = null;
      if (utilizationPercentage !== null) {
        if (
          isEdit &&
          detailQuery.data &&
          detailQuery.data.utilizationPercentage === utilizationPercentage
        ) {
          utilizationMeasuredAt = detailQuery.data.utilizationMeasuredAt;
        } else {
          utilizationMeasuredAt = new Date().toISOString();
        }
      }

      const payload = {
        projectId: values.projectId,
        name: values.name,
        resourceType: values.resourceType.toLowerCase(),
        provider: values.provider,
        region: values.region,
        externalResourceId: values.externalResourceId.trim() || null,
        status: values.status,
        estimatedMonthlyCostMinor: parseRupeesToMinor(values.estimatedMonthlyCostInr),
        utilizationPercentage,
        utilizationMeasuredAt,
        tags,
        notes: values.notes,
      };

      if (isEdit && id) {
        return apiPatch<CloudResource>(`/resources/${id}`, payload);
      }
      return apiPost<CloudResource>('/resources', payload);
    },
    onSuccess: (saved) => {
      toast.success(isEdit ? 'Resource updated' : 'Resource added');
      void queryClient.invalidateQueries({ queryKey: queryKeys.resources.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.optimization.all });
      navigate(`/resources/${saved._id}`);
    },
    onError: (err) => {
      setServerError(err instanceof ApiError ? err.message : 'Failed to save resource');
    },
  });

  if (isEdit && detailQuery.isPending) {
    return <LoadingSkeleton rows={6} />;
  }

  if (isEdit && detailQuery.isError) {
    return (
      <ErrorState
        message={
          detailQuery.error instanceof ApiError
            ? detailQuery.error.message
            : 'Resource not found'
        }
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  const projects = projectsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit Cloud Resource' : 'Add Cloud Resource'}
        description="Estimated monthly costs reflect provisioned capacity and do not modify actual expense records."
        actions={
          <Link to="/resources">
            <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />}>
              Back to Resources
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
              <div className="flex items-end gap-2">
                <Select
                  label="Project"
                  error={errors.projectId?.message}
                  {...register('projectId')}
                >
                  <option value="">Select active project...</option>
                  {projects.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setProjectModalOpen(true)}
                  title="Create new project"
                  className="shrink-0"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>

              <Input
                label="Resource Name"
                placeholder="e.g. api-gateway-prod-01"
                error={errors.name?.message}
                {...register('name')}
              />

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
                label="Resource Type"
                placeholder="e.g. ec2, rds, aks, gke, s3"
                error={errors.resourceType?.message}
                {...register('resourceType')}
              />

              <Input
                label="Region"
                placeholder="e.g. ap-south-1, centralindia"
                error={errors.region?.message}
                {...register('region')}
              />

              <Select
                label="Operational Status"
                error={errors.status?.message}
                {...register('status')}
              >
                {RESOURCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </Select>

              <Input
                label="Estimated Monthly Cost (INR)"
                placeholder="e.g. 12500.00"
                hint="Up to 2 decimal places (stored as integer paise)"
                error={errors.estimatedMonthlyCostInr?.message}
                {...register('estimatedMonthlyCostInr')}
              />

              <Input
                label="Utilization % (optional)"
                placeholder="0 - 100"
                hint="Used by the Low Utilization optimization rule"
                error={errors.utilizationPercentage?.message}
                {...register('utilizationPercentage')}
              />

              <Input
                label="External Resource ID (optional)"
                placeholder="e.g. i-0a1b2c3d4e5f67890"
                error={errors.externalResourceId?.message}
                {...register('externalResourceId')}
              />

              <Input
                label="Tags (comma-separated, max 10)"
                placeholder="prod, backend, critical"
                error={errors.tagsText?.message}
                {...register('tagsText')}
              />
            </div>

            <Textarea
              label="Notes"
              placeholder="Instance sizing rationale, owner, or decommissioning notes..."
              error={errors.notes?.message}
              {...register('notes')}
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
              <Link to="/resources">
                <Button variant="outline">Cancel</Button>
              </Link>
              <Button type="submit" loading={isSubmitting || saveMutation.isPending}>
                {isEdit ? 'Save Changes' : 'Create Resource'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Dialog
        open={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        title="Quick Create Project"
        description="Create an active project and assign it to this resource."
      >
        <form
          onSubmit={quickProjectForm.handleSubmit((vals) =>
            createProjectMutation.mutate(vals),
          )}
          className="space-y-4"
        >
          <Input
            label="Project Name"
            placeholder="e.g. Analytics Data Lake"
            error={quickProjectForm.formState.errors.name?.message}
            {...quickProjectForm.register('name')}
          />
          <Textarea
            label="Description"
            placeholder="Optional description"
            error={quickProjectForm.formState.errors.description?.message}
            {...quickProjectForm.register('description')}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setProjectModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createProjectMutation.isPending}>
              Create Project
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
