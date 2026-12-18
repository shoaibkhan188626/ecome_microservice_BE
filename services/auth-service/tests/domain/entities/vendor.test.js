import { canTransition, Vendor } from '../../../src/domain/entities/vendor.js';

describe('vendor status machine', () => {
  it('allows the onboarding path', () => {
    expect(canTransition('pending', 'approved')).toBe(true);
    expect(canTransition('pending', 'rejected')).toBe(true);
    expect(canTransition('rejected', 'pending')).toBe(true);
  });

  it('allows suspend and reinstate', () => {
    expect(canTransition('approved', 'suspended')).toBe(true);
    expect(canTransition('suspended', 'approved')).toBe(true);
  });

  it('rejects skipping approval', () => {
    expect(canTransition('pending', 'suspended')).toBe(false);
    expect(canTransition('rejected', 'approved')).toBe(false);
    expect(canTransition('approved', 'pending')).toBe(false);
  });

  it('slugifies store names', () => {
    expect(Vendor.slugify('Marc & Co. Electronics!')).toBe('marc-co-electronics');
    expect(Vendor.slugify('  Fresh   Mart  ')).toBe('fresh-mart');
  });
});
