import crypto from 'crypto';
import { JWTHelper } from '../utils/jwt-helper.js';
import { ResponseHandler } from '../utils/response-handler.js';

/**
 * Shared authentication / authorization for every service.
 *
 * Two credential types, deliberately kept distinct:
 *  - User JWTs issued by auth-service (Bearer token, `sub` + `role` claims,
 *    verified with JWT_SECRET, issuer/audience/type checked by JWTHelper).
 *  - A shared internal service key (`X-Service-Api-Key: $SERVICE_API_KEY`)
 *    for service-to-service calls only. The API gateway strips this header
 *    from public traffic, so it is only honoured on direct/internal calls.
 *
 * Fail-closed rules:
 *  - No hard-coded fallback secrets. Deterministic dummy values are used
 *    ONLY when NODE_ENV=test and the env var is unset.
 *  - In production a missing/short secret makes protected routes return
 *    503 instead of accepting anything.
 *  - Presenting an invalid credential (bad JWT or bad service key) is a
 *    401 even if another credential on the same request is valid, so a
 *    stale/forged credential can never silently downgrade the request.
 */

export const ADMIN_ROLES = ['admin', 'super_admin'];
export const SERVICE_API_KEY_HEADER = 'x-service-api-key';

const TEST_JWT_SECRET = 'test-only-jwt-secret-do-not-use-elsewhere';
const TEST_SERVICE_API_KEY = 'test-only-service-api-key-do-not-use-elsewhere';
const MIN_PRODUCTION_SECRET_LENGTH = 16;

function resolveSecret(envValue, testDefault, env = process.env) {
  if (envValue) {
    if (env.NODE_ENV === 'production' && String(envValue).length < MIN_PRODUCTION_SECRET_LENGTH) {
      return null;
    }
    return envValue;
  }
  return env.NODE_ENV === 'test' ? testDefault : null;
}

export function resolveJwtSecret(env = process.env) {
  return resolveSecret(env.JWT_SECRET, TEST_JWT_SECRET, env);
}

export function resolveServiceApiKey(env = process.env) {
  return resolveSecret(env.SERVICE_API_KEY, TEST_SERVICE_API_KEY, env);
}

/** Constant-time string comparison that also hides length differences. */
export function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) {
    return false;
  }
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function isAdminUser(user) {
  return Boolean(user && ADMIN_ROLES.includes(user.role));
}

export function isServiceRequest(req) {
  return Boolean(req?.isService || req?.authType === 'service');
}

/** Headers for an internal service-to-service call. */
export function serviceAuthHeaders(headers = {}, env = process.env) {
  const key = resolveServiceApiKey(env);
  return key ? { ...headers, 'X-Service-Api-Key': key } : { ...headers };
}

function extractBearerToken(req) {
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim() || null;
  }
  return req.cookies?.accessToken || null;
}

/**
 * Parse (but do not enforce) credentials on a request.
 * Returns { user, isService, invalidCredential, configError }.
 */
export function parseAuth(req, env = process.env) {
  const result = {
    user: null,
    isService: false,
    invalidCredential: false,
    configError: false,
  };

  const presentedServiceKey = req.headers?.[SERVICE_API_KEY_HEADER];
  if (presentedServiceKey) {
    const expected = resolveServiceApiKey(env);
    if (!expected) {
      result.configError = true;
    } else if (timingSafeStringEqual(String(presentedServiceKey), expected)) {
      result.isService = true;
    } else {
      result.invalidCredential = true;
    }
  }

  const token = extractBearerToken(req);
  if (token) {
    const secret = resolveJwtSecret(env);
    if (!secret) {
      result.configError = true;
    } else {
      try {
        const helper = new JWTHelper(secret, env.JWT_REFRESH_SECRET || secret);
        const decoded = helper.verifyAccessToken(token);
        const id = decoded.sub || decoded.id || decoded.userId;
        if (!id) throw new Error('Token has no subject');
        result.user = {
          id: String(id),
          email: decoded.email,
          role: String(decoded.role || 'customer').toLowerCase(),
          permissions: Array.isArray(decoded.permissions) ? decoded.permissions : [],
          tenantId: decoded.tenantId ? String(decoded.tenantId) : null,
        };
      } catch {
        result.invalidCredential = true;
      }
    }
  }

  return result;
}

function deny(res, statusCode, code, message) {
  return ResponseHandler.error(res, { code, message, statusCode });
}

