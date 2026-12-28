import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  FolderKanban,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../components/ui/DataTable';
import { Dialog } from '../components/ui/Dialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Input } from '../components/ui/Input';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Textarea } from '../components/ui/Textarea';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  ApiError,
  apiDelete,
  apiGetWithMeta,
  apiPatch,
  apiPost,
  buildQueryString,
} from '../lib/api';
import { formatIstDate } from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import type { PaginationMeta, Project } from '../lib/types';

const projectFormSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(100, 'Max 100 characters'),
  description: z.string().trim().max(500, 'Max 500 characters'),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export function ProjectsPage() {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'name' | '-name' | 'createdAt' | '-createdAt'>('-createdAt');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 300);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const queryParams = {
    status: statusFilter,
    search: debouncedSearch || undefined,
    sort,
    page,
    limit: 20,
  };

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects.list(queryParams),
    queryFn: () =>
      apiGetWithMeta<Project[], PaginationMeta>(
        `/projects${buildQueryString(queryParams)}`,
      ),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: { name: '', description: '' },
  });

  const openCreateModal = () => {
    setEditingProject(null);
    reset({ name: '', description: '' });
    setDialogOpen(true);
  };

  const openEditModal = (project: Project) => {
    setEditingProject(project);
    reset({ name: project.name, description: project.description ?? '' });
    setDialogOpen(true);
  };

  const invalidateAllProjectQueries = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
  };

  const saveMutation = useMutation({
    mutationFn: async (values: ProjectFormValues) => {
      if (editingProject) {
        return apiPatch<Project>(`/projects/${editingProject._id}`, values);
      }
      return apiPost<Project>('/projects', values);
    },
    onSuccess: () => {
      toast.success(editingProject ? 'Project updated' : 'Project created');
      setDialogOpen(false);
      invalidateAllProjectQueries();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to save project');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiPost<Project>(`/projects/${id}/archive`),
    onSuccess: () => {
      toast.success('Project archived');
      invalidateAllProjectQueries();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to archive project');
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => apiPost<Project>(`/projects/${id}/restore`),
    onSuccess: () => {
      toast.success('Project restored');
      invalidateAllProjectQueries();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to restore project');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete<{ deletedId: string }>(`/projects/${id}`),
    onSuccess: () => {
      toast.success('Project deleted');
      setDeletingProject(null);
      setDeleteError(null);
      invalidateAllProjectQueries();
    },
    onError: (err) => {
      setDeleteError(
        err instanceof ApiError ? err.message : 'Unable to delete project.',
      );
    },
  });

  const columns: DataTableColumn<Project>[] = [
    {
      key: 'name',
      header: 'Project',
      render: (project) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">{project.name}</p>
          {project.description && (
            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
              {project.description}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (project) => <StatusBadge status={project.status} />,
    },
    {
      key: 'currency',
      header: 'Currency',
      render: (project) => (
        <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
          {project.currency}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Created',
      render: (project) => (
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {formatIstDate(project.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (project) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openEditModal(project)}
            aria-label={`Edit ${project.name}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          {project.status === 'active' ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => archiveMutation.mutate(project._id)}
              aria-label={`Archive ${project.name}`}
              title="Archive project"
            >
              <Archive className="h-3.5 w-3.5 text-amber-600" />
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => restoreMutation.mutate(project._id)}
              aria-label={`Restore ${project.name}`}
              title="Restore project"
            >
              <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDeleteError(null);
              setDeletingProject(project);
            }}
            aria-label={`Delete ${project.name}`}
            title="Delete project"
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
          </Button>
        </div>
      ),
    },
  ];

  const items = projectsQuery.data?.data ?? [];
  const meta = projectsQuery.data?.meta;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Organize cloud workloads, expenses, and budgets by cost center or product."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
            New Project
          </Button>
        }
      />

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            label="Search projects"
            placeholder="Name or description..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'active' | 'archived' | 'all');
              setPage(1);
            }}
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </Select>
          <Select
            label="Sort by"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as 'name' | '-name' | 'createdAt' | '-createdAt');
              setPage(1);
            }}
          >
            <option value="-createdAt">Newest first</option>
            <option value="createdAt">Oldest first</option>
            <option value="name">Name (A-Z)</option>
            <option value="-name">Name (Z-A)</option>
          </Select>
        </CardContent>
      </Card>

      {projectsQuery.isPending ? (
        <LoadingSkeleton rows={5} />
      ) : projectsQuery.isError ? (
        <ErrorState
          message={
            projectsQuery.error instanceof ApiError
              ? projectsQuery.error.message
              : 'Failed to load projects'
          }
          onRetry={() => void projectsQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title="No projects found"
          description="Create a project to assign cloud resources, expenses, and monthly budgets."
          action={
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
              Create Project
            </Button>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          getRowKey={(p) => p._id}
          meta={meta}
          onPageChange={setPage}
        />
      )}

      {/* Create / Edit Modal */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingProject ? 'Edit Project' : 'New Project'}
        description="Projects group resources, recorded expenses, and monthly budgets."
      >
        <form
          onSubmit={handleSubmit((values) => saveMutation.mutate(values))}
          className="space-y-4"
        >
          <Input
            label="Project name"
            placeholder="e.g. Core Platform API"
            error={errors.name?.message}
            {...register('name')}
          />
          <Textarea
            label="Description"
            placeholder="Optional scope or cost-center notes"
            error={errors.description?.message}
            {...register('description')}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting || saveMutation.isPending}>
              {editingProject ? 'Save Changes' : 'Create Project'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={Boolean(deletingProject)}
        onClose={() => {
          setDeletingProject(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (deletingProject) {
            deleteMutation.mutate(deletingProject._id);
          }
        }}
        title="Delete Project"
        description={`Are you sure you want to delete "${deletingProject?.name ?? ''}"? Projects referenced by resources, expenses, or budgets cannot be deleted and should be archived instead.`}
        confirmLabel="Delete Project"
        loading={deleteMutation.isPending}
        errorMessage={deleteError}
      />
    </div>
  );
}
