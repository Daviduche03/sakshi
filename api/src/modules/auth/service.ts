import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { sessions, users } from '../../core/db/schema.js';
import { log } from '../../core/log.js';
import type { PublicUser, UserRow } from './types.js';

/**
 * Password auth service.
 *
 * Passwords: node:crypto scrypt (N=32768, r=8, p=1, 64-byte key, 16-byte
 * random salt), stored as `scrypt$32768$8$1$<salt_b64>$<hash_b64>`.
 * Sessions: opaque 32-byte random tokens; only sha256(token) is stored.
 * Unknown-user logins run a real scrypt verify against DUMMY_PASSWORD_HASH
 * (whose plaintext is discarded/random) so timing does not reveal whether
 * an account exists, and both failure modes return the same generic error.
 */

export const SCRYPT_PARAMS = { N: 32768, r: 8, p: 1, keylen: 64 } as const;
const SALT_BYTES = 16;
/** scrypt(32768,8,1) needs ~32MiB; Node's default maxmem is exactly 32MiB, so allow headroom. */
const SCRYPT_MAXMEM = 128 * 1024 * 1024;

export const SESSION_COOKIE_NAME = 'sakshi_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

export const INVALID_CREDENTIALS_MESSAGE = 'Invalid username or password';
const RATE_LIMIT_MESSAGE = 'Too many attempts. Try again later.';
const MAX_FAILED_ATTEMPTS = 10;
const RATE_WINDOW_MS = 15 * 60 * 1000;

const USERNAME_RE = /^[a-zA-Z0-9_.-]+$/;

/**
 * Precomputed scrypt hash of a discarded random secret. Timing-equalization
 * only: verify results against it are always thrown away on the
 * unknown-user path, so knowing this string grants nothing.
 */
const DUMMY_PASSWORD_HASH =
  'scrypt$32768$8$1$qgnyofc9POiEaojJA40K8g==$GXGsWcm3GBQUgxbwODm8rt9Iie1zSugIe1Ry4Gfrqf/6OUcYBkbOIRGnGzNSAELadCnNl4xBwwEz2HH3vzLVYw==';

const COMMON_PASSWORDS = new Set([
  'password123',
  'password1234',
  'password12345',
  'password123456',
  'admin123456',
  'admin1234567',
  'admin12345678',
  'changeme123',
  'changeme12345',
  'letmein12345',
  'letmein123456',
  'qwerty123456',
  'qwerty1234567',
  'qwertyuiop12',
  '123456789012',
  '1234567890ab',
  '111111111111',
  'aaaaaaaaaaaa',
  'secret123456',
  'default12345',
  'operator1234',
  'sakshi123456',
  'pleaseletmein',
  'ilovesakshi123',
  'trustnoone1234',
  'correcthorsebatterystaple',
]);

export class AuthError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

/* ------------------------------------------------------------------ */
/* Hashing                                                             */
/* ------------------------------------------------------------------ */

function deriveKey(
  password: string,
  salt: Buffer,
  keylen: number,
  params: { N: number; r: number; p: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, { ...params, maxmem: SCRYPT_MAXMEM }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await deriveKey(password, salt, SCRYPT_PARAMS.keylen, SCRYPT_PARAMS);
  return [
    'scrypt',
    String(SCRYPT_PARAMS.N),
    String(SCRYPT_PARAMS.r),
    String(SCRYPT_PARAMS.p),
    salt.toString('base64'),
    hash.toString('base64'),
  ].join('$');
}

interface ParsedHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

function parseHash(stored: string): ParsedHash | null {
  if (typeof stored !== 'string') return null;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
  const [, nStr, rStr, pStr, saltB64, hashB64] = parts;
  if (!/^\d+$/.test(nStr) || !/^\d+$/.test(rStr) || !/^\d+$/.test(pStr)) return null;
  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);
  // Bound params so a tampered DB row cannot turn verify into a DoS.
  const isPow2 = Number.isInteger(N) && N > 1 && (N & (N - 1)) === 0;
  if (!isPow2 || N < 2 ** 10 || N > 2 ** 20) return null;
  if (!Number.isInteger(r) || r < 1 || r > 32) return null;
  if (!Number.isInteger(p) || p < 1 || p > 16) return null;
  let salt: Buffer;
  let hash: Buffer;
  try {
    salt = Buffer.from(saltB64, 'base64');
    hash = Buffer.from(hashB64, 'base64');
  } catch {
    return null;
  }
  if (salt.length < 8 || salt.length > 64) return null;
  if (hash.length < 16 || hash.length > 128) return null;
  return { N, r, p, salt, hash };
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseHash(stored);
  if (!parsed) return false;
  const derived = await deriveKey(password, parsed.salt, parsed.hash.length, parsed);
  return derived.length === parsed.hash.length && timingSafeEqual(derived, parsed.hash);
}

