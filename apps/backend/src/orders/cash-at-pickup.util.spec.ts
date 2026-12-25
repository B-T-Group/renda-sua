import {
  areCartLocationsCashAtPickupEnabled,
  buildBuyerReliabilitySummary,
  CASH_AT_PICKUP_MAX_OPEN_ORDERS,
  cashPickupLocationsFromInventory,
  checkMaxCashOrderAmount,
  DEFAULT_CASH_PICKUP_GRACE_MINUTES_FOOD,
  DEFAULT_CASH_PICKUP_GRACE_MINUTES_RETAIL,
  evaluateBuyerCashStanding,
  evaluateCashPickupNoshowClock,
  isLocationCashAtPickupEnabled,
  isOrderFoodOrRestaurantForCashGrace,
  isWithinDisputeWindow,
  penaltyForStrikeCount,
  resolveCashPickupGraceMinutes,
  strictestMaxCashOrderAmount,
} from './cash-at-pickup.util';

describe('cash-at-pickup.util', () => {
  describe('isLocationCashAtPickupEnabled', () => {
    it('is always enabled in cash-only markets even when allow_cash_at_pickup is false', () => {
      expect(
        isLocationCashAtPickupEnabled({ allow_cash_at_pickup: false }, false)
      ).toBe(true);
    });

    it('defaults to enabled in online-ready markets and respects explicit opt-out', () => {
      expect(isLocationCashAtPickupEnabled({}, true)).toBe(true);
      expect(
        isLocationCashAtPickupEnabled({ allow_cash_at_pickup: true }, true)
      ).toBe(true);
      expect(
        isLocationCashAtPickupEnabled({ allow_cash_at_pickup: false }, true)
      ).toBe(false);
    });
  });

  describe('mixed-location cart cash gates', () => {
    const shop = {
      id: 'loc-shop',
      allow_cash_at_pickup: true,
      max_cash_order_amount: null,
    };
    const restaurant = {
      id: 'loc-resto',
      allow_cash_at_pickup: false,
      max_cash_order_amount: 8000,
    };

    it('blocks cash when any cart location opted out, regardless of row order', () => {
      const locations = cashPickupLocationsFromInventory([
        { business_location: shop },
        { business_location: restaurant },
      ]);
      expect(areCartLocationsCashAtPickupEnabled(locations, true)).toBe(false);
    });

    it('uses the lowest cash cap across cart locations', () => {
      expect(strictestMaxCashOrderAmount([shop, restaurant])).toBe(8000);
      expect(
        checkMaxCashOrderAmount(8001, strictestMaxCashOrderAmount([shop, restaurant]))
      ).toEqual({ exceeded: true, maxAmount: 8000 });
    });
  });

  describe('checkMaxCashOrderAmount', () => {
    it('allows any amount when cap is null or unset', () => {
      expect(checkMaxCashOrderAmount(500000, null)).toEqual({
        exceeded: false,
        maxAmount: null,
      });
    });

    it('enforces positive cap cleanly', () => {
      expect(checkMaxCashOrderAmount(25000, 25000)).toEqual({
        exceeded: false,
        maxAmount: 25000,
      });
      expect(checkMaxCashOrderAmount(25001, 25000)).toEqual({
        exceeded: true,
        maxAmount: 25000,
      });
    });
  });

  describe('evaluateBuyerCashStanding (rolling 90-day 3-strike ladder & caps)', () => {
    const now = new Date('2026-12-24T12:00:00.000Z');

    it('blocks buyers without a verified phone number', () => {
      const res = evaluateBuyerCashStanding({
        activeStrikes90d: [],
        openCashOrdersCount: 0,
        completedCashOrdersCount: 0,
        hasVerifiedPhone: false,
        now,
      });
      expect(res.eligible).toBe(false);
      expect(res.blockerCode).toBe('CASH_PICKUP_PHONE_UNVERIFIED');
    });

    it('blocks buyers who already have 2 open Cash at Pickup orders', () => {
      const res = evaluateBuyerCashStanding({
        activeStrikes90d: [],
        openCashOrdersCount: CASH_AT_PICKUP_MAX_OPEN_ORDERS,
        completedCashOrdersCount: 4,
        hasVerifiedPhone: true,
        now,
      });
      expect(res.eligible).toBe(false);
      expect(res.blockerCode).toBe('CASH_PICKUP_MAX_OPEN_ORDERS');
    });

    it('allows buyers with 1 strike in 90 days (warning only)', () => {
      const res = evaluateBuyerCashStanding({
        activeStrikes90d: [{ created_at: '2026-12-20T12:00:00.000Z' }],
        openCashOrdersCount: 1,
        completedCashOrdersCount: 2,
        hasVerifiedPhone: true,
        now,
      });
      expect(res.eligible).toBe(true);
      expect(res.strikes90d).toBe(1);
      expect(res.cooldownUntil).toBeNull();
      expect(res.disabled).toBe(false);
    });

    it('enforces 14-day cooldown on 2nd strike within 14 days', () => {
      const res = evaluateBuyerCashStanding({
        activeStrikes90d: [
          { created_at: '2026-12-20T12:00:00.000Z' },
          { created_at: '2026-11-10T12:00:00.000Z' },
        ],
        openCashOrdersCount: 0,
        completedCashOrdersCount: 2,
        hasVerifiedPhone: true,
        now,
      });
      expect(res.eligible).toBe(false);
      expect(res.blockerCode).toBe('CASH_PICKUP_COOLDOWN');
      expect(res.strikes90d).toBe(2);
      expect(res.cooldownUntil).toBe('2027-01-03T12:00:00.000Z');
      expect(res.disabled).toBe(false);
    });

    it('lifts 14-day cooldown automatically after 14 days have passed', () => {
      const res = evaluateBuyerCashStanding({
        activeStrikes90d: [
          { created_at: '2026-12-01T12:00:00.000Z' },
          { created_at: '2026-11-01T12:00:00.000Z' },
        ],
        openCashOrdersCount: 0,
        completedCashOrdersCount: 2,
        hasVerifiedPhone: true,
        now,
      });
      expect(res.eligible).toBe(true);
      expect(res.cooldownUntil).toBeNull();
    });

    it('disables Cash at Pickup on 3 strikes within 90 days', () => {
      const res = evaluateBuyerCashStanding({
        activeStrikes90d: [
          { created_at: '2026-12-20T12:00:00.000Z' },
          { created_at: '2026-11-20T12:00:00.000Z' },
          { created_at: '2026-10-20T12:00:00.000Z' },
        ],
        openCashOrdersCount: 0,
        completedCashOrdersCount: 1,
        hasVerifiedPhone: true,
        now,
      });
      expect(res.eligible).toBe(false);
      expect(res.blockerCode).toBe('CASH_PICKUP_DISABLED');
      expect(res.disabled).toBe(true);
    });

    it('ignores strikes older than 90 days', () => {
      const res = evaluateBuyerCashStanding({
        activeStrikes90d: [
          { created_at: '2026-08-01T12:00:00.000Z' },
          { created_at: '2026-08-15T12:00:00.000Z' },
          { created_at: '2026-09-01T12:00:00.000Z' },
        ],
        openCashOrdersCount: 0,
        completedCashOrdersCount: 0,
        hasVerifiedPhone: true,
        now,
      });
      expect(res.eligible).toBe(true);
      expect(res.strikes90d).toBe(0);
    });
  });

  describe('grace windows & dispute window', () => {
    it('uses 45 min for food/restaurants and 120 min for retail', () => {
      expect(resolveCashPickupGraceMinutes(true)).toBe(
        DEFAULT_CASH_PICKUP_GRACE_MINUTES_FOOD
      );
      expect(resolveCashPickupGraceMinutes(false)).toBe(
        DEFAULT_CASH_PICKUP_GRACE_MINUTES_RETAIL
      );
      expect(
        isOrderFoodOrRestaurantForCashGrace({
          business_location: { is_restaurant: true },
        })
      ).toBe(true);
      expect(
        isOrderFoodOrRestaurantForCashGrace({
          business_location: { is_restaurant: false },
          order_items: [{ is_cooked_food: false }],
        })
      ).toBe(false);
    });

    it('opens no-show clock exactly after graceMinutes', () => {
      const readyAt = new Date('2026-12-24T12:00:00.000Z');
      expect(
        evaluateCashPickupNoshowClock(
          readyAt,
          45,
          new Date('2026-12-24T12:44:59.000Z')
        ).canCancel
      ).toBe(false);
      expect(
        evaluateCashPickupNoshowClock(
          readyAt,
          45,
          new Date('2026-12-24T12:45:00.000Z')
        ).canCancel
      ).toBe(true);
      expect(
        evaluateCashPickupNoshowClock(
          readyAt,
          120,
          new Date('2026-12-24T13:59:59.000Z')
        ).canCancel
      ).toBe(false);
      expect(
        evaluateCashPickupNoshowClock(
          readyAt,
          120,
          new Date('2026-12-24T14:00:00.000Z')
        ).canCancel
      ).toBe(true);
    });

    it('allows strike dispute within 24h and blocks after 24h', () => {
      const created = '2026-12-23T12:00:00.000Z';
      expect(
        isWithinDisputeWindow(created, new Date('2026-12-24T11:59:00.000Z'))
      ).toBe(true);
      expect(
        isWithinDisputeWindow(created, new Date('2026-12-24T12:01:00.000Z'))
      ).toBe(false);
    });

    it('maps strike count to penalty level and builds reliability summary', () => {
      expect(penaltyForStrikeCount(1)).toBe('warning');
      expect(penaltyForStrikeCount(2)).toBe('cooldown_14d');
      expect(penaltyForStrikeCount(3)).toBe('disabled');
      expect(
        buildBuyerReliabilitySummary({
          completedOrdersCount: 0,
          noshowStrikes90d: 0,
        })
      ).toEqual({
        completed_orders_count: 0,
        noshow_strikes_90d: 0,
        is_new_buyer: true,
      });
      expect(
        buildBuyerReliabilitySummary({
          completedOrdersCount: 5,
          noshowStrikes90d: 1,
        })
      ).toEqual({
        completed_orders_count: 5,
        noshow_strikes_90d: 1,
        is_new_buyer: false,
      });
    });
  });
});
