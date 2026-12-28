import { ArrowLeft, FileQuestion } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '../components/ui/Button';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
        <FileQuestion className="h-7 w-7" />
      </div>
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
        The route you requested does not exist or has been moved.
      </p>
      <Link to="/" className="mt-6">
        <Button leftIcon={<ArrowLeft className="h-4 w-4" />}>Back to Overview</Button>
      </Link>
    </div>
  );
}
