import crypto from 'node:crypto';

/**
 * Duplicate Razorpay webhook e2e.
 *
 * Proves the money path survives provider retries: a signed
 * `payment.captured` webhook is delivered twice; the second delivery must
 * be recognised as already processed, the order confirms exactly once and
 * stock decreases exactly once.
 *
 * Requires: dev stack up with PAYMENT_MOCK_MODE=true and
 * RAZORPAY_WEBHOOK_SECRET set in the payment-service environment to the
 * same value passed here. Seed first (seed:admin + seed:catalog).
 */
const base = process.env.API_BASE_URL || 'http://127.0.0.1:3000';
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
const adminEmail = process.env.SEED_ADMIN_EMAIL;
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
if (!webhookSecret || !adminEmail || !adminPassword) {
  console.error('RAZORPAY_WEBHOOK_SECRET, SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required');
  process.exit(1);
}

async function req(path, { method = 'GET', token, body, headers = {}, raw } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  return { status: response.status, payload: await response.json().catch(() => null) };
}

function ok(res, label) {
  if (res.status < 200 || res.status >= 300 || !res.payload?.success) {
    throw new Error(`${label} failed: HTTP ${res.status} ${JSON.stringify(res.payload)}`);
  }
  return res.payload.data;
}

const admin = ok(
  await req('/api/auth/login', {
    method: 'POST',
    body: { email: adminEmail, password: adminPassword },
  }),
  'admin login',
);
const products = ok(
  await req('/api/products?search=E2E%20Wireless%20Headphones&limit=100'),
  'product lookup',
);
const product = products.find((p) => p.sku === 'E2E-HEADPHONES-001');
if (!product) throw new Error('seeded product not found; run pnpm seed:catalog first');

const before = ok(
  await req(`/api/inventory/${product.sku}`, { token: admin.accessToken }),
  'inventory before',
);

const customer = ok(
  await req('/api/auth/register', {
    method: 'POST',
    body: {
      email: `webhook-e2e-${Date.now()}@example.com`,
      password: 'CustomerDev12345',
      firstName: 'Webhook',
      lastName: 'E2E',
    },
  }),
  'customer register',
);
ok(
  await req('/api/cart/items', {
    method: 'POST',
    token: customer.accessToken,
    body: { productId: product._id, sku: product.sku, quantity: 1 },
  }),
  'cart add',
);
const address = {
  fullName: 'Webhook E2E',
  addressLine1: '1 Test Street',
  city: 'Nanded',
  state: 'Maharashtra',
  postalCode: '431601',
  country: 'IN',
  phone: '+919999999999',
};
const order = ok(
  await req('/api/orders', {
    method: 'POST',
    token: customer.accessToken,
    headers: { 'idempotency-key': `webhook-order-${Date.now()}` },
    body: {
      shippingAddress: address,
      billingAddress: address,
      paymentMethod: 'UPI',
      shippingMethod: 'standard',
    },
  }),
  'order create',
);
const payment = ok(
  await req('/api/payments', {
    method: 'POST',
    token: customer.accessToken,
    headers: { 'idempotency-key': `webhook-pay-${Date.now()}` },
    body: {
      orderId: order._id,
      amount: order.total,
      currency: order.currency,
      provider: 'razorpay',
    },
  }),
  'payment create',
);
console.log(
  `order ${order.orderNumber} payment ${(payment.payment?._id || payment._id)} providerOrderId ${(payment.payment?.providerOrderId || payment.providerOrderId)}`,
);

const payload = JSON.stringify({
  event: 'payment.captured',
  payload: {
    payment: {
      entity: {
        id: (payment.payment?.providerPaymentId || payment.providerPaymentId) || `pay_e2e_${Date.now()}`,
        order_id: (payment.payment?.providerOrderId || payment.providerOrderId),
        amount: Math.round(order.total * 100),
        currency: order.currency,
        status: 'captured',
      },
    },
  },
});
const signature = crypto.createHmac('sha256', webhookSecret).update(payload).digest('hex');
const delivery = () =>
  req('/api/payments/webhooks/razorpay', {
    method: 'POST',
    raw: payload,
    headers: { 'x-razorpay-signature': signature },
  });

const first = await delivery();
console.log(`first delivery: HTTP ${first.status} ${JSON.stringify(first.payload)}`);
if (first.status !== 200 || first.payload?.received !== true)
  throw new Error('first webhook delivery not accepted');

const second = await delivery();
console.log(`second delivery: HTTP ${second.status} ${JSON.stringify(second.payload)}`);
const duplicateHandled =
  second.payload?.alreadyProcessed === true ||
  second.payload?.duplicate === true ||
  /already/i.test(JSON.stringify(second.payload));
if (!duplicateHandled) throw new Error('duplicate webhook was not recognised as already processed');

const confirmed = ok(
  await req(`/api/orders/${order._id}/payment`, {
    method: 'POST',
    token: customer.accessToken,
    body: { paymentId: (payment.payment?._id || payment._id) },
  }),
  'order payment confirm',
);
if (confirmed.status !== 'confirmed' || confirmed.paymentStatus !== 'paid') {
  throw new Error(`order not confirmed/paid: ${confirmed.status}/${confirmed.paymentStatus}`);
}

const after = ok(
  await req(`/api/inventory/${product.sku}`, { token: admin.accessToken }),
  'inventory after',
);
if (after.quantity !== before.quantity - 1) {
  throw new Error(`stock moved wrong: before ${before.quantity}, after ${after.quantity}`);
}
if (after.reserved !== before.reserved) {
  throw new Error(`reservation leak: before ${before.reserved}, after ${after.reserved}`);
}
console.log('DUPLICATE WEBHOOK E2E PASS');

