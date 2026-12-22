import mongoose from 'mongoose';

/**
 * One wishlist per user per tenant. Items are product ids with the
 * time they were added; toggling is a pure function so the
 * add/remove logic is unit-testable without a database.
 */
const wishlistSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    items: [
      {
        productId: { type: mongoose.Schema.Types.ObjectId, required: true },
        addedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);

wishlistSchema.index({ tenantId: 1, userId: 1 }, { unique: true });

/** Toggle a product id in a list of ids. Returns { items, added }. */
export function toggleWishlistItem(productIds, productId) {
  const id = String(productId);
  const existing = productIds.map(String);
  if (existing.includes(id)) {
    return { items: existing.filter((p) => p !== id), added: false };
  }
  return { items: [...existing, id], added: true };
}

export default mongoose.models.Wishlist || mongoose.model('Wishlist', wishlistSchema);