/** True when the stored parameters are weaker than the current policy. */
export function needsRehash(stored: string): boolean {
  const parsed = parseHash(stored);
  if (!parsed) return false;
  return (
    parsed.N < SCRYPT_PARAMS.N ||
    parsed.r < SCRYPT_PARAMS.r ||
    parsed.p < SCRYPT_PARAMS.p ||
    parsed.hash.length < SCRYPT_PARAMS.keylen
  );
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export function normalizeUsername(input: unknown): string {
  return typeof input === 'string' ? input.trim().toLowerCase() : '';
}

export function isValidUsername(normalized: string): boolean {
  return normalized.length >= 3 && normalized.length <= 32 && USERNAME_RE.test(normalized);
}

function validatePassword(password: unknown, usernameLower: string): string {
  if (typeof password !== 'string' || password.length < 12 || password.length > 200) {
    throw new AuthError(400, 'Password must be 12–200 characters.');
  }
  if (usernameLower && password.toLowerCase() === usernameLower) {
    throw new AuthError(400, 'Password must differ from username.');
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    throw new AuthError(400, 'Password is too common.');
  }
  return password;
}

/* ------------------------------------------------------------------ */
/* Rate limiting (in-memory; best-effort on serverless/multi-instance) */
/* ------------------------------------------------------------------ */

const failuresByKey = new Map<string, number[]>();

function pruneFailures(now = Date.now()): void {
  const cutoff = now - RATE_WINDOW_MS;
  for (const [key, stamps] of failuresByKey) {
    const kept = stamps.filter((t) => t >= cutoff);
    if (kept.length === 0) failuresByKey.delete(key);
    else if (kept.length !== stamps.length) failuresByKey.set(key, kept);
  }
}

function rateLimitKey(ip: string, usernameLower: string): string {
  return `${ip || ''}|${usernameLower}`;
}

function assertNotRateLimited(key: string): void {
  pruneFailures();
  const stamps = failuresByKey.get(key);
  if (stamps && stamps.length >= MAX_FAILED_ATTEMPTS) {
    throw new AuthError(429, RATE_LIMIT_MESSAGE);
  }
}

function recordFailedAttempt(key: string): void {
  pruneFailures();
  const stamps = failuresByKey.get(key) ?? [];
  stamps.push(Date.now());
  failuresByKey.set(key, stamps);
}

function clearFailedAttempts(key: string): void {
  failuresByKey.delete(key);
}

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

function toPublicUser(row: Pick<UserRow, 'id' | 'username' | 'createdAt'>): PublicUser {
  const createdAt = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt);
  return { id: row.id, username: row.username, createdAt: createdAt.toISOString() };
}

export async function isRegistrationAllowed(): Promise<boolean> {
  if (process.env.ALLOW_REGISTRATION === '1') return true;
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  return existing.length === 0;
}

function isUniqueViolation(e: unknown): boolean {
  return e instanceof Error && /unique constraint failed/i.test(e.message);
}

export interface AuthResult {
  user: PublicUser;
  /** Raw session token. Callers put it in the httpOnly cookie and never persist/return it in JSON. */
  token: string;
}

