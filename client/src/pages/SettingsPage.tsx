import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, Moon, RotateCcw, Sun } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Input } from '../components/ui/Input';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { ApiError, apiPatch, apiPost } from '../lib/api';
import type { DemoResetSummary, User } from '../lib/types';

const profileSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Max 100 characters'),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .refine((v) => new TextEncoder().encode(v).length <= 72, {
        message: 'Password must not exceed 72 UTF-8 bytes',
      }),
    confirmNewPassword: z.string().min(1, 'Confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'New passwords do not match',
  });

type PasswordFormValues = z.infer<typeof passwordSchema>;

export function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [demoResetOpen, setDemoResetOpen] = useState(false);
  const [demoResetError, setDemoResetError] = useState<string | null>(null);

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user?.name ?? '' },
  });

  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
    },
  });

  const profileMutation = useMutation({
    mutationFn: (values: ProfileFormValues) =>
      apiPatch<{ user: User }>('/auth/me', { name: values.name }),
    onSuccess: async () => {
      toast.success('Profile updated');
      await refreshUser();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update profile');
    },
  });

  const passwordMutation = useMutation({
    mutationFn: (values: PasswordFormValues) =>
      apiPost<{ user: User }>('/auth/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      }),
    onSuccess: async () => {
      toast.success('Password changed and active sessions rotated');
      passwordForm.reset();
      await refreshUser();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to change password');
    },
  });

  const demoResetMutation = useMutation({
    mutationFn: () =>
      apiPost<DemoResetSummary>('/settings/demo-reset', {
        confirm: 'RESET_DEMO_DATA',
      }),
    onSuccess: (summary) => {
      toast.success(
        `Demo workspace reset: ${summary.projectsCount} projects, ${summary.resourcesCount} resources, ${summary.expensesCount} expenses`,
      );
      setDemoResetOpen(false);
      setDemoResetError(null);
      void queryClient.invalidateQueries();
    },
    onError: (err) => {
      setDemoResetError(
        err instanceof ApiError ? err.message : 'Failed to reset demo data.',
      );
    },
  });

  const handleLogout = async () => {
    await logout();
    toast.success('Signed out');
    navigate('/login');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workspace Settings"
        description="Manage your profile, appearance, reporting defaults, password security, and demo dataset."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Profile */}
        <Card>
          <CardHeader
            title="Profile Details"
            subtitle="Update your display name"
          />
          <CardContent>
            <form
              onSubmit={profileForm.handleSubmit((vals) => profileMutation.mutate(vals))}
              className="space-y-4"
            >
              <Input
                label="Email Address"
                value={user?.email ?? ''}
                disabled
                hint="Account email is immutable"
              />
              <Input
                label="Full Name"
                error={profileForm.formState.errors.name?.message}
                {...profileForm.register('name')}
              />
              <div className="flex justify-end">
                <Button type="submit" loading={profileMutation.isPending}>
                  Save Profile
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Reporting Defaults & Theme */}
        <Card>
          <CardHeader
            title="Preferences & Reporting Standards"
            subtitle="Appearance and deterministic ledger configuration"
          />
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Color Theme
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant={theme === 'light' ? 'primary' : 'outline'}
                  size="sm"
                  leftIcon={<Sun className="h-3.5 w-3.5" />}
                  onClick={() => setTheme('light')}
                >
                  Light
                </Button>
                <Button
                  type="button"
                  variant={theme === 'dark' ? 'primary' : 'outline'}
                  size="sm"
                  leftIcon={<Moon className="h-3.5 w-3.5" />}
                  onClick={() => setTheme('dark')}
                >
                  Dark
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Reporting Timezone
                </p>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold">Asia/Kolkata</span>
                  <Badge>IST (Read-Only)</Badge>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Reporting Currency
                </p>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold">INR (₹)</span>
                  <Badge>Paise Ledger</Badge>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Password Change */}
        <Card>
          <CardHeader
            title="Security & Password"
            subtitle="Changing your password rotates active JWT session tokens"
          />
          <CardContent>
            <form
              onSubmit={passwordForm.handleSubmit((vals) => passwordMutation.mutate(vals))}
              className="space-y-4"
            >
              <Input
                label="Current Password"
                type="password"
                autoComplete="current-password"
                error={passwordForm.formState.errors.currentPassword?.message}
                {...passwordForm.register('currentPassword')}
              />
              <Input
                label="New Password"
                type="password"
                autoComplete="new-password"
                error={passwordForm.formState.errors.newPassword?.message}
                {...passwordForm.register('newPassword')}
              />
              <Input
                label="Confirm New Password"
                type="password"
                autoComplete="new-password"
                error={passwordForm.formState.errors.confirmNewPassword?.message}
                {...passwordForm.register('confirmNewPassword')}
              />
              <div className="flex items-center justify-between pt-1">
                <Button
                  type="button"
                  variant="outline"
                  leftIcon={<LogOut className="h-4 w-4" />}
                  onClick={() => void handleLogout()}
                >
                  Sign Out
                </Button>
                <Button type="submit" loading={passwordMutation.isPending}>
                  Update Password
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Demo Data Reset */}
        <Card>
          <CardHeader
            title="Demo Workspace Reset"
            subtitle="Restore the deterministic multi-cloud INR sample dataset"
          />
          <CardContent className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Resetting demo data replaces all projects, cloud resources, expenses, budgets,
              alerts, and activity logs in your current account with the deterministic CloudLedger
              sample dataset. This action cannot be undone.
            </p>
            <Button
              variant="danger"
              leftIcon={<RotateCcw className="h-4 w-4" />}
              onClick={() => {
                setDemoResetError(null);
                setDemoResetOpen(true);
              }}
            >
              Reset Demo Data
            </Button>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={demoResetOpen}
        onClose={() => {
          setDemoResetOpen(false);
          setDemoResetError(null);
        }}
        onConfirm={() => demoResetMutation.mutate()}
        title="Confirm Demo Workspace Reset"
        description="This permanently wipes your current workspace records and seeds fresh demo data. Type RESET_DEMO_DATA below to proceed."
        confirmLabel="Reset Demo Workspace"
        requireConfirmationText="RESET_DEMO_DATA"
        loading={demoResetMutation.isPending}
        errorMessage={demoResetError}
      />
    </div>
  );
}
