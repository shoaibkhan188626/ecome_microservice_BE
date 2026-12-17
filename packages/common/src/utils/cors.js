/**
 * CORS allowlist resolution shared by all services.
 *
 * - ALLOWED_ORIGINS is a comma-separated explicit allowlist.
 * - "*" is never honoured together with credentials:true (browsers
 *   reject it and reflecting any origin would defeat the allowlist).
 * - Production/staging with no allowlist fails closed (origin: false).
 * - Development/test with no allowlist allows localhost origins only.
 */
export function parseAllowedOrigins(value) {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter((v) => v && v !== '*');
  }
  if (!value) return [];
  return String(value)
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v && v !== '*');
}

export function resolveCorsOptions(env = process.env, extra = {}) {
  const allowed = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  let origin;
  if (allowed.length > 0) {
    origin = allowed;
  } else if (env.NODE_ENV === 'production' || env.NODE_ENV === 'staging') {
    origin = false;
  } else {
    origin = [/^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
  }
  return { origin, credentials: true, ...extra };
}
