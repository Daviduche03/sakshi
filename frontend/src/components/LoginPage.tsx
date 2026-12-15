import { useState, type FormEvent } from 'react';
import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface LoginPageProps {
  onSuccess?: () => void;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isLogin = mode === 'login';

  function switchMode(next: 'login' | 'register') {
    setMode(next);
    setError(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (isLogin) await login(username, password);
      else await register(username, password);
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : isLogin
            ? 'Invalid username or password'
            : 'Could not create account. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm rounded-2xl bg-sidebar p-8 ring-1 ring-sidebar-border">
        <div className="mb-6 text-center">
          <div className="text-2xl font-black tracking-[0.18em] text-foreground">sakshi</div>
          <p className="mt-2 text-sm text-muted-foreground">
            {isLogin ? 'Sign in to continue' : 'Create the first operator account'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive ring-1 ring-destructive/30"
          >
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="sakshi-username" className="text-sm font-medium text-foreground">
              Username
            </label>
            <Input
              id="sakshi-username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
              className="h-10"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sakshi-password" className="text-sm font-medium text-foreground">
              Password
            </label>
            <div className="relative">
              <Input
                id="sakshi-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                className="h-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={submitting}
                className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
              >
                {showPassword ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
              </button>
            </div>
            {!isLogin && (
              <p className="text-xs text-muted-foreground">12–200 characters, different from your username.</p>
            )}
          </div>

          <Button type="submit" disabled={submitting} className="h-10 w-full rounded-full">
            {submitting
              ? isLogin
                ? 'Signing in…'
                : 'Creating account…'
              : isLogin
                ? 'Sign in'
                : 'Create account'}
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          {isLogin ? (
            <>
              No account yet?{' '}
              <button
                type="button"
                onClick={() => switchMode('register')}
                disabled={submitting}
                className="font-medium text-foreground underline-offset-4 hover:underline disabled:pointer-events-none disabled:opacity-50"
              >
                Create account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                disabled={submitting}
                className="font-medium text-foreground underline-offset-4 hover:underline disabled:pointer-events-none disabled:opacity-50"
              >
                Sign in
              </button>
            </>
          )}
        </p>

        <p className="pt-4 text-center text-xs text-muted-foreground">Protected operator access</p>
      </div>
    </div>
  );
}

export default LoginPage;
