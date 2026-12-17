import crypto from 'crypto';
import config from '../../config/index.js';
import { RazorpayGateway } from '../../domain/services/gateways/razorpay-gateway.js';
import { StripeGateway } from '../../domain/services/gateways/stripe-gateway.js';

/**
 * Provider signature verification for webhooks.
 *
 * This runs BEFORE webhook idempotency: an unverified request must never
 * claim an event id or receive an "already processed" response.
 * On success req.webhookVerified is set and, for Stripe, the verified
 * event (whose `id` is the real idempotency key) is attached.
 */

const razorpayGateway = new RazorpayGateway();
const stripeGateway = new StripeGateway();

function reject(res, message = 'Invalid webhook signature') {
  return res.status(400).json({ received: false, error: message });
}

export function verifyRazorpayWebhook(req, res, next) {
  if (!req.rawBody) return reject(res, 'Missing raw body');
  if (!config.razorPay?.webhookSecret) {
    return res.status(503).json({ received: false, error: 'Webhook not configured' });
  }
  const signature = req.headers['x-razorpay-signature'];
  if (!razorpayGateway.verifySignature(req.rawBody, signature)) {
    return reject(res);
  }
  req.webhookVerified = true;
  // Razorpay does not guarantee an event-id header on every delivery;
  // a digest of the signed body is a stable idempotency key for replays
  // of the exact same delivery.
  req.webhookEventId =
    req.headers['x-razorpay-event-id'] ||
    `razorpay_${crypto.createHash('sha256').update(req.rawBody).digest('hex')}`;
  return next();
}

export function verifyStripeWebhook(req, res, next) {
  if (!req.rawBody) return reject(res, 'Missing raw body');
  if (!config.stripe?.webhookSecret || !stripeGateway.client) {
    return res.status(503).json({ received: false, error: 'Webhook not configured' });
  }
  try {
    const event = stripeGateway.client.webhooks.constructEvent(
      req.rawBody,
      req.headers['stripe-signature'],
      config.stripe.webhookSecret,
    );
    req.webhookVerified = true;
    req.verifiedWebhookEvent = event;
    req.webhookEventId = event.id;
    return next();
  } catch {
    return reject(res);
  }
}
