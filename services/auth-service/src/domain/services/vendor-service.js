import Vendor, { canTransition } from '../entities/vendor.js';
import User from '../entities/user.js';

class VendorError extends Error {
  constructor(message, statusCode = 400, code = 'VENDOR_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function apply(userId, { storeName, description, payout } = {}) {
  if (!storeName?.trim()) throw new VendorError('storeName is required', 400, 'VALIDATION_ERROR');
  const slug = Vendor.slugify(storeName);
  if (!slug)
    throw new VendorError('storeName must contain letters or numbers', 400, 'VALIDATION_ERROR');

  const existing = await Vendor.findOne({ userId });
  if (existing) {
    if (existing.status === 'rejected') {
      existing.storeName = storeName.trim();
      existing.slug = slug;
      existing.description = description || '';
      existing.status = 'pending';
      existing.rejectionReason = '';
      if (payout) existing.payout = { ...existing.payout?.toObject?.(), ...payout };
      await existing.save();
      return existing;
    }
    throw new VendorError('Vendor profile already exists', 409, 'VENDOR_EXISTS');
  }

  const slugTaken = await Vendor.findOne({ slug });
  if (slugTaken) throw new VendorError('Store name is already taken', 409, 'SLUG_TAKEN');

  return Vendor.create({
    userId,
    storeName: storeName.trim(),
    slug,
    description: description || '',
    payout: payout || undefined,
  });
}

async function getMine(userId) {
  const vendor = await Vendor.findOne({ userId });
  if (!vendor) throw new VendorError('No vendor profile for this user', 404, 'VENDOR_NOT_FOUND');
  return vendor;
}

async function list({ status } = {}) {
  const filter = status ? { status } : {};
  return Vendor.find(filter).sort({ createdAt: -1 }).limit(100);
}

async function transition(vendorId, to, { adminId, reason } = {}) {
  const vendor = await Vendor.findById(vendorId);
  if (!vendor) throw new VendorError('Vendor not found', 404, 'VENDOR_NOT_FOUND');
  if (!canTransition(vendor.status, to)) {
    throw new VendorError(
      `Cannot move vendor from ${vendor.status} to ${to}`,
      409,
      'INVALID_TRANSITION',
    );
  }
  vendor.status = to;
  if (to === 'approved') {
    vendor.approvedAt = new Date();
    vendor.approvedBy = adminId;
    vendor.rejectionReason = '';
    await User.findByIdAndUpdate(vendor.userId, { role: 'vendor' });
  }
  if (to === 'rejected') vendor.rejectionReason = reason || '';
  await vendor.save();
  return vendor;
}

export default { apply, getMine, list, transition, VendorError };
