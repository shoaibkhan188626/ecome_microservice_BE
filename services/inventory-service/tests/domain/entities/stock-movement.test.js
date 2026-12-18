import { describe, it, expect, vi, afterEach } from 'vitest';
import mongoose from 'mongoose';
import StockMovement from '../../../src/domain/entities/stock-movement.js';

describe('StockMovement entity', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes its static helpers on the model', () => {
    expect(typeof StockMovement.recordMovement).toBe('function');
    expect(typeof StockMovement.findByInventory).toBe('function');
    expect(typeof StockMovement.findByProduct).toBe('function');
    expect(typeof StockMovement.getSummary).toBe('function');
  });

  it('recordMovement saves a movement document', async () => {
    const save = vi.spyOn(StockMovement.prototype, 'save').mockImplementation(async function () {
      return this;
    });

    const movement = await StockMovement.recordMovement({
      inventoryId: new mongoose.Types.ObjectId(),
      productId: new mongoose.Types.ObjectId(),
      sku: 'E2E-TEST-001',
      type: 'adjustment',
      quantityChange: 25,
      quantityBefore: 0,
      quantityAfter: 25,
    });

    expect(save).toHaveBeenCalledOnce();
    expect(movement.sku).toBe('E2E-TEST-001');
    expect(movement.quantityAfter).toBe(25);
  });
});
