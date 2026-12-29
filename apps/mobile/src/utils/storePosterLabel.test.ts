import { describe, expect, it } from 'vitest';
import { limitStorePosterLabel, normalizeStorePosterLabel, storePosterUrlWithLabel } from './storeWebUrl';

const url = 'https://rendasua.com/store-poster/loc-1';

describe('store poster custom label', () => {
  it('omits an empty or whitespace-only label', () => {
    expect(normalizeStorePosterLabel(undefined)).toBe('');
    expect(storePosterUrlWithLabel(url)).toBe(url);
    expect(storePosterUrlWithLabel(url, '   ')).toBe(url);
  });

  it('trims and encodes the label for the printable poster', () => {
    expect(storePosterUrlWithLabel(url, '  Comptoir #2  ')).toBe(url + '?label=Comptoir%20%232');
  });

  it('limits the label to 15 characters without splitting emoji', () => {
    expect(normalizeStorePosterLabel('  1234567890123456789 ')).toBe('123456789012345');
    expect(limitStorePosterLabel('12345678901234😀')).toBe('12345678901234');
    expect(normalizeStorePosterLabel('Table\n4')).toBe('Table 4');
  });
});
