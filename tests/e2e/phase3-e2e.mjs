/**
 * Phase 3 runtime verification: vendor flow, tenant isolation, refund.
 * Requires dev stack with PAYMENT_MOCK_MODE=true, admin + catalog seeded.
 */
const API = process.env.API_BASE_URL || 'http://127.0.0.1:3000';
const adminEmail = process.env.SEED_ADMIN_EMAIL;
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
if (!adminEmail || !adminPassword) throw new Error('SEED_ADMIN_EMAIL/PASSWORD required');
const stamp = Date.now();

async function call(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, data: json.data };
}
function assert(cond, label) {
  if (!cond) throw new Error(`ASSERT FAILED: ${label}`);
  console.log(`ok - ${label}`);
}

const adminLogin = await call('POST', '/api/auth/login', {
  body: { email: adminEmail, password: adminPassword },
});
const admin = adminLogin.data.accessToken || adminLogin.data.token;
assert(admin, 'admin login');

// Vendor flow
const vendorEmail = `vendor-${stamp}@example.com`;
await call('POST', '/api/auth/register', {
  body: { email: vendorEmail, password: 'VendorDev12345', firstName: 'Ven', lastName: 'Dor' },
});
const vendorLogin1 = await call('POST', '/api/auth/login', {
  body: { email: vendorEmail, password: 'VendorDev12345' },
});
const vendorToken1 = vendorLogin1.data.accessToken || vendorLogin1.data.token;
const apply = await call('POST', '/api/auth/vendors/apply', {
  token: vendorToken1,
  body: { storeName: `Store ${stamp}`, description: 'e2e vendor' },
});
assert(apply.status === 201 || apply.status === 200, `vendor apply (${apply.status})`);
const vendorId = apply.data._id || apply.data.id;
const approve = await call('POST', `/api/auth/vendors/${vendorId}/approve`, { token: admin, body: {} });
assert(approve.status === 200, `vendor approve (${approve.status})`);
const vendorLogin2 = await call('POST', '/api/auth/login', {
  body: { email: vendorEmail, password: 'VendorDev12345' },
});
const vendor = vendorLogin2.data.accessToken || vendorLogin2.data.token;

// Vendor creates product (draft, ownership forced), admin publishes
const cats = await call('GET', '/api/categories');
const categoryId = (cats.data[0] || {})._id || (cats.data.categories?.[0] || {})._id;
assert(categoryId, 'category exists');
const sku = `VENDOR-${stamp}`;
const created = await call('POST', '/api/products', {
  token: vendor,
  body: {
    name: `Vendor Product ${stamp}`,
    description: 'vendor e2e product',
    category: categoryId,
    basePrice: 1000,
    sku,
    status: 'active',
  },
});
assert(created.status === 201, `vendor product create (${created.status})`);
assert(created.data.status === 'draft', 'vendor cannot self-publish (draft)');
const productId = created.data._id;
const publish = await call('PUT', `/api/products/${productId}`, {
  token: admin,
  body: { status: 'active', currency: 'INR' },
});
assert(publish.status === 200, 'admin publishes vendor product');

// Vendor inventory own row
const inv = await call('POST', '/api/inventory', {
  token: vendor,
  body: { productId, sku, quantity: 10 },
});
assert(inv.status === 201 || inv.status === 200, `vendor inventory create (${inv.status})`);

// Customer buys vendor product -> vendor sub-order + payout ledger
const custEmail = `cust-${stamp}@example.com`;
await call('POST', '/api/auth/register', {
  body: { email: custEmail, password: 'CustomerDev12345', firstName: 'Cus', lastName: 'Tomer' },
});
const custLogin = await call('POST', '/api/auth/login', {
  body: { email: custEmail, password: 'CustomerDev12345' },
});
const customer = custLogin.data.accessToken || custLogin.data.token;
const addCart = await call('POST', '/api/cart/items', {
  token: customer,
  body: { productId, sku, quantity: 2 },
});
assert(addCart.status === 200 || addCart.status === 201, `cart add (${addCart.status})`);
const address = {
  fullName: 'E2E Customer', addressLine1: '1 Test Road', city: 'Nanded',
  state: 'Maharashtra', postalCode: '431601', country: 'India', phone: '9999999999',
};
const order = await call('POST', '/api/orders', {
  token: customer,
  headers: { 'Idempotency-Key': `phase3-${stamp}` },
  body: { shippingAddress: address, billingAddress: address, paymentMethod: 'UPI', shippingMethod: 'standard' },
});
assert(order.status === 201, `order create (${order.status})`);
const orderId = order.data._id || order.data.id;
assert(Array.isArray(order.data.vendorOrders) && order.data.vendorOrders.length === 1, 'one vendor sub-order');

const payment = await call('POST', '/api/payments', {
  token: customer,
  headers: { 'Idempotency-Key': `phase3-pay-${stamp}` },
  body: { orderId, amount: order.data.totalAmount || order.data.total, currency: 'INR', provider: 'razorpay' },
});
assert(payment.status === 201 || payment.status === 200, `payment create (${payment.status})`);
const paymentId = payment.data.payment?._id || payment.data._id || payment.data.id;
const capture = await call('POST', `/api/payments/${paymentId}/capture`, { token: admin, body: {} });
assert(capture.status === 200, `payment capture (${capture.status})`);
const confirm = await call('POST', `/api/orders/${orderId}/payment`, {
  token: customer,
  body: { paymentId },
});
assert(confirm.status === 200, `order confirm (${confirm.status})`);

// Payout ledger row for vendor sub-order
const payout = await call('POST', '/api/payments/payouts', {
  token: admin,
  body: {
    vendorId: apply.data.userId,
    orderId,
    paymentId,
    currency: 'INR',
    grossAmount: order.data.vendorOrders[0].subtotal,
    commissionRate: 10,
  },
});
assert(payout.status === 201, `payout ledger create (${payout.status})`);
assert(payout.data.netAmount > 0 && payout.data.commissionAmount > 0, 'payout split computed');

// Tenant isolation: unknown slug fails closed; default catalog still readable
const unknownTenant = await call('GET', '/api/products', { headers: { 'x-tenant-slug': 'no-such-store' } });
assert(unknownTenant.status === 404, `unknown tenant slug 404 (${unknownTenant.status})`);
const defaultProducts = await call('GET', '/api/products?limit=5');
assert(defaultProducts.status === 200, 'default tenant catalog readable');

// Refund: cancel paid order -> refunded + restock
const invBefore = await call('GET', `/api/inventory/${sku}`, { token: admin });
const cancel = await call('POST', `/api/orders/${orderId}/cancel`, {
  token: customer,
  body: { reason: 'phase3 e2e refund check' },
});
assert(cancel.status === 200, `paid order cancel (${cancel.status})`);
assert(cancel.data.paymentStatus === 'refunded', 'order paymentStatus refunded');
assert(Boolean(cancel.data.refundId), 'refund id recorded');
const invAfter = await call('GET', `/api/inventory/${sku}`, { token: admin });
assert(invAfter.data.quantity === invBefore.data.quantity + 2, 'stock restocked after refund');

console.log('PHASE3 E2E PASS');


