import { describe, expect, it } from 'vitest';
import {
  PRODUCT_TITLE_MAX_LENGTH,
  isProductTitleBlocked,
  productTitleState,
} from './productTitle';

describe('productTitle', () => {
  it('has the same limit as the backend', () => {
    expect(PRODUCT_TITLE_MAX_LENGTH).toBe(80);
  });

  it('stays quiet far from the limit and shows the counter near it', () => {
    expect(productTitleState('Red sneakers')).toBe('quiet');
    expect(productTitleState('a'.repeat(63))).toBe('quiet');
    expect(productTitleState('a'.repeat(64))).toBe('counter');
    expect(productTitleState('a'.repeat(80))).toBe('counter');
  });

  it('blocks a new or changed title over the limit', () => {
    expect(productTitleState('a'.repeat(81))).toBe('tooLong');
    expect(isProductTitleBlocked('a'.repeat(81))).toBe(true);
    expect(isProductTitleBlocked('b'.repeat(90), 'c'.repeat(91))).toBe(true);
  });

  it('never blocks a long title that is already saved and unchanged', () => {
    const legacy = 'L'.repeat(91);
    expect(productTitleState(legacy, legacy)).toBe('legacyLong');
    expect(productTitleState(`${legacy} `, legacy)).toBe('legacyLong');
    expect(isProductTitleBlocked(legacy, legacy)).toBe(false);
  });

  it('measures the trimmed title', () => {
    expect(isProductTitleBlocked(`  ${'a'.repeat(80)}  `)).toBe(false);
  });
});
