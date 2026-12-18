import { Router } from 'express';
import {
  webhookIdempotency,
  requireAdmin,
  requireAdminOrService,
  requireUserOrService,
  requireAdminOrVendor,
} from '@ecommerce/common';
import paymentController from '../controllers/payment-controller.js';
import webhookController from '../controllers/webhook-controller.js';
import payoutController from '../controllers/payout-controller.js';
import { verifyRazorpayWebhook, verifyStripeWebhook } from '../middlewares/webhook-auth.js';

const router = Router();

/**
 * Authorization model:
 *  - create/read/status/order/user : owner, admin, or service caller
 *    (ownership enforced in the controller once the payment is loaded;
 *     user-listing is checked against the path param there too)
 *  - capture/refund                : admin or service caller only
 *  - webhook debug/list            : admin only
 *  - provider webhooks             : signature verified FIRST, then
 *                                    idempotency persistence
 *  - methods                       : public (no secrets; publishable
 *                                    identifiers only, truncated)
 */

router.post('/', requireUserOrService, paymentController.createPayment.bind(paymentController));

// Vendor payout ledger (Phase 3): admin creates/settles, vendor reads own.
router.post('/payouts', requireAdmin, payoutController.create);
router.get('/payouts', requireAdminOrVendor, payoutController.list);
router.post('/payouts/:payoutId/mark-paid', requireAdmin, payoutController.markPaid);
router.get('/methods', paymentController.getPaymentMethods.bind(paymentController));

// Webhook debug/admin routes must be registered before /:paymentId.
router.get(
  '/webhooks/status/:eventId',
  requireAdmin,
  webhookController.getWebhookStatus.bind(webhookController),
);

router.get('/webhooks/list', requireAdmin, webhookController.listWebhooks.bind(webhookController));

router.post(
  '/webhooks/razorpay',
  verifyRazorpayWebhook,
  webhookIdempotency({
    provider: 'razorpay',
    getEventId: (req) => req.webhookEventId,
    getEventType: (req) => req.body?.event,
  }),
  webhookController.razorpayWebhook.bind(webhookController),
);

router.post(
  '/webhooks/stripe',
  verifyStripeWebhook,
  webhookIdempotency({
    provider: 'stripe',
    // The payload event id (evt_...), NOT the signature header: the
    // signature changes per delivery attempt, the event id does not.
    getEventId: (req) => req.webhookEventId || req.verifiedWebhookEvent?.id,
    getEventType: (req) => req.verifiedWebhookEvent?.type || req.body?.type,
  }),
  webhookController.stripeWebhook.bind(webhookController),
);

router.get(
  '/order/:orderId',
  requireUserOrService,
  paymentController.getPaymentByOrder.bind(paymentController),
);

router.get(
  '/user/:userId',
  requireUserOrService,
  paymentController.getUserPayments.bind(paymentController),
);

router.get(
  '/:paymentId',
  requireUserOrService,
  paymentController.getPaymentById.bind(paymentController),
);

router.get(
  '/:paymentId/status',
  requireUserOrService,
  paymentController.getPaymentStatus.bind(paymentController),
);

router.post(
  '/:paymentId/capture',
  requireAdminOrService,
  paymentController.capturePayment.bind(paymentController),
);

router.post(
  '/:paymentId/refund',
  requireAdminOrService,
  paymentController.refundPayment.bind(paymentController),
);

export default router;