export async function registerUser(
  usernameInput: unknown,
  passwordInput: unknown,
  ip = '',
): Promise<AuthResult> {
  const username = normalizeUsername(usernameInput);
  const key = rateLimitKey(ip, username);
  assertNotRateLimited(key);
  try {
    if (!(await isRegistrationAllowed())) {
      throw new AuthError(403, 'Registration is closed');
    }
    if (!isValidUsername(username)) {
      throw new AuthError(
        400,
        'Username must be 3–32 characters using only letters, numbers, dots, hyphens, or underscores.',
      );
    }
    const password = validatePassword(passwordInput, username);
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);
    if (existing.length > 0) {
      throw new AuthError(409, 'Username is already taken');
    }
    const passwordHash = await hashPassword(password);
    let row: UserRow;
    try {
      const inserted = await db.insert(users).values({ username, passwordHash }).returning();
      row = inserted[0];
    } catch (e) {
      if (isUniqueViolation(e)) throw new AuthError(409, 'Username is already taken');
      throw e;
    }
    const token = await createSession(row.id);
    clearFailedAttempts(key);
    log('info', 'auth_register_success', { userId: row.id, username });
    return { user: toPublicUser(row), token };
  } catch (e) {
    recordFailedAttempt(key);
    throw e;
  }
}

export async function loginUser(
  usernameInput: unknown,
  passwordInput: unknown,
  ip = '',
): Promise<AuthResult> {
  const username = normalizeUsername(usernameInput);
  const key = rateLimitKey(ip, username);
  assertNotRateLimited(key);

  const password = typeof passwordInput === 'string' ? passwordInput : '';
  const formatOk = isValidUsername(username);

  let row: UserRow | undefined;
  if (formatOk) {
    const rows = await db.select().from(users).where(eq(users.username, username)).limit(1);
    row = rows[0];
  }

  if (!row) {
    // Equalize timing with the real verify path, then fail generically.
    await verifyPassword(password, DUMMY_PASSWORD_HASH).catch(() => false);
    recordFailedAttempt(key);
    log('warn', 'auth_login_failure', formatOk ? { username } : {});
    throw new AuthError(401, INVALID_CREDENTIALS_MESSAGE);
  }

  const valid = await verifyPassword(password, row.passwordHash);
  if (!valid) {
    recordFailedAttempt(key);
    log('warn', 'auth_login_failure', { userId: row.id, username });
    throw new AuthError(401, INVALID_CREDENTIALS_MESSAGE);
  }

  clearFailedAttempts(key);

  if (needsRehash(row.passwordHash)) {
    try {
      const upgraded = await hashPassword(password);
      await db.update(users).set({ passwordHash: upgraded }).where(eq(users.id, row.id));
    } catch {
      log('warn', 'auth_password_rehash_failed', { userId: row.id });
    }
  }

  const token = await createSession(row.id);
  log('info', 'auth_login_success', { userId: row.id, username });
  return { user: toPublicUser(row), token };
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    lastSeenAt: now,
    createdAt: now,
  });
  return token;
}

export async function validateSession(token: string | null | undefined): Promise<PublicUser | null> {
  if (!token || typeof token !== 'string') return null;
  const rows = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      lastSeenAt: sessions.lastSeenAt,
      userId: users.id,
      username: users.username,
      userCreatedAt: users.createdAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const now = new Date();
  if (row.expiresAt.getTime() <= now.getTime()) {
    await db.delete(sessions).where(eq(sessions.id, row.sessionId));
    return null;
  }

  const lastSeenMs = row.lastSeenAt instanceof Date ? row.lastSeenAt.getTime() : Number(row.lastSeenAt);
  if (now.getTime() - lastSeenMs > LAST_SEEN_THROTTLE_MS) {
    try {
      await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));
    } catch {
      log('warn', 'auth_session_touch_failed', { sessionId: row.sessionId });
    }
  }

  return { id: row.userId, username: row.username, createdAt: row.userCreatedAt.toISOString() };
}

export async function destroySession(token: string | null | undefined): Promise<void> {
  if (!token || typeof token !== 'string') return;
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

/** Extract the session token from a raw Cookie header (no cookie-parser dependency). */
export function tokenFromCookieHeader(
  header: string | string[] | undefined,
): string | null {
  if (!header) return null;
  const raw = Array.isArray(header) ? header.join('; ') : header;
  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name !== SESSION_COOKIE_NAME) continue;
    const value = part.slice(eqIdx + 1).trim();
    if (!value) return null;
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}
