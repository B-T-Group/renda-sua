import {
  checkoutLocationIds,
  inventoryRowsPauseBlocks,
  pauseSwitchBlocks,
} from './location-pause.util';

describe('pauseSwitchBlocks', () => {
  const now = Date.parse('2026-12-22T12:00:00.000Z');

  it('does not block when the switch is on', () => {
    expect(pauseSwitchBlocks(true, null, now)).toBe(false);
    expect(pauseSwitchBlocks(undefined, null, now)).toBe(false);
  });

  it('blocks an indefinite pause', () => {
    expect(pauseSwitchBlocks(false, null, now)).toBe(true);
  });

  it('blocks until the expiry and then stops', () => {
    expect(pauseSwitchBlocks(false, '2026-12-22T13:00:00.000Z', now)).toBe(true);
    expect(pauseSwitchBlocks(false, '2026-12-22T11:00:00.000Z', now)).toBe(false);
  });
});

describe('inventoryRowsPauseBlocks', () => {
  const now = Date.parse('2026-12-22T12:00:00.000Z');

  it('blocks a mixed cart when a later line is from a paused store', () => {
    expect(
      inventoryRowsPauseBlocks(
        [
          {
            business_location: {
              accepting_orders: true,
              paused_until: null,
              business: { accepting_orders: true, paused_until: null },
            },
          },
          {
            business_location: {
              accepting_orders: false,
              paused_until: null,
              business: { accepting_orders: true, paused_until: null },
            },
          },
        ],
        now
      )
    ).toBe(true);
  });

  it('allows a mixed cart when every store is open', () => {
    expect(
      inventoryRowsPauseBlocks(
        [
          {
            business_location: {
              accepting_orders: true,
              business: { accepting_orders: true },
            },
          },
          {
            business_location: {
              accepting_orders: true,
              business: { accepting_orders: true },
            },
          },
        ],
        now
      )
    ).toBe(false);
  });
});

describe('checkoutLocationIds', () => {
  it('returns every distinct location on the cart', () => {
    expect(
      checkoutLocationIds([
        { business_location_id: 'loc-open', business_location: { id: 'loc-open' } },
        { business_location_id: 'loc-paused' },
        { business_location: { id: 'loc-open' } },
      ])
    ).toEqual(['loc-open', 'loc-paused']);
  });
});
