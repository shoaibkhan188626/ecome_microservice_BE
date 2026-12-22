import { ResponseHandler, createLogger } from '@ecommerce/common';
import config from '../../config/index.js';
import Review, { aggregateRatings } from '../../domain/entities/review.js';

const logger = createLogger('catalog-service:review', config.logLevel, config.isProduction);

class ReviewController {
  // Authenticated customer creates or updates their review.
  // verifiedPurchase stays false until order-service check lands;
  // it is never trusted from the request body.
  async upsert(req, res) {
    try {
      const { rating, title, body } = req.body;
      if (!(rating >= 1 && rating <= 5)) {
        return ResponseHandler.error(
          res,
          'VALIDATION_ERROR',
          'rating must be between 1 and 5',
          400,
        );
      }
      const review = await Review.findOneAndUpdate(
        { productId: req.params.id, userId: req.user.id },
        {
          tenantId: req.tenantId ?? null,
          rating,
          title,
          body,
          isActive: true,
        },
        { new: true, upsert: true, runValidators: true },
      );
      return ResponseHandler.success(res, review, 201);
    } catch (error) {
      logger.error('Upsert review error:', error);
      return ResponseHandler.error(res, 'REVIEW_CREATE_FAILED', 'Failed to save review', 500);
    }
  }

  // Public: reviews plus rating aggregate for a product.
  async list(req, res) {
    const reviews = await Review.find({ productId: req.params.id, isActive: true })
      .sort({ createdAt: -1 })
      .limit(100);
    const summary = aggregateRatings(reviews.map((r) => r.rating));
    return ResponseHandler.success(res, { summary, reviews });
  }
}

export default new ReviewController();
