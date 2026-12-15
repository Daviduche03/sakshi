import type { sessions, users } from '../../core/db/schema.js';

export type UserRow = typeof users.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;

/** User shape returned to clients — never includes the password hash. */
export interface PublicUser {
  id: string;
  username: string;
  createdAt: string;
}

/** Minimal identity attached to `req.user` by requireAuth. */
export interface AuthUser {
  id: string;
  username: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export interface RegisterRequestBody {
  username?: unknown;
  password?: unknown;
}

export interface LoginRequestBody {
  username?: unknown;
  password?: unknown;
}

// ── Service result (formerly service.ts) ───────────────────────────────────

export interface AuthResult {
  user: PublicUser;
  /** Raw session token. Callers put it in the httpOnly cookie and never persist/return it in JSON. */
  token: string;
}
