import mongoose from 'mongoose';

/**
 * Tenant = one store brand on the platform (ADR 0002, multi-tenancy).
 * Platform super_admin manages tenants; every tenant-owned record in
 * every service carries tenantId and queries are tenant-scoped.
 */
export const TENANT_STATUSES = ['active', 'suspended'];

const tenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    status: { type: String, enum: TENANT_STATUSES, default: 'active', index: true },
    currency: { type: String, uppercase: true, default: 'INR' },
    settings: {
      commissionRate: { type: Number, min: 0, max: 100, default: 10 },
      allowVendorRegistration: { type: Boolean, default: true },
    },
  },
  { timestamps: true },
);

tenantSchema.statics.slugify = function slugify(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

export const Tenant = mongoose.models.Tenant || mongoose.model('Tenant', tenantSchema);
export default Tenant;
