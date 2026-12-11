import { readFileSync } from 'fs';
import { join } from 'path';
import {
  PRODUCT_TITLE_MAX_LENGTH,
  assertProductTitleLength,
  isProductTitleTooLong,
  shortenProductTitle,
} from './product-title';

describe('product title limit', () => {
  it('is 80 characters', () => {
    expect(PRODUCT_TITLE_MAX_LENGTH).toBe(80);
  });

  it('accepts a title of exactly the limit and rejects one more', () => {
    const exact = 'a'.repeat(PRODUCT_TITLE_MAX_LENGTH);
    expect(isProductTitleTooLong(exact)).toBe(false);
    expect(isProductTitleTooLong(`${exact}b`)).toBe(true);
    expect(() => assertProductTitleLength(exact)).not.toThrow();
  });

  it('ignores surrounding spaces and non-strings', () => {
    expect(isProductTitleTooLong(`  ${'a'.repeat(80)}  `)).toBe(false);
    expect(isProductTitleTooLong(undefined)).toBe(false);
    expect(isProductTitleTooLong(null)).toBe(false);
  });

  it('raises a 400 with a stable code and the limit', () => {
    try {
      assertProductTitleLength('x'.repeat(95));
      throw new Error('expected to throw');
    } catch (e: any) {
      expect(e.getStatus()).toBe(400);
      expect(e.getResponse()).toMatchObject({
        success: false,
        error: 'ITEM_TITLE_TOO_LONG',
        max_length: 80,
        length: 95,
      });
      expect(e.message).toContain('95');
      expect(e.message).toContain('80');
    }
  });
});

describe('shortenProductTitle', () => {
  it('leaves short titles untouched (only trimmed)', () => {
    expect(shortenProductTitle('  Samsung Galaxy A15  ')).toBe(
      'Samsung Galaxy A15'
    );
  });

  it('cuts at a word boundary within the limit', () => {
    const out = shortenProductTitle(
      "Tridem Demolition Trailer - 39' End-Dump Semi-Trailer for Demolition Debris and Heavy Loads"
    );
    expect(out.length).toBeLessThanOrEqual(80);
    expect(out).toBe(
      "Tridem Demolition Trailer - 39' End-Dump Semi-Trailer for Demolition Debris and"
    );
  });

  it('keeps every word when the cut lands exactly before a space', () => {
    const title = `${'a'.repeat(79)} next`;
    expect(shortenProductTitle(title)).toBe('a'.repeat(79));
    const exact = `${'word '.repeat(15)}${'b'.repeat(4)} tail`;
    expect(shortenProductTitle(exact, 79)).toBe(exact.slice(0, 79));
  });

  it('drops an unclosed bracket and dangling separators', () => {
    const out = shortenProductTitle(
      'Heavy-duty NFPA foot, angle or clevis-mount hydraulic cylinder (MS1, MS2, MS7, MP1)'
    );
    expect(out).toBe('Heavy-duty NFPA foot, angle or clevis-mount hydraulic cylinder');
  });

  it('hard-cuts a single huge token', () => {
    expect(shortenProductTitle('x'.repeat(200))).toHaveLength(80);
  });

  it('respects a custom limit and never exceeds it', () => {
    const out = shortenProductTitle('Cordless electric drill with two batteries', 20);
    expect(out).toBe('Cordless electric');
    expect(out.length).toBeLessThanOrEqual(20);
  });

  it('collapses inner whitespace before measuring', () => {
    expect(shortenProductTitle('a   b\n c')).toBe('a b c');
  });
});

describe('items.name database trigger', () => {
  it('uses the same limit as PRODUCT_TITLE_MAX_LENGTH', () => {
    const sql = readFileSync(
      join(
        __dirname,
        '../../../hasura/migrations/Rendasua/20261211161500_items_name_length_trigger/up.sql'
      ),
      'utf8'
    );
    expect(sql).toContain(`> ${PRODUCT_TITLE_MAX_LENGTH} THEN`);
    expect(sql).toContain(`(maximum ${PRODUCT_TITLE_MAX_LENGTH})`);
    // Never a CHECK constraint: it would block unrelated updates of legacy long titles.
    expect(sql).not.toMatch(/ADD CONSTRAINT/i);
    expect(sql).toMatch(/BEFORE UPDATE OF name/);
  });
});