function attach(req, parsed) {
  req.user = parsed.user;
  // Tenant context (ADR 0002): JWT claim wins; gateway-forwarded
  // x-tenant-id covers anonymous storefront browsing.
  req.tenantId = parsed.user?.tenantId || req.headers?.['x-tenant-id'] || null;
  req.isService = parsed.isService;
  req.authType = parsed.isService ? 'service' : parsed.user ? 'user' : null;
}

/**
 * Require a valid user JWT and/or (with allowService) a valid service key.
 * With optional=true, guests pass through but valid credentials are attached.
 */
export function authenticate({ allowService = false, optional = false } = {}) {
  return (req, res, next) => {
    const parsed = parseAuth(req);
    attach(req, parsed);

    if (optional) return next();

    if (parsed.configError) {
      return deny(
        res,
        503,
        'AUTH_NOT_CONFIGURED',
        'Authentication is not configured on this service',
      );
    }
    if (parsed.invalidCredential) {
      return deny(res, 401, 'UNAUTHORIZED', 'Invalid credentials');
    }
    if (parsed.user) return next();
    if (parsed.isService) {
      if (allowService) return next();
      return deny(res, 403, 'FORBIDDEN', 'Service credentials are not allowed for this route');
    }
    return deny(res, 401, 'UNAUTHORIZED', 'Authentication required');
  };
}

/** Attach user/service identity when present; never reject (guest flows). */
export const optionalAuthenticate = authenticate({ optional: true });

/** Any authenticated user, or an internal service caller. */
export const requireUserOrService = authenticate({ allowService: true });

/** Internal service callers only (no user JWT). */
export function requireService(req, res, next) {
  const parsed = parseAuth(req);
  attach(req, parsed);
  if (parsed.configError) {
    return deny(
      res,
      503,
      'AUTH_NOT_CONFIGURED',
      'Authentication is not configured on this service',
    );
  }
  if (parsed.invalidCredential || !parsed.isService) {
    return deny(res, 401, 'UNAUTHORIZED', 'Valid service credentials required');
  }
  return next();
}

/**
 * Role gate. Assumes authenticate()/requireUserOrService ran first, except
 * that it also works standalone by parsing credentials itself.
 * super_admin satisfies an "admin" requirement.
 */
export function requireRoles(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.user && !isServiceRequest(req)) {
      const parsed = parseAuth(req);
      attach(req, parsed);
      if (parsed.invalidCredential) {
        return deny(res, 401, 'UNAUTHORIZED', 'Invalid credentials');
      }
    }
    if (isServiceRequest(req) && allowed.includes('service')) return next();
    if (!req.user) {
      return deny(res, 401, 'UNAUTHORIZED', 'Authentication required');
    }
    const ok =
      allowed.includes(req.user.role) ||
      (allowed.includes('admin') && req.user.role === 'super_admin');
    if (!ok) {
      return deny(res, 403, 'FORBIDDEN', 'Insufficient permissions');
    }
    return next();
  };
}

/** Admin (or super_admin) user only — service key is NOT sufficient. */
export const requireAdmin = [authenticate(), requireRoles(...ADMIN_ROLES)];

/** Admin or approved vendor user. Ownership is enforced in controllers. */
export const requireAdminOrVendor = [authenticate(), requireRoles(...ADMIN_ROLES, 'vendor')];

/** Admin user or internal service caller. */
export const requireAdminOrService = [
  authenticate({ allowService: true }),
  requireRoles(...ADMIN_ROLES, 'service'),
];

/**
 * Ownership gate for a resource whose owner id is already known
 * (e.g. from a path param). Admins and service callers bypass.
 */
export function requireOwnerOrAdminOrService(getOwnerId) {
  return (req, res, next) => {
    if (isServiceRequest(req) || isAdminUser(req.user)) return next();
    if (!req.user) {
      return deny(res, 401, 'UNAUTHORIZED', 'Authentication required');
    }
    const ownerId = getOwnerId(req);
    if (ownerId != null && String(ownerId) === String(req.user.id)) {
      return next();
    }
    return deny(res, 403, 'FORBIDDEN', 'Access denied');
  };
}

/** True when the caller may access a resource owned by `ownerId`. */
export function canAccessOwnedResource(req, ownerId) {
  return (
    isServiceRequest(req) ||
    isAdminUser(req?.user) ||
    (req?.user && ownerId != null && String(ownerId) === String(req.user.id))
  );
}
