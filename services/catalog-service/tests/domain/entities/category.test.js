import { describe, it, expect, vi, afterEach } from 'vitest';
import Category from '../../../src/domain/entities/category.js';

describe('Category entity', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates slug and path before validation', async () => {
    vi.spyOn(Category, 'findOne').mockResolvedValue(null);

    const category = new Category({ name: 'E2E Electronics' });
    await category.validate();

    expect(category.slug).toBe('e2e-electronics');
    expect(category.path).toBe('e2e-electronics');
    expect(category.level).toBe(0);
  });
});
