// PR5 live check: coupon apply, shipping threshold, GST-inclusive total.
const BASE = process.env.API_BASE_URL || 'http://127.0.0.1:3000';
const adminEmail = process.env.SEED_ADMIN_EMAIL;
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
async function req(path, { method = 'GET', token, body, headers = {} } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  let payload = null;
  try { payload = await res.json(); } catch {}
  return { status: res.status, payload };
}
const assert = (cond, label) => { if (!cond) throw new Error(`ASSERT FAILED: ${label}`); console.log(`ok - ${label}`); };
const address = { fullName: 'E2E Customer', addressLine1: 'Test Street', city: 'Nanded', state: 'Maharashtra', postalCode: '431601', country: 'India', phone: '9999999999' };

const admin = await req('/api/auth/login', { method: 'POST', body: { email: adminEmail, password: adminPassword } });
const adminToken = admin.payload?.data?.accessToken;
assert(adminToken, 'admin login');

const code = `PR5${Date.now() % 100000}`;
const coupon = await req('/api/orders/coupons', { method: 'POST', token: adminToken, body: { code, type: 'percent', value: 10, maxDiscount: 500 } });
assert(coupon.status === 201, `coupon create (${coupon.status})`);

const email = `pr5-customer-${Date.now()}@example.com`;
await req('/api/auth/register', { method: 'POST', body: { email, password: 'CustomerDev12345', firstName: 'PR5', lastName: 'Customer' } });
const cust = await req('/api/auth/login', { method: 'POST', body: { email, password: 'CustomerDev12345' } });
const custToken = cust.payload?.data?.accessToken;
assert(custToken, 'customer login');

const products = await req('/api/products?search=E2E%20Wireless%20Headphones&limit=100');
const product = (products.payload?.data?.products || products.payload?.data || []).find((p) => p.sku === 'E2E-HEADPHONES-001');
assert(product, 'seeded product found');

const cart = await req('/api/cart/items', { method: 'POST', token: custToken, body: { productId: product._id, sku: product.sku, quantity: 1 } });
assert(cart.status === 201 || cart.status === 200, `cart add (${cart.status})`);

const order = await req('/api/orders', {
  method: 'POST', token: custToken,
  headers: { 'idempotency-key': `pr5-${Date.now()}` },
  body: { shippingAddress: address, billingAddress: address, paymentMethod: 'UPI', shippingMethod: 'standard', couponCode: code },
});
assert(order.status === 201, `order create with coupon (${order.status})`);
const o = order.payload.data;
console.log(JSON.stringify({ subtotal: o.subtotal, discount: o.discount, tax: o.tax, shippingCost: o.shippingCost, total: o.total, couponCode: o.couponCode }));
assert(o.couponCode === code, 'couponCode recorded');
assert(o.discount === 499.9, '10% discount capped math (4999 -> 499.9)');
assert(Math.abs(o.total - (o.subtotal - o.discount)) < 0.01, 'standard shipping free above 999 (total has no shipping added)');
const expectedTotal = Math.round((o.subtotal - o.discount) * 100) / 100;
assert(Math.abs(o.total - expectedTotal) < 0.01, 'GST-inclusive total: no tax added on top');
console.log('note: tax/shippingCost not in order response serializer');

const bad = await req('/api/orders/coupons/validate', { method: 'POST', token: custToken, body: { code: 'NOPE123', subtotal: 1000 } });
assert(bad.payload?.data?.valid === false, 'invalid coupon rejected in validate');
console.log('PR5 E2E PASS');
