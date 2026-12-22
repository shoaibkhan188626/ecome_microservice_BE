import { describe, it, expect } from 'vitest';
import { toggleWishlistItem } from '../../../src/domain/entities/wishlist.js';

describe('toggleWishlistItem', () => {
  it('adds when absent', () => {
    expect(toggleWishlistItem(['a'], 'b')).toEqual({ items: ['a', 'b'], added: true });
  });
  it('removes when present', () => {
    expect(toggleWishlistItem(['a', 'b'], 'a')).toEqual({ items: ['b'], added: false });
  });
  it('toggling twice returns to the start', () => {
    const once = toggleWishlistItem([], 'x');
    const twice = toggleWishlistItem(once.items, 'x');
    expect(twice).toEqual({ items: [], added: false });
  });
});
