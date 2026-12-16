import { floorToMinor, percentOfMinor, roundToMinor, toMinor } from './money-rounding';

describe('money rounding', () => {
  it('rounds 2-decimal currencies half-up to cents', () => {
    expect(roundToMinor(5.9136, 'CAD')).toBe(5.91);
    expect(roundToMinor(7.876, 'CAD')).toBe(7.88);
    expect(roundToMinor(1.005, 'CAD')).toBe(1.01);
    expect(roundToMinor(0.004, 'USD')).toBe(0);
  });

  it('keeps XAF / XOF whole', () => {
    expect(roundToMinor(987.2, 'XAF')).toBe(987);
    expect(roundToMinor(987.5, 'XAF')).toBe(988);
    expect(roundToMinor(42.6, 'xof')).toBe(43);
    expect(toMinor(1500, 'XAF')).toBe(1500);
  });

  it('floors a wallet balance to minor units and never goes above it', () => {
    expect(floorToMinor(5.91, 'CAD')).toBe(5.91);
    expect(floorToMinor(5.919, 'CAD')).toBe(5.91);
    expect(floorToMinor(5.909999999, 'CAD')).toBe(5.91);
    expect(floorToMinor(987.9, 'XAF')).toBe(987);
    expect(floorToMinor(-3, 'CAD')).toBe(0);
    expect(floorToMinor(Number.NaN, 'CAD')).toBe(0);
  });

  it('takes a half-up percent of minor units without float noise', () => {
    expect(percentOfMinor(672, 88)).toBe(591);
    expect(percentOfMinor(300, 2.5)).toBe(8);
    expect(percentOfMinor(0, 50)).toBe(0);
  });
});
