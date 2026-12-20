import { describe, it, expect } from 'vitest';
import { aggregateRatings } from '../../../src/domain/entities/review.js';

describe('aggregateRatings', () => {
  it('averages and counts', () => {
    const r = aggregateRatings([5, 4, 4, 3]);
    expect(r.count).toBe(4);
    expect(r.average).toBe(4);
  });
  it('builds the distribution', () => {
    const r = aggregateRatings([5, 5, 1]);
    expect(r.distribution).toEqual({ 1: 1, 2: 0, 3: 0, 4: 0, 5: 2 });
  });
  it('empty means zero, not NaN', () => {
    expect(aggregateRatings([])).toEqual({
      count: 0,
      average: 0,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });
  });
});
