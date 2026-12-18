/**
 * Idempotent catalog seed for checkout e2e.
 *
 * Logs in as the seeded admin and ensures one category, one published
 * product and one inventory record exist. Safe to re-run: existing records
 * are reused and stock is never reset.
 *
 *   SEED_ADMIN_EMAIL=admin@example.com \
 *   SEED_ADMIN_PASSWORD='<password>' \
 *   node tests/e2e/seed-catalog.mjs
 */

const baseUrl = (process.env.API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const email = process.env.SEED_ADMIN_EMAIL;
const password = process.env.SEED_ADMIN_PASSWORD;

const CATEGORY = { name: 'E2E Electronics', slug: 'e2e-electronics' };
const PRODUCT = {
  name: 'E2E Wireless Headphones',
  description: 'Seed product for checkout end-to-end verification.',
  basePrice: 4999,
  sku: 'E2E-HEADPHONES-001',
};
const INITIAL_STOCK = 25;

if (!email || !password) {
  console.error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required');
  process.exit(1);
}

async function request(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload };
}

function assertOk(result, label) {
  if (result.status < 200 || result.status >= 300 || !result.payload?.success) {
    throw new Error(`${label} failed (${result.status}): ${JSON.stringify(result.payload)}`);
  }
  return result.payload.data;
}

async function main() {
  const login = assertOk(
    await request('/api/auth/login', { method: 'POST', body: { email, password } }),
    'Admin login',
  );
  const token = login.accessToken;

  let categoryResult = await request(`/api/categories/slug/${CATEGORY.slug}`);
  if (categoryResult.status === 404) {
    categoryResult = await request('/api/categories', {
      method: 'POST',
      token,
      body: { name: CATEGORY.name, description: 'Seed category for checkout e2e.' },
    });
    console.log(`Category created: ${CATEGORY.slug}`);
  } else {
    console.log(`Category already exists: ${CATEGORY.slug}`);
  }
  const category = assertOk(categoryResult, 'Category seed');

  const search = assertOk(
    await request(`/api/products?search=${encodeURIComponent(PRODUCT.name)}&limit=100`),
    'Product lookup',
  );
  let product = search.find((item) => item.sku === PRODUCT.sku);
  if (!product) {
    product = assertOk(
      await request('/api/products', {
        method: 'POST',
        token,
        body: { ...PRODUCT, category: category._id },
      }),
      'Product create',
    );
    console.log(`Product created: ${PRODUCT.sku}`);
  } else {
    console.log(`Product already exists: ${PRODUCT.sku}`);
  }

  // Product creation always starts as a draft; publish it for checkout.
  product = assertOk(
    await request(`/api/products/${product._id}`, {
      method: 'PUT',
      token,
      body: { status: 'active', currency: 'INR' },
    }),
    'Product publish',
  );

  let inventoryResult = await request(`/api/inventory/${PRODUCT.sku}`, { token });
  if (inventoryResult.status === 404) {
    inventoryResult = await request('/api/inventory', {
      method: 'POST',
      token,
      body: { productId: product._id, sku: PRODUCT.sku, quantity: INITIAL_STOCK },
    });
    console.log(`Inventory created: ${PRODUCT.sku} x ${INITIAL_STOCK}`);
  } else {
    console.log(`Inventory already exists: ${PRODUCT.sku} (stock left unchanged)`);
  }
  const inventory = assertOk(inventoryResult, 'Inventory seed');

  const availability = assertOk(
    await request('/api/inventory/check', {
      method: 'POST',
      token,
      body: { sku: PRODUCT.sku, quantity: 2 },
    }),
    'Inventory check',
  );
  if (!availability.canFulfill) {
    throw new Error(`Seed product cannot fulfil quantity 2: ${JSON.stringify(availability)}`);
  }

  console.log(
    JSON.stringify(
      {
        categoryId: category._id,
        productId: product._id,
        sku: product.sku,
        status: product.status,
        currency: product.currency,
        basePrice: product.basePrice,
        quantity: inventory.quantity,
        available: inventory.available,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(`Catalog seed failed: ${error.message}`);
  process.exit(1);
});
