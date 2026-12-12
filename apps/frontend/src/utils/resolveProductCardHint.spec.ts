import { resolveProductCardHint, shouldShowLowStock } from './resolveProductCardHint';

describe('resolveProductCardHint', () => {
  it('keeps a closed or open kitchen ahead of stock and deals', () => {
    expect(
      resolveProductCardHint({ isFood: true, foodOpen: false, quantity: 1, hasDeal: true })
    ).toEqual({ id: 'food_closed' });
    expect(
      resolveProductCardHint({ isFood: true, foodOpen: true, quantity: 2, hasDeal: true })
    ).toEqual({ id: 'food_open' });
  });

  it('asks the shopper to check availability at zero, including when a deal is on', () => {
    expect(resolveProductCardHint({ quantity: 0, hasDeal: true })).toEqual({
      id: 'check_availability',
    });
  });

  it('counts 1 to 5 as low stock and lets a deal show from 6', () => {
    expect(resolveProductCardHint({ quantity: 5 })).toEqual({ id: 'low_stock', count: 5 });
    expect(resolveProductCardHint({ quantity: 6, hasDeal: true })).toEqual({ id: 'deal' });
    expect(resolveProductCardHint({ quantity: null, fulfillmentHint: '' })).toBeNull();
  });

  it('puts opening soon before used when food-open is suppressed', () => {
    expect(
      resolveProductCardHint({
        includeFoodOpen: false,
        openingSoon: true,
        used: true,
        quantity: 8,
      })
    ).toEqual({ id: 'opening_soon' });
  });

  it('skips deal when strikethrough already shows it', () => {
    expect(
      resolveProductCardHint({
        includeFoodOpen: false,
        hasDeal: true,
        hasStrikethroughDeal: true,
        quantity: 10,
      })
    ).toBeNull();
  });
  it('never shows low stock for food, even when the kitchen state is unknown', () => {
    expect(resolveProductCardHint({ isFood: true, quantity: 1 })).toBeNull();
    expect(
      resolveProductCardHint({ isFood: true, foodOpen: null, quantity: 1, includeFoodOpen: false })
    ).toBeNull();
    expect(resolveProductCardHint({ isFood: true, quantity: 1, hasDeal: true })).toEqual({
      id: 'deal',
    });
  });

  it('keeps the zero-quantity availability hint for food as before', () => {
    expect(resolveProductCardHint({ isFood: true, quantity: 0 })).toEqual({
      id: 'check_availability',
    });
  });
});

describe('shouldShowLowStock', () => {
  it('shows for non-food with 1 to 5 left', () => {
    expect(shouldShowLowStock({ quantity: 1 })).toBe(true);
    expect(shouldShowLowStock({ quantity: 5, isFood: false })).toBe(true);
  });

  it('hides for food at any low quantity', () => {
    expect(shouldShowLowStock({ quantity: 1, isFood: true })).toBe(false);
    expect(shouldShowLowStock({ quantity: 5, isFood: true })).toBe(false);
  });

  it('hides outside 1 to 5', () => {
    expect(shouldShowLowStock({ quantity: 0 })).toBe(false);
    expect(shouldShowLowStock({ quantity: 6 })).toBe(false);
    expect(shouldShowLowStock({ quantity: null })).toBe(false);
  });

});
