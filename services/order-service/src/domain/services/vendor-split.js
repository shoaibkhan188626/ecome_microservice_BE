/**
 * Split order items into per-vendor sub-orders (Phase 3).
 *
 * Items without a vendor belong to the platform store itself and are
 * grouped under vendorId null, so single-store orders keep working
 * exactly as before: one sub-order, vendorId null.
 */
export function splitOrderByVendor(items = []) {
  const groups = new Map();
  for (const item of items) {
    const vendorId = item.vendorId ? String(item.vendorId) : null;
    if (!groups.has(vendorId)) {
      groups.set(vendorId, { vendorId, items: [], subtotal: 0, itemCount: 0, status: 'pending' });
    }
    const group = groups.get(vendorId);
    group.items.push({
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
    });
    group.subtotal = Math.round((group.subtotal + item.price * item.quantity) * 100) / 100;
    group.itemCount += item.quantity;
  }
  return [...groups.values()];
}

export default splitOrderByVendor;
