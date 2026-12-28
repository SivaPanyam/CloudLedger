import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Check,
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { apiGetWithMeta, apiPatch, buildQueryString } from '../../lib/api';
import { formatIstDateTime } from '../../lib/dates';
import { queryKeys } from '../../lib/queryKeys';
import type { AlertItem, AlertsMeta } from '../../lib/types';
import { StatusBadge } from '../ui/StatusBadge';

interface TopbarProps {
  onOpenMobileMenu: () => void;
}

const PAGE_LABELS: Array<{ prefix: string; label: string }> = [
  { prefix: '/projects', label: 'Projects' },
  { prefix: '/resources', label: 'Cloud Resources' },
  { prefix: '/expenses/import', label: 'CSV Expense Import' },
  { prefix: '/expenses', label: 'Expense Ledger' },
  { prefix: '/budgets', label: 'Budgets & Alerts' },
  { prefix: '/analytics', label: 'Spending Analytics' },
  { prefix: '/optimization', label: 'Cost Optimization' },
  { prefix: '/activity', label: 'Activity Audit Log' },
  { prefix: '/settings', label: 'Workspace Settings' },
];

export function Topbar({ onOpenMobileMenu }: TopbarProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [searchTerm, setSearchTerm] = useState('');
  const [searchTarget, setSearchTarget] = useState<'resources' | 'expenses'>('resources');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const alertsRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (location.pathname.startsWith('/expenses')) {
      setSearchTarget('expenses');
    } else if (location.pathname.startsWith('/resources')) {
      setSearchTarget('resources');
    }
  }, [location.pathname]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const alertsQuery = useQuery({
    queryKey: queryKeys.alerts.list({
      read: false,
      activeOnly: true,
      limit: 6,
      page: 1,
      topbar: true,
    }),
    queryFn: () =>
      apiGetWithMeta<AlertItem[], AlertsMeta>(
        `/alerts${buildQueryString({ limit: 6, page: 1, read: false, activeOnly: true })}`,
      ),
    staleTime: 30_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (alertId: string) => apiPatch<AlertItem>(`/alerts/${alertId}/read`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
    },
    onError: () => {
      toast.error('Failed to mark alert as read');
    },
  });

  const unreadCount = alertsQuery.data?.meta?.unreadCount ?? 0;
  const unreadAlerts = alertsQuery.data?.data ?? [];

  const pageLabel =
    location.pathname === '/'
      ? 'Overview'
      : (PAGE_LABELS.find((p) => location.pathname.startsWith(p.prefix))?.label ??
        'CloudLedger');

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchTerm.trim();
    const base = searchTarget === 'expenses' ? '/expenses' : '/resources';
    navigate(trimmed ? `${base}?q=${encodeURIComponent(trimmed)}` : base);
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    await logout();
    toast.success('Signed out');
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        <span className="hidden sm:inline-block truncate text-sm font-semibold text-slate-800 dark:text-slate-200">
          {pageLabel}
        </span>
      </div>

      {/* Global Search */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-1 max-w-md items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 focus-within:border-indigo-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:focus-within:bg-slate-900"
      >
        <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={`Search ${searchTarget}...`}
          aria-label="Global search"
          className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
        />
        <select
          aria-label="Search target"
          value={searchTarget}
          onChange={(e) => setSearchTarget(e.target.value as 'resources' | 'expenses')}
          className="hidden sm:block rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          <option value="resources">Resources</option>
          <option value="expenses">Expenses</option>
        </select>
      </form>

      {/* Right actions */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Alerts Popover */}
        <div className="relative" ref={alertsRef}>
          <button
            type="button"
            onClick={() => setAlertsOpen((v) => !v)}
            aria-label="Budget alerts"
            className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {alertsOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900 z-40">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Unread Alerts ({unreadCount})
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Threshold warnings &amp; overruns
                  </p>
                </div>
                <Link
                  to="/budgets?tab=alerts"
                  onClick={() => setAlertsOpen(false)}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                >
                  View all
                </Link>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {unreadAlerts.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No unread budget alerts.
                  </div>
                ) : (
                  unreadAlerts.map((alert) => (
                    <div key={alert._id} className="px-4 py-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {alert.title}
                        </p>
                        <StatusBadge status={alert.severity} />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {alert.message}
                      </p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-slate-400">
                          {formatIstDateTime(alert.triggeredAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => markReadMutation.mutate(alert._id)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                          Mark read
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs dark:border-slate-800">
                <Link
                  to="/budgets?tab=alerts"
                  onClick={() => setAlertsOpen(false)}
                  className="font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300"
                >
                  Open Alerts Center
                </Link>
                <Link
                  to="/activity"
                  onClick={() => setAlertsOpen(false)}
                  className="font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300"
                >
                  Activity Log
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* User Menu */}
        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => setUserMenuOpen((v) => !v)}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-semibold text-white">
              {user?.name?.charAt(0).toUpperCase() ?? 'U'}
            </span>
            <span className="hidden md:inline max-w-[120px] truncate">{user?.name}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {userMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900 z-40">
              <div className="border-b border-slate-100 px-3.5 py-2 dark:border-slate-800">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {user?.name}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {user?.email}
                </p>
              </div>
              <Link
                to="/settings"
                onClick={() => setUserMenuOpen(false)}
                className="flex items-center gap-2 px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Settings className="h-3.5 w-3.5" />
                Settings
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-2 px-3.5 py-2 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
