import mongoose from 'mongoose';

/**
 * Discount coupon, scoped to a tenant. Validation of a coupon against
 * a cart subtotal is a pure function (validateCoupon) so it can be
 * unit-tested without a database and reused at order creation.
 */
const couponSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    type: { type: String, enum: ['percent', 'flat'], required: true },
    // percent: 1-100. flat: rupees off.
    value: { type: Number, required: true, min: 0 },
    minSubtotal: { type: Number, default: 0, min: 0 },
    // Cap for percent coupons, e.g. 10% off up to Rs 500. 0 = no cap.
    maxDiscount: { type: Number, default: 0, min: 0 },
    usageLimit: { type: Number, default: 0, min: 0 }, // 0 = unlimited
    usedCount: { type: Number, default: 0, min: 0 },
    startsAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

couponSchema.index({ tenantId: 1, code: 1 }, { unique: true });

const roundPaise = (n) => Math.round(n * 100) / 100;

/**
 * Pure check: can this coupon apply to this subtotal right now,
 * and how much does it take off? Returns { valid, discount, reason }.
 */
export function validateCoupon(coupon, subtotal, now = new Date()) {
  if (!coupon || !coupon.isActive)
    return { valid: false, discount: 0, reason: 'Coupon is not active' };
  if (coupon.startsAt && now < coupon.startsAt)
    return { valid: false, discount: 0, reason: 'Coupon is not live yet' };
  if (coupon.expiresAt && now > coupon.expiresAt)
    return { valid: false, discount: 0, reason: 'Coupon has expired' };
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit)
    return { valid: false, discount: 0, reason: 'Coupon usage limit reached' };
  if (subtotal < coupon.minSubtotal)
    return {
      valid: false,
      discount: 0,
      reason: `Minimum order of Rs ${coupon.minSubtotal} required`,
    };

  let discount = coupon.type === 'percent' ? (subtotal * coupon.value) / 100 : coupon.value;
  if (coupon.maxDiscount > 0) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.min(roundPaise(discount), subtotal);
  return { valid: true, discount, reason: null };
}

export default mongoose.models.Coupon || mongoose.model('Coupon', couponSchema);
