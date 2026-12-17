import { authenticate, optionalAuthenticate } from '@ecommerce/common';

/**
 * Shared JWT verification from @ecommerce/common (same secret, issuer,
 * audience and role claims as auth-service issues). No fallback secret:
 * if JWT_SECRET is not configured, protected routes fail closed.
 */
export const authenticateUser = authenticate();
export { authenticateUser as authenticate };
export const optionalAuth = optionalAuthenticate;
