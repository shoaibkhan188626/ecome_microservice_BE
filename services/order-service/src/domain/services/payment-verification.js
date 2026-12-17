/**
 * Payment verification for order confirmation.
 *
 * An order may only be marked paid when payment-service confirms a
 * payment that: exists, belongs to this order and this user, is in a
 * captured/succeeded state, and matches the order total and currency.
 * Anything else fails closed — the order stays pending and inventory
 * reservations are not committed.
 */

export const PAID_PAYMENT_STATUSES = ['succeeded', 'captured'];

function toCents(amount) {
  return Math.round(Number(amount) * 100);
}

export function validatePaymentForOrder(order, payment) {
  const fail = (reason) => ({ ok: false, reason });

  if (!payment || typeof payment !== 'object') {
    return fail('payment not found');
  }
  if (String(payment.orderId) !== String(order._id)) {
    return fail('payment does not belong to this order');
  }
  if (String(payment.userId) !== String(order.userId)) {
    return fail('payment does not belong to this user');
  }
  if (!PAID_PAYMENT_STATUSES.includes(String(payment.status).toLowerCase())) {
    return fail(`payment is not captured/succeeded (status: ${payment.status})`);
  }
  if (
    !Number.isFinite(Number(payment.amount)) ||
    toCents(payment.amount) !== toCents(order.total)
  ) {
    return fail('payment amount does not match order total');
  }
  const orderCurrency = String(order.currency || 'INR').toUpperCase();
  const paymentCurrency = String(payment.currency || '').toUpperCase();
  if (paymentCurrency !== orderCurrency) {
    return fail('payment currency does not match order currency');
  }
  return { ok: true, payment };
}

/**
 * Fetch the payment via the internal HTTP client (which attaches the
 * service key) and validate it against the order.
 * Throws an Error with .status 402 on mismatch, 502 when the payment
 * service cannot be reached — both fail closed.
 */
export async function fetchAndVerifyPayment(paymentClient, order, paymentId) {
  if (!paymentId) {
    const err = new Error('Payment verification failed: paymentId is required');
    err.status = 402;
    throw err;
  }

  let response;
  try {
    response = await paymentClient.get(`/api/payments/${encodeURIComponent(paymentId)}`);
  } catch (cause) {
    const err = new Error(
      cause?.status === 404
        ? 'Payment verification failed: payment not found'
        : 'Payment verification unavailable',
    );
    err.status = cause?.status === 404 ? 402 : 502;
    err.cause = cause;
    throw err;
  }

  const payment = response?.data ?? response;
  const result = validatePaymentForOrder(order, payment);
  if (!result.ok) {
    const err = new Error(`Payment verification failed: ${result.reason}`);
    err.status = 402;
    throw err;
  }
  return result.payment;
}
