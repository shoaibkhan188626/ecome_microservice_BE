import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  authenticate,
  optionalAuthenticate,
  requireAdmin,
  requireAdminOrService,
  requireUserOrService,
  canAccessOwnedResource,
  resolveJwtSecret,
  resolveServiceApiKey,
  timingSafeStringEqual,
} from '../../src/middlewares/auth.js';
import { JWTHelper } from '../../src/utils/jwt-helper.js';
import { resolveCorsOptions, parseAllowedOrigins } from '../../src/utils/cors.js';

const JWT_SECRET = 'test-jwt-secret-value-123456';
const SERVICE_KEY = 'test-service-key-value-123456';
const helper = new JWTHelper(JWT_SECRET, 'refresh-secret-value-123456');

const tokenFor = (role, sub = 'user-1') =>
  helper.generateAccessToken({ sub, email: 'a@test.com', role });

function run(middlewares, req) {
  const res = {
    statusCode: null,
    body: null,
    locals: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const next = vi.fn();
  const chain = Array.isArray(middlewares) ? middlewares : [middlewares];
  const dispatch = (i) => {
    if (i >= chain.length) return next();
    chain[i](req, res, () => dispatch(i + 1));
  };
  dispatch(0);
  return { res, next, req };
}

const reqWith = (headers = {}) => ({ headers, cookies: {} });

describe('shared auth middleware', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = JWT_SECRET;
    process.env.SERVICE_API_KEY = SERVICE_KEY;
  });
  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it('rejects unauthenticated requests with 401', () => {
    const { res, next } = run(requireAdmin, reqWith());
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a customer on admin routes with 403', () => {
    const { res, next } = run(
      requireAdmin,
      reqWith({ authorization: `Bearer ${tokenFor('customer')}` }),
    );
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['admin', 'super_admin'])('allows %s on admin routes', (role) => {
    const { res, next, req } = run(
      requireAdmin,
      reqWith({ authorization: `Bearer ${tokenFor(role)}` }),
    );
    expect(next).toHaveBeenCalled();
    expect(res.statusCode).toBeNull();
    expect(req.user.role).toBe(role);
  });

  it('does not accept the service key on admin-only routes', () => {
    const { res, next } = run(requireAdmin, reqWith({ 'x-service-api-key': SERVICE_KEY }));
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts the service key on admin-or-service routes', () => {
    const { next, req } = run(requireAdminOrService, reqWith({ 'x-service-api-key': SERVICE_KEY }));
    expect(next).toHaveBeenCalled();
    expect(req.isService).toBe(true);
  });

  it('rejects a wrong service key with 401, even with a valid user token', () => {
    const { res, next } = run(
      requireUserOrService,
      reqWith({
        'x-service-api-key': 'wrong-key',
        authorization: `Bearer ${tokenFor('admin')}`,
      }),
    );
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects invalid and refresh tokens with 401', () => {
    const bad = run(authenticate(), reqWith({ authorization: 'Bearer nope' }));
    expect(bad.res.statusCode).toBe(401);

    const refresh = helper.generateRefreshToken({ sub: 'user-1' });
    const asAccess = run(authenticate(), reqWith({ authorization: `Bearer ${refresh}` }));
    expect(asAccess.res.statusCode).toBe(401);
  });

  it('optional auth lets guests through and attaches valid users', () => {
    const guest = run(optionalAuthenticate, reqWith());
    expect(guest.next).toHaveBeenCalled();
    expect(guest.req.user).toBeNull();

    const user = run(
      optionalAuthenticate,
      reqWith({ authorization: `Bearer ${tokenFor('customer', 'u-9')}` }),
    );
    expect(user.req.user.id).toBe('u-9');
  });

  it('fails closed in production when secrets are missing or short', () => {
    expect(resolveJwtSecret({ NODE_ENV: 'production' })).toBeNull();
    expect(resolveServiceApiKey({ NODE_ENV: 'production', SERVICE_API_KEY: 'short' })).toBeNull();
    expect(resolveJwtSecret({ NODE_ENV: 'development' })).toBeNull();
  });

  it('uses deterministic dummy secrets only in test env', () => {
    expect(resolveJwtSecret({ NODE_ENV: 'test' })).toBeTruthy();
    expect(resolveServiceApiKey({ NODE_ENV: 'test' })).toBeTruthy();
    expect(resolveJwtSecret({ NODE_ENV: 'test' })).toBe(resolveJwtSecret({ NODE_ENV: 'test' }));
  });

  it('ownership: owner/admin/service pass, other users do not', () => {
    expect(canAccessOwnedResource({ user: { id: '1', role: 'customer' } }, '1')).toBe(true);
    expect(canAccessOwnedResource({ user: { id: '2', role: 'customer' } }, '1')).toBe(false);
    expect(canAccessOwnedResource({ user: { id: '2', role: 'admin' } }, '1')).toBe(true);
    expect(canAccessOwnedResource({ isService: true, user: null }, '1')).toBe(true);
  });

  it('timingSafeStringEqual handles length differences', () => {
    expect(timingSafeStringEqual('abc', 'abc')).toBe(true);
    expect(timingSafeStringEqual('abc', 'abcd')).toBe(false);
    expect(timingSafeStringEqual('', 'abc')).toBe(false);
    expect(timingSafeStringEqual(null, 'abc')).toBe(false);
  });
});

describe('CORS resolution', () => {
  it("parses an explicit allowlist and drops '*'", () => {
    expect(parseAllowedOrigins('https://a.com, *,https://b.com')).toEqual([
      'https://a.com',
      'https://b.com',
    ]);
    expect(
      resolveCorsOptions({
        NODE_ENV: 'production',
        ALLOWED_ORIGINS: 'https://a.com',
      }).origin,
    ).toEqual(['https://a.com']);
  });

  it('fails closed in production without an allowlist', () => {
    expect(resolveCorsOptions({ NODE_ENV: 'production' }).origin).toBe(false);
    expect(resolveCorsOptions({ NODE_ENV: 'production', ALLOWED_ORIGINS: '*' }).origin).toBe(false);
  });

  it('allows only localhost origins in development by default', () => {
    const { origin } = resolveCorsOptions({ NODE_ENV: 'development' });
    expect(origin.some((re) => re.test('http://localhost:5173'))).toBe(true);
    expect(origin.some((re) => re.test('https://evil.example'))).toBe(false);
  });
});
