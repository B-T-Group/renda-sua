import { resolveProductCardHint } from './resolveProductCardHint';

describe('resolveProductCardHint', () => {
  it('prefers a closed kitchen over a deal', () => {
    expect(resolveProductCardHint({ isFood: true, foodOpen: false, hasDeal: true })).toEqual({
      id: 'food_closed',
    });
  });

  it('says how many are left when stock is 1 to 5', () => {
    expect(resolveProductCardHint({ quantity: 3 })).toEqual({ id: 'low_stock', count: 3 });
  });

  it('asks to check availability when nothing is listed', () => {
    expect(resolveProductCardHint({ quantity: 0 })).toEqual({ id: 'check_availability' });
  });

  it('falls through to the deal, then the fulfillment hint', () => {
    expect(resolveProductCardHint({ quantity: 12, hasDeal: true })).toEqual({ id: 'deal' });
    expect(resolveProductCardHint({ fulfillmentHint: 'Pickup today' })).toEqual({
      id: 'fulfillment',
      label: 'Pickup today',
    });
  });

  it('keeps an open kitchen ahead of low stock and stops the low-stock hint at 5', () => {
    expect(resolveProductCardHint({ isFood: true, foodOpen: true, quantity: 1 })).toEqual({
      id: 'food_open',
    });
    expect(resolveProductCardHint({ quantity: 5 })).toEqual({ id: 'low_stock', count: 5 });
    expect(resolveProductCardHint({ quantity: 6, hasDeal: true })).toEqual({ id: 'deal' });
    expect(resolveProductCardHint({ quantity: 0, hasDeal: true })).toEqual({
      id: 'check_availability',
    });
  });

  it('puts opening soon before low stock when food-open is suppressed', () => {
    expect(
      resolveProductCardHint({
        includeFoodOpen: false,
        openingSoon: true,
        quantity: 2,
        used: true,
        hasDeal: true,
        hasStrikethroughDeal: true,
      })
    ).toEqual({ id: 'opening_soon' });
  });

  it('skips deal when strikethrough already shows it, then can show used', () => {
    expect(
      resolveProductCardHint({
        includeFoodOpen: false,
        quantity: 12,
        hasDeal: true,
        hasStrikethroughDeal: true,
        used: true,
      })
    ).toEqual({ id: 'used' });
  });
});
