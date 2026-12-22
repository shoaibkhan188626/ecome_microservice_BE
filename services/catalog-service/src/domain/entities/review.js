import mongoose from 'mongoose';

/**
 * Product review. One review per user per product (unique index);
 * editing replaces the old one. verifiedPurchase is set by the
 * service after checking the order service, never trusted from body.
 */

const reviewSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, trim: true, maxlength: 120 },
    body: { type: String, trim: true, maxlength: 2000 },
    verifiedPurchase: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

reviewSchema.index({ productId: 1, userId: 1 }, { unique: true });

const round1 = (n) => Math.round(n * 10) / 10;

export function aggregateRatings(ratings) {
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of ratings) {
    const bucket = Math.min(5, Math.max(1, Math.round(r)));
    distribution[bucket] += 1;
  }
  const count = ratings.length;
  const average = count ? round1(ratings.reduce((a, b) => a + b, 0) / count) : 0;
  return { count, average, distribution };
}

export default mongoose.models.Review || mongoose.model('Review', reviewSchema);
