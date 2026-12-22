import { describe, it, expect } from 'vitest';
import { buildInvoice } from '../../../src/domain/services/invoice.js';

const order = {
  orderNumber: 'ORD-TEST-1',
  currency: 'INR',
  total: 1180,
  discount: 0,
  shippingCost: 0,
  shippingAddress: { state: 'Maharashtra' },
  items: [{ sku: 'SKU-1', name: 'Headphones', price: 1180, quantity: 1 }],
};

describe('buildInvoice', () => {
  it('intra-state splits CGST/SGST', () => {
    const inv = buildInvoice(order, { sellerState: 'Maharashtra' });
    expect(inv.invoiceNumber).toBe('INV-ORD-TEST-1');
    expect(inv.interState).toBe(false);
    expect(inv.taxableValue).toBe(1000);
    expect(inv.cgst).toBe(90);
    expect(inv.sgst).toBe(90);
    expect(inv.igst).toBe(0);
    expect(inv.grandTotal).toBe(1180);
  });
  it('inter-state charges IGST', () => {
    const inv = buildInvoice(order, { sellerState: 'Karnataka' });
    expect(inv.interState).toBe(true);
    expect(inv.igst).toBe(180);
    expect(inv.cgst).toBe(0);
  });
  it('line taxable values sum to invoice taxable value', () => {
    const multi = {
      ...order,
      total: 2360,
      items: [
        { sku: 'A', name: 'A', price: 1180, quantity: 1 },
        { sku: 'B', name: 'B', price: 590, quantity: 2 },
      ],
    };
    const inv = buildInvoice(multi, { sellerState: 'Maharashtra' });
    expect(inv.taxableValue).toBe(2000);
    expect(inv.cgst + inv.sgst).toBe(360);
  });
});
