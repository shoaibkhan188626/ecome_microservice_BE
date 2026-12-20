import { describe, it, expect } from 'vitest';
import { validateCoupon } from '../../../src/domain/entities/coupon.js';

const base = {
  isActive: true,
  type: 'percent',
  value: 10,
  minSubtotal: 0,
  maxDiscount: 0,
  usageLimit: 0,
  usedCount: 0,
  startsAt: null,
  expiresAt: null,
};

describe('validateCoupon', () => {
  it('takes percent off', () => {
    expect(validateCoupon(base, 1000)).toEqual({ valid: true, discount: 100, reason: null });
  });
  it('caps percent discount', () => {
    expect(validateCoupon({ ...base, maxDiscount: 50 }, 1000).discount).toBe(50);
  });
  it('flat discount never exceeds subtotal', () => {
    expect(validateCoupon({ ...base, type: 'flat', value: 500 }, 300).discount).toBe(300);
  });
  it('rejects below minimum subtotal', () => {
    expect(validateCoupon({ ...base, minSubtotal: 999 }, 500).valid).toBe(false);
  });
  it('rejects expired and exhausted coupons', () => {
    expect(validateCoupon({ ...base, expiresAt: new Date('2020-01-01') }, 1000).valid).toBe(false);
    expect(validateCoupon({ ...base, usageLimit: 5, usedCount: 5 }, 1000).valid).toBe(false);
  });
});
