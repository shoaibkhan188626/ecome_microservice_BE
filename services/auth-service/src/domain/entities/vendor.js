import mongoose from 'mongoose';

/**
 * Vendor profile for multi-vendor onboarding (Phase 3).
 *
 * One vendor profile per user. Status machine:
 *   pending -> approved -> suspended -> approved
 *   pending -> rejected -> pending (re-apply)
 * Approval promotes the owning user to the `vendor` role (done in the
 * vendor service, not here). Payout details are stored for the payout
 * ledger; no money moves through this entity.
 */
export const VENDOR_STATUSES = ['pending', 'approved', 'rejected', 'suspended'];

export const VENDOR_TRANSITIONS = {
  pending: ['approved', 'rejected'],
  approved: ['suspended'],
  suspended: ['approved'],
  rejected: ['pending'],
};

export function canTransition(from, to) {
  return (VENDOR_TRANSITIONS[from] || []).includes(to);
}

const vendorSchema = new mongoose.Schema(
  {
    // Multi-tenancy (ADR 0002): owning tenant; null = platform/default tenant during rollout.
    tenantId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    storeName: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    status: { type: String, enum: VENDOR_STATUSES, default: 'pending', index: true },
    commissionRate: { type: Number, min: 0, max: 100, default: 10 },
    rejectionReason: { type: String, trim: true, default: '' },
    approvedAt: { type: Date },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    payout: {
      method: { type: String, enum: ['bank_transfer', 'upi'], default: 'bank_transfer' },
      accountName: { type: String, trim: true, default: '' },
      accountNumberLast4: { type: String, trim: true, maxlength: 4, default: '' },
      ifsc: { type: String, trim: true, uppercase: true, default: '' },
      upiId: { type: String, trim: true, default: '' },
    },
  },
  { timestamps: true },
);

vendorSchema.statics.slugify = function slugify(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

export const Vendor = mongoose.models.Vendor || mongoose.model('Vendor', vendorSchema);
export default Vendor;
