import { isPromotionActiveAt } from './listing-promotion.util';

describe('isPromotionActiveAt', () => {
  const now = Date.parse('2026-12-29T12:00:00.000Z');

  it('is live when promoted with no window', () => {
    expect(isPromotionActiveAt({ promoted: true }, now)).toBe(true);
  });

  it('is live inside its window, inclusive of the end', () => {
    expect(
      isPromotionActiveAt(
        { promoted: true, start: '2026-12-01T00:00:00.000Z', end: '2026-12-31T00:00:00.000Z' },
        now
      )
    ).toBe(true);
    expect(isPromotionActiveAt({ promoted: true, end: '2026-12-29T12:00:00.000Z' }, now)).toBe(true);
  });

  it('is not live after it ends or before it starts', () => {
    expect(isPromotionActiveAt({ promoted: true, end: '2026-12-28T00:00:00.000Z' }, now)).toBe(false);
    expect(isPromotionActiveAt({ promoted: true, start: '2026-12-30T00:00:00.000Z' }, now)).toBe(false);
  });

  it('is not live when promoted is false or missing, or there is no promotion', () => {
    expect(isPromotionActiveAt({ promoted: false }, now)).toBe(false);
    expect(isPromotionActiveAt({ sponsored: true }, now)).toBe(false);
    expect(isPromotionActiveAt(null, now)).toBe(false);
    expect(isPromotionActiveAt(undefined, now)).toBe(false);
  });
});
