import { describe, it, expect } from 'vitest';
import { calculateShipping } from '../../../src/domain/services/shipping.js';

describe('calculateShipping', () => {
  it('uses default rates', () => {
    expect(calculateShipping('standard', 100)).toBe(49);
    expect(calculateShipping('express', 100)).toBe(149);
    expect(calculateShipping('overnight', 100)).toBe(299);
  });
  it('standard is free above threshold', () => {
    expect(calculateShipping('standard', 999)).toBe(0);
    expect(calculateShipping('standard', 1500)).toBe(0);
  });
  it('express is never free', () => {
    expect(calculateShipping('express', 5000)).toBe(149);
  });
  it('tenant settings override rates and threshold', () => {
    const settings = { rates: { standard: 79 }, freeAbove: 499 };
    expect(calculateShipping('standard', 100, settings)).toBe(79);
    expect(calculateShipping('standard', 500, settings)).toBe(0);
    expect(calculateShipping('express', 100, settings)).toBe(149);
  });
  it('unknown method falls back to standard', () => {
    expect(calculateShipping('carrier-pigeon', 100)).toBe(49);
  });
});
