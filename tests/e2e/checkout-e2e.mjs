/**
 * Checkout end-to-end verification (happy path).
 *
 * Registers a fresh customer, adds the seeded product to the cart, creates
 * an order (reserving inventory), creates and captures a mock Razorpay
 * payment as admin, confirms payment on the order (committing inventory),
 * and verifies the stock actually decreased.
 *
 * Requires: seed-admin + seed-catalog already run, PAYMENT_MOCK_MODE=true.
 *
 *   SEED_ADMIN_EMAIL=admin@example.com \
 *   SEED_ADMIN_PASSWORD='<password>' \
 *   node tests/e2e/checkout-e2e.mjs
 */

const baseUrl = (process.env.API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const adminEmail = process.env.SEED_ADMIN_EMAIL;
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
const SKU = 'E2E-HEADPHONES-001';
const QUANTITY = 2;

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

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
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

  const customer = assertOk(
    await request('/api/auth/register', {
      method: 'POST',
      body: {
        email: `e2e-customer-${runId}@example.com`,
        password: 'CustomerDev12345',
        firstName: 'E2E',
        lastName: 'Customer',
      },
    }),
    'Customer register',
  );
  const customerToken = customer.accessToken;
  console.log(`Customer registered: ${customer.user.email}`);

  const products = assertOk(
    await request(
      `/api/products?search=${encodeURIComponent('E2E Wireless Headphones')}&limit=100`,
    ),
    'Product lookup',
  );
  const product = products.find((item) => item.sku === SKU);
  if (!product) throw new Error(`Seed product ${SKU} not found; run seed:catalog first`);
  assertEqual(product.status, 'active', 'Product status');

  const inventoryBefore = assertOk(
    await request(`/api/inventory/${SKU}`, { token: admin.accessToken }),
    'Inventory before',
  );
  if (inventoryBefore.available < QUANTITY) {
    throw new Error(`Not enough stock: available ${inventoryBefore.available}`);
  }
  console.log(
    `Inventory before: quantity=${inventoryBefore.quantity} reserved=${inventoryBefore.reserved} available=${inventoryBefore.available}`,
  );

  const cart = assertOk(
    await request('/api/cart/items', {
      method: 'POST',
      token: customerToken,
      body: { productId: product._id, sku: SKU, quantity: QUANTITY },
    }),
    'Add to cart',
  );
  assertEqual(cart.items.length, 1, 'Cart item count');
  console.log(`Cart total: ${cart.total}`);

  const address = {
    fullName: 'E2E Customer',
    addressLine1: '1 Test Street',
    city: 'Nanded',
    state: 'Maharashtra',
    postalCode: '431601',
    country: 'IN',
    phone: '+919999999999',
  };
  const order = assertOk(
    await request('/api/orders', {
      method: 'POST',
      token: customerToken,
      headers: { 'idempotency-key': `e2e-checkout-${runId}` },
      body: {
        shippingAddress: address,
        billingAddress: address,
        paymentMethod: 'UPI',
        shippingMethod: 'standard',
      },
    }),
    'Create order',
  );
  assertEqual(order.status, 'pending', 'Order status after create');
  assertEqual(order.paymentStatus, 'pending', 'Payment status after create');
  console.log(`Order created: ${order.orderNumber} total=${order.total} ${order.currency}`);

  const paymentResult = assertOk(
    await request('/api/payments', {
      method: 'POST',
      token: customerToken,
      headers: { 'idempotency-key': `e2e-payment-${runId}` },
      body: {
        orderId: order._id,
        amount: order.total,
        currency: order.currency,
        provider: 'razorpay',
      },
    }),
    'Create payment',
  );
  const payment = paymentResult.payment;
  assertEqual(payment.status, 'pending', 'Payment status after create');
  console.log(`Payment created: ${payment._id} amount=${payment.amount} ${payment.currency}`);

  const capture = assertOk(
    await request(`/api/payments/${payment._id}/capture`, {
      method: 'POST',
      token: admin.accessToken,
      body: {},
    }),
    'Capture payment',
  );
  assertEqual(capture.status, 'captured', 'Capture status');
  console.log('Payment captured (mock)');

  const confirmed = assertOk(
    await request(`/api/orders/${order._id}/payment`, {
      method: 'POST',
      token: customerToken,
      body: { paymentId: payment._id },
    }),
    'Confirm order payment',
  );
  assertEqual(confirmed.status, 'confirmed', 'Order status after payment');
  assertEqual(confirmed.paymentStatus, 'paid', 'Payment status after payment');
  console.log(`Order confirmed: ${confirmed.orderNumber}`);

  const inventoryAfter = assertOk(
    await request(`/api/inventory/${SKU}`, { token: admin.accessToken }),
    'Inventory after',
  );
  assertEqual(inventoryAfter.quantity, inventoryBefore.quantity - QUANTITY, 'Stock quantity');
  assertEqual(inventoryAfter.reserved, inventoryBefore.reserved, 'Reserved quantity');
  assertEqual(inventoryAfter.available, inventoryBefore.available - QUANTITY, 'Available stock');
  console.log(
    `Inventory after: quantity=${inventoryAfter.quantity} reserved=${inventoryAfter.reserved} available=${inventoryAfter.available}`,
  );

  console.log(
    JSON.stringify(
      {
        orderNumber: confirmed.orderNumber,
        orderStatus: confirmed.status,
        paymentStatus: confirmed.paymentStatus,
        total: confirmed.total,
        currency: confirmed.currency,
        sku: SKU,
        quantity: QUANTITY,
        stockBefore: inventoryBefore.quantity,
        stockAfter: inventoryAfter.quantity,
      },
      null,
      2,
    ),
  );
  console.log('CHECKOUT E2E PASS');
}

main().catch((error) => {
  console.error(`Checkout e2e failed: ${error.message}`);
  process.exit(1);
});
