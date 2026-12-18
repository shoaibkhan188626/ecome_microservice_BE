import { calculatePayout } from '../../../src/domain/entities/payout.js';

describe('calculatePayout', () => {
  it('splits gross into commission and net', () => {
    expect(calculatePayout(1000, 10)).toEqual({
      grossAmount: 1000,
      commissionRate: 10,
      commissionAmount: 100,
      netAmount: 900,
    });
  });

  it('rounds to paise', () => {
    const result = calculatePayout(499.99, 12.5);
    expect(result.commissionAmount).toBe(62.5);
    expect(result.netAmount).toBe(437.49);
  });

  it('rejects invalid input', () => {
    expect(() => calculatePayout(0, 10)).toThrow();
    expect(() => calculatePayout(100, 101)).toThrow();
    expect(() => calculatePayout('abc', 10)).toThrow();
  });
});
