import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import { SkeletonBlock } from '../ui/LoadingSkeleton';

export function PublicRoute() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <SkeletonBlock className="h-64 w-full max-w-md" />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
