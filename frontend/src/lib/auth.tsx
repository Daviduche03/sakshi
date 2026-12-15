import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/**
 * Auth state backed solely by the httpOnly `sakshi_session` cookie.
 * No token is ever read or stored in JS (nothing in localStorage/sessionStorage);
 * every request uses credentials:'include' and the server resolves the session.
 */

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export interface AuthUser {
  id: string;
  username: string;
  createdAt?: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function userFromResponse(res: Response): Promise<AuthUser> {
  const json = (await res.json().catch(() => ({}))) as {
    user?: AuthUser;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error ?? `request failed (${res.status})`);
  }
  if (!json.user || typeof json.user.id !== 'string' || typeof json.user.username !== 'string') {
    throw new Error('Unexpected response from the server.');
  }
  return json.user;
}

async function postCredentials(
  path: string,
  username: string,
  password: string,
): Promise<AuthUser> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return userFromResponse(res);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`${BASE}/api/auth/me`, { credentials: 'include' });
        const json = (await res.json().catch(() => ({}))) as { user?: AuthUser };
        if (!cancelled) setUser(res.ok ? (json.user ?? null) : null);
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const u = await postCredentials('/api/auth/login', username, password);
    setUser(u);
    return u;
  }, []);

  const register = useCallback(async (username: string, password: string) => {
    const u = await postCredentials('/api/auth/register', username, password);
    setUser(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch(`${BASE}/api/auth/logout`, { method: 'POST', credentials: 'include' });
    } catch {
      // Session is gone locally either way; the cookie is cleared server-side on success.
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, register, logout }),
    [user, loading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
