export { authRouter, requireAuth, authGuard } from './routes.js';
export {
  AuthError,
  createSession,
  destroySession,
  hashPassword,
  loginUser,
  registerUser,
  validateSession,
  verifyPassword,
} from './service.js';
export type { AuthUser, PublicUser } from './types.js';
