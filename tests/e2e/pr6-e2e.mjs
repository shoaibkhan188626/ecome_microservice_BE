// PR6 live check: invoice, reviews, wishlist.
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

const email = `pr6-customer-${Date.now()}@example.com`;
await req('/api/auth/register', { method: 'POST', body: { email, password: 'CustomerDev12345', firstName: 'PR6', lastName: 'Customer' } });
const cust = await req('/api/auth/login', { method: 'POST', body: { email, password: 'CustomerDev12345' } });
const custToken = cust.payload?.data?.accessToken;
assert(custToken, 'customer login');

const products = await req('/api/products?search=E2E%20Wireless%20Headphones&limit=100');
const product = (products.payload?.data?.products || products.payload?.data || []).find((p) => p.sku === 'E2E-HEADPHONES-001');
assert(product, 'seeded product found');

// Wishlist toggle on, list, toggle off
const add = await req(`/api/products/${product._id}/wishlist`, { method: 'POST', token: custToken });
assert(add.status === 200 && add.payload?.data?.added === true, `wishlist add (${add.status})`);
const mine = await req('/api/products/wishlist', { token: custToken });
assert(mine.status === 200 && (mine.payload?.data?.items || []).length === 1, 'wishlist list has 1 item');
const remove = await req(`/api/products/${product._id}/wishlist`, { method: 'POST', token: custToken });
assert(remove.payload?.data?.added === false, 'wishlist toggle off');

// Review upsert + public list with aggregate
const review = await req(`/api/products/${product._id}/reviews`, { method: 'POST', token: custToken, body: { rating: 5, title: 'Great', body: 'Loved it' } });
assert(review.status === 201, `review create (${review.status})`);
const reviews = await req(`/api/products/${product._id}/reviews`);
assert(reviews.status === 200 && reviews.payload?.data?.summary?.count >= 1, 'reviews list with summary');
assert(reviews.payload.data.summary.average >= 1, 'rating average computed');

// Order then invoice
await req('/api/cart/items', { method: 'POST', token: custToken, body: { productId: product._id, sku: product.sku, quantity: 1 } });
const order = await req('/api/orders', {
  method: 'POST', token: custToken,
  headers: { 'idempotency-key': `pr6-${Date.now()}` },
  body: { shippingAddress: address, billingAddress: address, paymentMethod: 'UPI', shippingMethod: 'standard' },
});
assert(order.status === 201, `order create (${order.status})`);
const orderId = order.payload.data._id;
const invoice = await req(`/api/orders/${orderId}/invoice`, { token: custToken });
assert(invoice.status === 200, `invoice fetch (${invoice.status})`);
const inv = invoice.payload.data;
console.log(JSON.stringify({ invoiceNumber: inv.invoiceNumber, taxableValue: inv.taxableValue, cgst: inv.cgst, sgst: inv.sgst, igst: inv.igst, grandTotal: inv.grandTotal }));
assert(inv.invoiceNumber.startsWith('INV-'), 'invoice number present');
assert(Math.abs(inv.taxableValue + inv.cgst + inv.sgst + inv.igst - 4999) < 0.02, 'taxable + gst equals inclusive price');
assert(inv.grandTotal === order.payload.data.total, 'grand total matches order total');
console.log('PR6 E2E PASS');
