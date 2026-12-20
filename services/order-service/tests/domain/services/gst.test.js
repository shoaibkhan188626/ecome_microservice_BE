import { describe, it, expect } from 'vitest';
import { extractGst, isValidSlab } from '../../../src/domain/services/gst.js';

describe('extractGst (inclusive prices)', () => {
  it('extracts 18% from an inclusive price, split CGST/SGST', () => {
    const r = extractGst(1180, 18);
    expect(r.taxableValue).toBe(1000);
    expect(r.taxAmount).toBe(180);
    expect(r.cgst).toBe(90);
    expect(r.sgst).toBe(90);
    expect(r.igst).toBe(0);
  });
  it('inter-state is full IGST', () => {
    const r = extractGst(1180, 18, { interState: true });
    expect(r.igst).toBe(180);
    expect(r.cgst).toBe(0);
    expect(r.sgst).toBe(0);
  });
  it('taxable + tax always equals the inclusive amount', () => {
    const r = extractGst(4999, 18);
    expect(r.taxableValue + r.taxAmount).toBeCloseTo(4999, 2);
    expect(r.cgst + r.sgst).toBeCloseTo(r.taxAmount, 2);
  });
  it('zero slab means no tax', () => {
    const r = extractGst(500, 0);
    expect(r.taxableValue).toBe(500);
    expect(r.taxAmount).toBe(0);
  });
  it('only real slabs are valid', () => {
    expect(isValidSlab(18)).toBe(true);
    expect(isValidSlab(10)).toBe(false);
  });
});
