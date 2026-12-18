import { splitOrderByVendor } from '../../../src/domain/services/vendor-split.js';

describe('splitOrderByVendor', () => {
  it('groups items by vendor with per-vendor subtotals', () => {
    const result = splitOrderByVendor([
      { productId: 'p1', sku: 'A', name: 'A', price: 100, quantity: 2, vendorId: 'v1' },
      { productId: 'p2', sku: 'B', name: 'B', price: 50, quantity: 1, vendorId: 'v2' },
      { productId: 'p3', sku: 'C', name: 'C', price: 25, quantity: 4, vendorId: 'v1' },
    ]);
    expect(result).toHaveLength(2);
    const v1 = result.find((g) => g.vendorId === 'v1');
    expect(v1.subtotal).toBe(300);
    expect(v1.itemCount).toBe(6);
    expect(v1.items).toHaveLength(2);
  });

  it('keeps single-store orders as one platform sub-order', () => {
    const result = splitOrderByVendor([
      { productId: 'p1', sku: 'A', name: 'A', price: 4999, quantity: 2 },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].vendorId).toBeNull();
    expect(result[0].subtotal).toBe(9998);
  });

  it('handles empty items', () => {
    expect(splitOrderByVendor([])).toEqual([]);
    expect(splitOrderByVendor()).toEqual([]);
  });
});
