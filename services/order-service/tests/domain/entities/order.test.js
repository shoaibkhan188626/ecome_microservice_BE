import { describe, it, expect, vi, afterEach } from 'vitest';
import mongoose from 'mongoose';
import Order from '../../../src/domain/entities/order.js';

const address = {
  fullName: 'E2E Customer',
  addressLine1: '1 Test Street',
  city: 'Nanded',
  state: 'Maharashtra',
  postalCode: '431601',
  country: 'IN',
  phone: '+919999999999',
};

describe('Order entity', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates orderNumber before validation', async () => {
    vi.spyOn(Order, 'findOne').mockResolvedValue(null);

    const order = new Order({
      userId: new mongoose.Types.ObjectId(),
      items: [
        {
          productId: new mongoose.Types.ObjectId(),
          sku: 'E2E-HEADPHONES-001',
          name: 'E2E Wireless Headphones',
          price: 4999,
          quantity: 2,
        },
      ],
      subtotal: 9998,
      tax: 999.8,
      shippingCost: 5,
      total: 11002.8,
      shippingAddress: address,
      billingAddress: address,
      paymentMethod: 'UPI',
    });

    await order.validate();

    expect(order.orderNumber).toMatch(/^ORD-\d{8}-\d{5}$/);
  });
});
