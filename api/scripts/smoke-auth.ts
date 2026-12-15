import { createHash } from 'node:crypto';
import { existsSync, unlinkSync } from 'node:fs';

/**
 * Service-level auth smoke test against a throwaway SQLite DB.
 * SQLITE_PATH is set (and any stale file removed) BEFORE importing the app
 * modules, because config/db read env at load time; dotenv never overrides
 * a variable that is already set.
 */
const DB_PATH = '/tmp/sakshi-auth-smoke.db';
for (const suffix of ['', '-wal', '-shm']) {
  const p = `${DB_PATH}${suffix}`;
  if (existsSync(p)) unlinkSync(p);
}
process.env.SQLITE_PATH = DB_PATH;
delete process.env.ALLOW_REGISTRATION;

const { eq } = await import('drizzle-orm');
const { sqlite, db } = await import('../src/core/db/client.js');
const { sessions, users } = await import('../src/core/db/schema.js');
const auth = await import('../src/modules/auth/service.js');

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

function assert(cond: unknown, label: string): asserts cond {
  if (!cond) throw new Error(`assertion failed: ${label}`);
  console.log(`PASS ${label}`);
}

async function expectAuthError(
  fn: () => Promise<unknown>,
  label: string,
): Promise<{ status: number; message: string }> {
  try {
    await fn();
  } catch (e) {
    const err = e as { status?: unknown; message?: unknown };
    assert(err instanceof auth.AuthError, `${label}: throws AuthError`);
    return { status: err.status as number, message: String(err.message) };
  }
  throw new Error(`assertion failed: ${label}: expected a throw, got success`);
}

const PASSWORD = 'smoke-test-passphrase-42';
const IP = '127.0.0.1';

try {
  // 1. First registration bootstraps (zero users) and returns a session token.
  const reg = await auth.registerUser('Operator_One', PASSWORD, IP);
  assert(reg.user.username === 'operator_one', 'register normalizes username to lowercase');
  assert(typeof reg.token === 'string' && reg.token.length >= 32, 'register returns a session token');

  // 2. Stored password is a modular scrypt string, never plaintext.
  const userRows = await db.select().from(users).where(eq(users.id, reg.user.id));
  const storedUser = userRows[0];
  assert(Boolean(storedUser), 'user row persisted');
  assert(storedUser.passwordHash.startsWith('scrypt$32768$8$1$'), 'password hash starts with scrypt$32768$8$1$');
  assert(!storedUser.passwordHash.includes(PASSWORD), 'plaintext password is not stored');

  // 3. Only sha256(token) is stored; the raw token appears nowhere in sessions.
  const regSessions = await db.select().from(sessions).where(eq(sessions.userId, reg.user.id));
  assert(regSessions.some((s) => s.tokenHash === sha256(reg.token)), 'stored session hash equals sha256(raw token)');
  assert(
    regSessions.every((s) => !Object.values(s).includes(reg.token)),
    'raw session token is not stored in any column',
  );

  // 4. Second registration is closed without ALLOW_REGISTRATION=1.
  const closed = await expectAuthError(
    () => auth.registerUser('seconduser', 'another-good-passphrase-7', IP),
    'second register while closed',
  );
  assert(closed.status === 403 && closed.message === 'Registration is closed', 'second register rejected 403 Registration is closed');

  // 5. Correct login (case-insensitive username) issues a fresh valid session.
  const login = await auth.loginUser('OPERATOR_ONE', PASSWORD, IP);
  assert(login.user.id === reg.user.id, 'login returns the same user');
  const loginSessions = await db.select().from(sessions).where(eq(sessions.userId, reg.user.id));
  assert(loginSessions.some((s) => s.tokenHash === sha256(login.token)), 'login token stored only as sha256');

  // 6. validateSession round-trips.
  const validated = await auth.validateSession(login.token);
  assert(validated?.id === reg.user.id && validated.username === 'operator_one', 'validateSession round-trips');
  assert((await auth.validateSession('not-a-real-token')) === null, 'validateSession rejects bogus token');
  assert((await auth.validateSession(null)) === null, 'validateSession rejects null token');

  // 7. Wrong password and unknown user fail with the SAME generic message.
  const wrongPw = await expectAuthError(
    () => auth.loginUser('operator_one', 'definitely-wrong-passphrase', IP),
    'wrong password login',
  );
  const unknownUser = await expectAuthError(
    () => auth.loginUser('no_such_user', 'definitely-wrong-passphrase', IP),
    'unknown user login',
  );
  assert(wrongPw.status === 401, 'wrong password -> 401');
  assert(unknownUser.status === 401, 'unknown user -> 401');
  assert(
    wrongPw.message === 'Invalid username or password' && unknownUser.message === wrongPw.message,
    'wrong-password and unknown-user messages are identical and generic',
  );

  // 8. destroySession invalidates the token.
  await auth.destroySession(login.token);
  assert((await auth.validateSession(login.token)) === null, 'destroySession invalidates the session');

  // 9. Rate limit: 10 failures from one ip|username key, then 429.
  // A successful login clears the key (one wrong-password failure is still
  // recorded from step 7), so re-login first to start from a clean slate.
  const relogin = await auth.loginUser('operator_one', PASSWORD, IP);
  assert(Boolean(relogin.token), 're-login before rate-limit section clears prior failures');
  for (let i = 0; i < 10; i++) {
    const e = await expectAuthError(
      () => auth.loginUser('operator_one', `wrong-passphrase-${i}`, IP),
      `rate-limit warmup failure ${i + 1}`,
    );
    assert(e.status === 401, `rate-limit warmup failure ${i + 1} -> 401`);
  }
  const limited = await expectAuthError(
    () => auth.loginUser('operator_one', PASSWORD, IP),
    'login while rate limited',
  );
  assert(
    limited.status === 429 && limited.message === 'Too many attempts. Try again later.',
    '11th attempt -> 429 Too many attempts. Try again later.',
  );

  console.log('PASS smoke-auth: all assertions green');
} finally {
  try {
    sqlite.close();
  } catch {
    // already closed
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${DB_PATH}${suffix}`;
    if (existsSync(p)) unlinkSync(p);
  }
}
