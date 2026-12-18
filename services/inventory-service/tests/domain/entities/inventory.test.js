import mongoose from 'mongoose';
import Inventory from '../../../src/domain/entities/inventory.js';

describe('Inventory entity', () => {
  const makeInventory = (overrides = {}) =>
    new Inventory({
      productId: new mongoose.Types.ObjectId(),
      sku: 'E2E-TEST-001',
      quantity: 10,
      reserved: 3,
      ...overrides,
    });

  it('computes available as quantity minus reserved', () => {
    expect(makeInventory().available).toBe(7);
  });

  it('never reports negative availability', () => {
    expect(makeInventory({ quantity: 2, reserved: 5 }).available).toBe(0);
  });

  it('reports canFulfill with the available count', () => {
    const inventory = makeInventory();
    expect(inventory.canFulfill(7)).toEqual({ canFulfill: true, available: 7 });
    expect(inventory.canFulfill(8)).toEqual({ canFulfill: false, available: 7 });
  });
});
