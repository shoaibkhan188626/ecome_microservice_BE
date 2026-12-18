/**
 * Checkout failure-case verification.
 *
 * Proves the system fails closed:
 *  1. Insufficient stock cannot be added to the cart (409, stock unchanged).
 *  2. An uncaptured payment cannot confirm an order (402, order stays
 *     pending, reservation held until cancel releases it).
 *  3. Confirming payment twice is rejected (400, stock decremented once).
 *
 * Requires: seed-admin + seed-catalog already run, PAYMENT_MOCK_MODE=true.
 *
 *   SEED_ADMIN_EMAIL=admin@example.com \
 *   SEED_ADMIN_PASSWORD='<password>' \
 *   node tests/e2e/checkout-failures.mjs
 */

const baseUrl = (process.env.API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const adminEmail = process.env.SEED_ADMIN_EMAIL;
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
const SKU = 'E2E-HEADPHONES-001';

if (!adminEmail || !adminPassword) {
  console.error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required');
  process.exit(1);
}

async function request(path, { method = 'GET', token, body, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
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

function assertStatus(result, expected, label) {
  if (result.status !== expected) {
    throw new Error(
      `${label}: expected HTTP ${expected}, got ${result.status}: ${JSON.stringify(result.payload)}`,
    );
  }
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

const address = {
  fullName: 'E2E Customer',
  addressLine1: '1 Test Street',
  city: 'Nanded',
  state: 'Maharashtra',
  postalCode: '431601',
  country: 'IN',
  phone: '+919999999999',
};

async function registerCustomer(runId, label) {
  const customer = assertOk(
    await request('/api/auth/register', {
      method: 'POST',
      body: {
        email: `e2e-${label}-${runId}@example.com`,
        password: 'CustomerDev12345',
        firstName: 'E2E',
        lastName: 'Customer',
      },
    }),
    `Register ${label}`,
  );
  return customer.accessToken;
}

async function createOrder(token, productId, runId, label) {
  assertOk(
    await request('/api/cart/items', {
      method: 'POST',
      token,
      body: { productId, sku: SKU, quantity: 1 },
    }),
    `Add to cart (${label})`,
  );
  return assertOk(
    await request('/api/orders', {
      method: 'POST',
      token,
      headers: { 'idempotency-key': `e2e-${label}-order-${runId}` },
      body: {
        shippingAddress: address,
        billingAddress: address,
        paymentMethod: 'UPI',
        shippingMethod: 'standard',
      },
    }),
    `Create order (${label})`,
  );
}

async function createPayment(token, order, runId, label) {
  const result = assertOk(
    await request('/api/payments', {
      method: 'POST',
      token,
      headers: { 'idempotency-key': `e2e-${label}-payment-${runId}` },
      body: {
        orderId: order._id,
        amount: order.total,
        currency: order.currency,
        provider: 'razorpay',
      },
    }),
    `Create payment (${label})`,
  );
  return result.payment;
}

async function main() {
  const runId = Date.now();

  const admin = assertOk(
    await request('/api/auth/login', {
      method: 'POST',
      body: { email: adminEmail, password: adminPassword },
    }),
    'Admin login',
  );
  const adminToken = admin.accessToken;

  const products = assertOk(
    await request(
      `/api/products?search=${encodeURIComponent('E2E Wireless Headphones')}&limit=100`,
    ),
    'Product lookup',
  );
  const product = products.find((item) => item.sku === SKU);
  if (!product) throw new Error(`Seed product ${SKU} not found; run seed:catalog first`);

  const getInventory = async (label) =>
    assertOk(await request(`/api/inventory/${SKU}`, { token: adminToken }), label);

  // Case 1: insufficient stock is rejected at the cart.
  const before1 = await getInventory('Inventory before case 1');
  const token1 = await registerCustomer(runId, 'stock');
  const tooMany = await request('/api/cart/items', {
    method: 'POST',
    token: token1,
    body: { productId: product._id, sku: SKU, quantity: before1.available + 10 },
  });
  assertStatus(tooMany, 409, 'Insufficient stock add-to-cart');
  const after1 = await getInventory('Inventory after case 1');
  assertEqual(after1.quantity, before1.quantity, 'Case 1 stock quantity');
  assertEqual(after1.reserved, before1.reserved, 'Case 1 reserved quantity');
  console.log('Case 1 PASS: insufficient stock rejected with 409, stock unchanged');

  // Case 2: uncaptured payment cannot confirm; cancel releases reservation.
  const before2 = await getInventory('Inventory before case 2');
  const token2 = await registerCustomer(runId, 'uncaptured');
  const order2 = await createOrder(token2, product._id, runId, 'uncaptured');
  const payment2 = await createPayment(token2, order2, runId, 'uncaptured');
  assertEqual(payment2.status, 'pending', 'Case 2 payment status');

  const confirm2 = await request(`/api/orders/${order2._id}/payment`, {
    method: 'POST',
    token: token2,
    body: { paymentId: payment2._id },
  });
  assertStatus(confirm2, 402, 'Uncaptured payment confirm');

  const order2After = assertOk(
    await request(`/api/orders/${order2._id}`, { token: token2 }),
    'Case 2 order readback',
  );
  assertEqual(order2After.status, 'pending', 'Case 2 order status');
  assertEqual(order2After.paymentStatus, 'pending', 'Case 2 payment status');

  const held = await getInventory('Inventory while reservation held');
  assertEqual(held.reserved, before2.reserved + 1, 'Case 2 reserved while pending');
  assertEqual(held.quantity, before2.quantity, 'Case 2 quantity while pending');

  const cancelled = assertOk(
    await request(`/api/orders/${order2._id}/cancel`, {
      method: 'POST',
      token: token2,
      body: { reason: 'E2E uncaptured payment case' },
    }),
    'Case 2 cancel order',
  );
  assertEqual(cancelled.status, 'cancelled', 'Case 2 cancelled status');

  const after2 = await getInventory('Inventory after case 2');
  assertEqual(after2.reserved, before2.reserved, 'Case 2 reserved after cancel');
  assertEqual(after2.quantity, before2.quantity, 'Case 2 quantity after cancel');
  console.log('Case 2 PASS: uncaptured payment rejected with 402, cancel released reservation');

  // Case 3: duplicate confirm is rejected and stock moves only once.
  const before3 = await getInventory('Inventory before case 3');
  const token3 = await registerCustomer(runId, 'duplicate');
  const order3 = await createOrder(token3, product._id, runId, 'duplicate');
  const payment3 = await createPayment(token3, order3, runId, 'duplicate');

  const capture3 = assertOk(
    await request(`/api/payments/${payment3._id}/capture`, {
      method: 'POST',
      token: adminToken,
      body: {},
    }),
    'Case 3 capture payment',
  );
  assertEqual(capture3.status, 'captured', 'Case 3 capture status');

  const confirmed3 = assertOk(
    await request(`/api/orders/${order3._id}/payment`, {
      method: 'POST',
      token: token3,
      body: { paymentId: payment3._id },
    }),
    'Case 3 confirm payment',
  );
  assertEqual(confirmed3.status, 'confirmed', 'Case 3 order status');
  assertEqual(confirmed3.paymentStatus, 'paid', 'Case 3 payment status');

  const duplicate = await request(`/api/orders/${order3._id}/payment`, {
    method: 'POST',
    token: token3,
    body: { paymentId: payment3._id },
  });
  assertStatus(duplicate, 400, 'Duplicate payment confirm');

  const after3 = await getInventory('Inventory after case 3');
  assertEqual(after3.quantity, before3.quantity - 1, 'Case 3 stock decremented once');
  assertEqual(after3.reserved, before3.reserved, 'Case 3 reserved quantity');
  console.log('Case 3 PASS: duplicate confirm rejected with 400, stock decremented once');

  console.log('CHECKOUT FAILURE CASES PASS');
}

main().catch((error) => {
  console.error(`Checkout failure cases failed: ${error.message}`);
  process.exit(1);
});
