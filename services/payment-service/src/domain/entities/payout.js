import mongoose from 'mongoose';

/**
 * Vendor payout ledger (Phase 3 multi-vendor foundation).
 *
 * One row per vendor per order: gross amount, platform commission and
 * net payable. This is a ledger, not money movement — marking a row
 * paid records that the platform settled it outside this system until
 * a payout provider is integrated. Rows are relational-shaped on
 * purpose (Phase 4 moves payment to PostgreSQL).
 */
export function calculatePayout(grossAmount, commissionRate) {
  const gross = Math.round(Number(grossAmount) * 100) / 100;
  const rate = Number(commissionRate);
  if (!Number.isFinite(gross) || gross <= 0) throw new Error('grossAmount must be positive');
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw new Error('commissionRate must be between 0 and 100');
  }
  const commission = Math.round(gross * rate) / 100;
  const net = Math.round((gross - commission) * 100) / 100;
  return { grossAmount: gross, commissionRate: rate, commissionAmount: commission, netAmount: net };
}

const payoutSchema = new mongoose.Schema(
  {
    // Multi-tenancy (ADR 0002): owning tenant; null = platform/default tenant during rollout.
    tenantId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    paymentId: { type: String, trim: true, default: '' },
    currency: { type: String, uppercase: true, default: 'INR' },
    grossAmount: { type: Number, required: true, min: 0 },
    commissionRate: { type: Number, required: true, min: 0, max: 100 },
    commissionAmount: { type: Number, required: true, min: 0 },
    netAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['pending', 'paid', 'cancelled'],
      default: 'pending',
      index: true,
    },
    paidAt: { type: Date },
    reference: { type: String, trim: true, default: '' },
  },
  { timestamps: true },
);

payoutSchema.index({ vendorId: 1, orderId: 1 }, { unique: true });

export const Payout = mongoose.models.Payout || mongoose.model('Payout', payoutSchema);
export default Payout;
