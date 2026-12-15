import { Router, type NextFunction, type Request, type Response } from 'express';
import { log } from '../../core/log.js';
import {
  AuthError,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  destroySession,
  loginUser,
  registerUser,
  tokenFromCookieHeader,
  validateSession,
} from './service.js';

/**
 * Auth routes (mounted by the coordinator at /api, like the other routers,
 * so paths here are '/auth/...'). Plus requireAuth/authGuard middleware.
 * Session cookie: httpOnly, SameSite=Lax (CSRF layer 1); POST /auth/*
 * additionally requires an absent-or-same-host Origin header (layer 2).
 */

export const authRouter = Router();

const SESSION_MAX_AGE_MS = SESSION_TTL_MS;

function shouldUseSecureCookie(req: Request): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL) || req.secure;
}

function sessionCookieOptions(req: Request) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: shouldUseSecureCookie(req),
  };
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...sessionCookieOptions(req),
    maxAge: SESSION_MAX_AGE_MS,
  });
}

function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions(req));
}

/**
 * Same-host Origin check for state-changing auth endpoints. Browsers always
 * send Origin on POST fetches; non-browser clients may omit it (allowed —
 * they cannot ride a victim's cookies). The expected host comes from
 * X-Forwarded-Host (proxy/Vercel) falling back to Host.
 */
export function isSameOriginRequest(req: Request): boolean {
  const origin = req.header('origin');
  if (!origin) return true;
  const allowedOrigin = process.env.APP_ORIGIN?.trim().toLowerCase();
  if (allowedOrigin && origin.toLowerCase() === allowedOrigin) return true;
  let originHostname: string;
  try {
    originHostname = new URL(origin).hostname;
  } catch {
    return false;
  }
  const forwarded = req.header('x-forwarded-host');
  const expected = (forwarded ? forwarded.split(',')[0] : req.header('host'))?.trim().toLowerCase();
  if (!expected) return false;
  let expectedHostname: string;
  try {
    expectedHostname = new URL(`http://${expected}`).hostname;
  } catch {
    expectedHostname = expected.split(':')[0];
  }
  // Hostname-only comparison: ports differ legitimately behind the Vite
  // dev proxy (page on :5174, API Host :3001). Cross-site origins still
  // fail because their hostname differs.
  return originHostname.toLowerCase() === expectedHostname.toLowerCase();
}

function sameOriginGuard(req: Request, res: Response, next: NextFunction): void {
  if (!isSameOriginRequest(req)) {
    res.status(403).json({ error: 'Invalid origin' });
    return;
  }
  next();
}

function clientIp(req: Request): string {
  return req.ip ?? req.socket?.remoteAddress ?? '';
}

function handleAuthError(res: Response, e: unknown): void {
  if (e instanceof AuthError) {
    res.status(e.status).json({ error: e.message });
    return;
  }
  log('error', 'auth_request_failed', {
    error: e instanceof Error ? e.message : String(e),
  });
  res.status(500).json({ error: 'Internal server error' });
}

function requestBody(req: Request): { username?: unknown; password?: unknown } {
  const body = (req.body ?? {}) as { username?: unknown; password?: unknown };
  return body;
}

/* ------------------------------------------------------------------ */
/* Middleware (wired by the coordinator)                               */
/* ------------------------------------------------------------------ */

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = tokenFromCookieHeader(req.headers.cookie);
    const user = token ? await validateSession(token) : null;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    req.user = { id: user.id, username: user.username };
    next();
  } catch (e) {
    log('error', 'auth_require_failed', {
      error: e instanceof Error ? e.message : String(e),
    });
    res.status(500).json({ error: 'Internal server error' });
  }
}

const PUBLIC_PATHS = new Set([
  '/api/health',
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/logout',
  '/api/auth/me',
]);

function isPublicPath(req: Request): boolean {
  const candidates = new Set<string>();
  try {
    candidates.add(new URL(req.originalUrl, 'http://localhost').pathname);
  } catch {
    // fall through to req.path variants below
  }
  candidates.add(req.path);
  candidates.add(`/api${req.path}`);
  for (const p of candidates) {
    if (PUBLIC_PATHS.has(p)) return true;
  }
  return false;
}

/** Skips public auth/health paths, otherwise delegates to requireAuth. */
export function authGuard(req: Request, res: Response, next: NextFunction): void {
  if (isPublicPath(req)) {
    next();
    return;
  }
  void requireAuth(req, res, next);
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

authRouter.post('/auth/register', sameOriginGuard, async (req, res) => {
  try {
    const body = requestBody(req);
    const result = await registerUser(body.username, body.password, clientIp(req));
    setSessionCookie(req, res, result.token);
    res.status(201).json({ user: result.user });
  } catch (e) {
    handleAuthError(res, e);
  }
});

authRouter.post('/auth/login', sameOriginGuard, async (req, res) => {
  try {
    const body = requestBody(req);
    const result = await loginUser(body.username, body.password, clientIp(req));
    setSessionCookie(req, res, result.token);
    res.status(200).json({ user: result.user });
  } catch (e) {
    handleAuthError(res, e);
  }
});

authRouter.post('/auth/logout', sameOriginGuard, async (req, res) => {
  try {
    const token = tokenFromCookieHeader(req.headers.cookie);
    if (token) {
      try {
        await destroySession(token);
      } catch (e) {
        log('warn', 'auth_logout_destroy_failed', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    clearSessionCookie(req, res);
    res.status(200).json({ ok: true });
  } catch (e) {
    handleAuthError(res, e);
  }
});

authRouter.get('/auth/me', async (req, res) => {
  try {
    const token = tokenFromCookieHeader(req.headers.cookie);
    const user = token ? await validateSession(token) : null;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    req.user = { id: user.id, username: user.username };
    res.status(200).json({ user });
  } catch (e) {
    handleAuthError(res, e);
  }
});
