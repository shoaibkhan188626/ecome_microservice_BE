import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Generates docs/api/openapi/openapi.yaml from the actual Express route
 * files, so the spec cannot silently drift from the code.
 *
 *   node scripts/generate-openapi.mjs          # write spec
 *   node scripts/generate-openapi.mjs --check  # fail if spec is stale
 *
 * Paths are gateway paths (what clients call), derived from the gateway
 * proxy prefixes. Auth is inferred from the guard middleware named in
 * each route registration.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = join(root, 'docs/api/openapi/openapi.yaml');

const SERVICES = [
  {
    name: 'auth',
    file: 'services/auth-service/src/api/routes/auth-routes.js',
    prefix: '/api/auth',
  },
  {
    name: 'catalog-products',
    file: 'services/catalog-service/src/api/routes/product-routes.js',
    prefix: '/api/products',
  },
  {
    name: 'catalog-categories',
    file: 'services/catalog-service/src/api/routes/category-routes.js',
    prefix: '/api/categories',
  },
  {
    name: 'inventory',
    file: 'services/inventory-service/src/api/routes/inventory-routes.js',
    prefix: '/api/inventory',
  },
  {
    name: 'cart',
    file: 'services/cart-service/src/api/routes/cart-routes.js',
    prefix: '/api/cart',
  },
  {
    name: 'orders',
    file: 'services/order-service/src/api/routes/order-routes.js',
    prefix: '/api/orders',
  },
  {
    name: 'payments',
    file: 'services/payment-service/src/api/routes/payment-routes.js',
    prefix: '/api/payments',
  },
  {
    name: 'notifications',
    file: 'services/notification-service/src/api/routes/notification-routes.js',
    prefix: '/api/notifications',
  },
];

function authFor(chunk) {
  if (/verifyRazorpayWebhook|verifyStripeWebhook/.test(chunk)) return 'provider signature';
  if (/requireAdminOrVendor/.test(chunk)) return 'admin or vendor';
  if (/requireAdminOrService/.test(chunk)) return 'admin or service key';
  if (/requireAdmin\b/.test(chunk)) return 'admin';
  if (/requireUserOrService/.test(chunk)) return 'authenticated user or service key';
  if (/requireAuth|authenticate|protect/.test(chunk)) return 'authenticated user';
  return 'public';
}

function collect() {
  const paths = new Map();
  for (const service of SERVICES) {
    const source = readFileSync(join(root, service.file), 'utf8');
    const routePattern = /router\.(get|post|put|patch|delete)\(\s*'([^']+)'([\s\S]*?)\);/g;
    let match;
    while ((match = routePattern.exec(source)) !== null) {
      const [, method, rawPath, rest] = match;
      const gatewayPath = (service.prefix + (rawPath === '/' ? '' : rawPath)).replace(
        /:([A-Za-z0-9_]+)/g,
        '{$1}',
      );
      if (!paths.has(gatewayPath)) paths.set(gatewayPath, []);
      paths.get(gatewayPath).push({ method, service: service.name, auth: authFor(rest) });
    }
  }
  return paths;
}

function render(paths) {
  const lines = [
    'openapi: 3.0.3',
    'info:',
    '  title: E-commerce Microservices Backend API',
    '  version: 1.0.0',
    '  description: >',
    '    Generated from the Express route files by scripts/generate-openapi.mjs.',
    '    Do not edit by hand. All client traffic goes through the API gateway.',
    '    Responses use the envelope { success, data, error, metadata }.',
    'servers:',
    '  - url: http://localhost:3000',
    '    description: Local gateway',
    'components:',
    '  securitySchemes:',
    '    bearerAuth:',
    '      type: http',
    '      scheme: bearer',
    '      bearerFormat: JWT',
    '    serviceKey:',
    '      type: apiKey',
    '      in: header',
    '      name: x-service-key',
    'paths:',
  ];
  for (const path of [...paths.keys()].sort()) {
    lines.push(`  ${path}:`);
    for (const op of paths.get(path)) {
      lines.push(`    ${op.method}:`);
      lines.push(`      tags: [${op.service}]`);
      lines.push(`      summary: ${op.method.toUpperCase()} ${path} (${op.auth})`);
      const params = [...path.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]);
      if (params.length) {
        lines.push('      parameters:');
        for (const param of params) {
          lines.push(`        - name: ${param}`);
          lines.push('          in: path');
          lines.push('          required: true');
          lines.push('          schema: { type: string }');
        }
      }
      if (op.auth !== 'public' && op.auth !== 'provider signature') {
        lines.push('      security:');
        lines.push('        - bearerAuth: []');
      }
      lines.push('      responses:');
      lines.push("        '200': { description: Success envelope }");
      lines.push("        '400': { description: Validation or business error }");
      if (op.auth !== 'public') lines.push("        '401': { description: Unauthenticated }");
      if (/admin/.test(op.auth)) lines.push("        '403': { description: Forbidden }");
    }
  }
  return `${lines.join('\n')}\n`;
}

const spec = render(collect());
if (process.argv.includes('--check')) {
  const current = existsSync(outFile) ? readFileSync(outFile, 'utf8') : '';
  if (current !== spec) {
    console.error('openapi.yaml is stale; run: pnpm docs:openapi');
    process.exit(1);
  }
  console.log('openapi.yaml is up to date');
} else {
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, spec);
  const operations = [...collect().values()].reduce((sum, ops) => sum + ops.length, 0);
  console.log(`wrote ${outFile} (${operations} operations)`);
}
