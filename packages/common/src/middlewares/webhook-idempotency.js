import WebhookEvent from '../infrastructure/database/webhook-event.js';

/**
 * Webhook idempotency middleware.
 *
 * IMPORTANT: this must run AFTER provider signature verification.
 * Running it first would let an unauthenticated caller pre-register an
 * event id (blocking the genuine delivery) or get a 200 "already
 * processed" for a forged replay. The payment routes therefore verify
 * the signature in a preceding middleware and only then claim the event.
 *
 * Claim semantics (atomic where Mongo allows):
 *  - first delivery      -> record created as "processing", handler runs
 *  - duplicate completed -> 200 already_processed, handler does NOT run
 *  - duplicate in flight -> 409 processing
 *  - retry after failure -> record flipped failed -> processing, handler runs
 */
export const webhookIdempotency = (options = {}) => {
  const { provider, getEventId, getEventType } = options;

  return async (req, res, next) => {
    try {
      const eventId = getEventId(req);
      const eventType = getEventType(req) || 'unknown';

      if (!eventId) {
        return res.status(400).json({ error: 'Missing event ID' });
      }

      const filter = { providerEventId: String(eventId), provider };

      let webhookEvent = null;
      try {
        webhookEvent = await WebhookEvent.create({
          ...filter,
          eventType,
          payload: req.body,
          status: 'processing',
        });
      } catch (err) {
        if (err?.code !== 11000) throw err; // not a duplicate-key race
      }

      if (!webhookEvent) {
        // Someone else claimed it first. Only a failed attempt may retry,
        // and that transition is a single atomic update.
        webhookEvent = await WebhookEvent.findOneAndUpdate(
          { ...filter, status: 'failed' },
          {
            $set: { eventType, payload: req.body, status: 'processing' },
            $unset: { errorMessage: '' },
          },
          { new: true },
        );
      }

      if (!webhookEvent) {
        const existing = await WebhookEvent.findOne(filter);
        if (existing?.status === 'completed') {
          return res.status(200).json({
            status: 'already_processed',
            message: 'Event already handled',
          });
        }
        return res.status(409).json({
          status: 'processing',
          message: 'Event currently being processed',
        });
      }

      req.webhookEvent = webhookEvent;
      next();
    } catch (error) {
      next(error);
    }
  };
};

export default webhookIdempotency;
