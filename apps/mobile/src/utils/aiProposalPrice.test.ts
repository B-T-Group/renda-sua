import { describe, expect, it } from 'vitest';
import {
  parsePriceInput,
  priceCurrencyLabel,
  resolvePriceChoice,
} from './aiProposalPrice';

describe('aiProposalPrice', () => {
  it('parses typed prices', () => {
    expect(parsePriceInput('12 500')).toBe(12500);
    expect(parsePriceInput('12,5')).toBe(12.5);
    expect(parsePriceInput('12.50')).toBe(12.5);
    expect(parsePriceInput('')).toBeNull();
    expect(parsePriceInput('0')).toBeNull();
    expect(parsePriceInput('-3')).toBeNull();
    expect(parsePriceInput('abc')).toBeNull();
    expect(parsePriceInput('1.234')).toBeNull();
  });

  it('keeps the current price unless a different valid one is typed', () => {
    expect(resolvePriceChoice('1', 1)).toEqual({ kind: 'keep' });
    expect(resolvePriceChoice('1.00', '1')).toEqual({ kind: 'keep' });
    expect(resolvePriceChoice('15', 1)).toEqual({ kind: 'change', price: 15 });
    expect(resolvePriceChoice('', 1)).toEqual({ kind: 'invalid' });
    expect(resolvePriceChoice('x', 1)).toEqual({ kind: 'invalid' });
    expect(resolvePriceChoice('', null)).toEqual({ kind: 'keep' });
  });

  it('shows FCFA after the amount for XAF and XOF', () => {
    expect(priceCurrencyLabel('XAF')).toBe('FCFA');
    expect(priceCurrencyLabel('xof')).toBe('FCFA');
    expect(priceCurrencyLabel('CAD')).toBe('CAD');
    expect(priceCurrencyLabel(null)).toBe('FCFA');
  });
});
