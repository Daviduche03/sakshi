import type { ReactNode } from 'react';
import { useAuth } from '../lib/auth';
import LoginPage from './LoginPage';
import { Skeleton } from './ui/skeleton';

/**
 * Renders children only for an authenticated operator. While the session
 * bootstrap (GET /api/auth/me) is in flight it shows a centered skeleton;
 * with no valid session it renders the login page instead of the app.
 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div
        aria-busy="true"
        className="flex min-h-screen items-center justify-center bg-background p-4"
      >
        <div className="w-full max-w-sm space-y-3 rounded-2xl bg-sidebar p-8 ring-1 ring-sidebar-border">
          <Skeleton className="mx-auto h-8 w-36" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full rounded-full" />
          <span className="sr-only">Loading…</span>
        </div>
      </div>
    );
  }

  if (!user) return <LoginPage />;

  return <>{children}</>;
}

export default AuthGuard;
