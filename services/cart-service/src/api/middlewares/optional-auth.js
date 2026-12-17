import { optionalAuthenticate } from '@ecommerce/common';

/**
 * Optional authentication: attaches req.user when a valid JWT is present,
 * otherwise the request continues as a guest (guest cart flow).
 * Verification is the shared implementation from @ecommerce/common —
 * no fallback secret; an unverifiable token is simply treated as guest.
 */
export const optionalAuth = optionalAuthenticate;
export default optionalAuth;
