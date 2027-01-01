import {
  deliveryHasPayableMethod,
  linesEatInEligible,
  linesPickupEligible,
  storeFulfillmentSummary,
} from './fulfillment-eligibility.util';

const base = {
  rail: 'mobile_money' as const,
  momoPayNowDeliveryEnabled: false,
  locationPayAfter: false,
  hasItems: true,
  anyPayOnDeliveryItem: false,
  anyCookedFoodItem: false,
  anyPickupItem: false,
  anyCookedFoodPickupItem: false,
};

describe('fulfillment eligibility', () => {
  it('pickup needs every line to allow pay at pickup', () => {
    expect(linesPickupEligible([{ pay_at_pickup_enabled: true }])).toBe(true);
    expect(
      linesPickupEligible([{ pay_at_pickup_enabled: true }, { pay_at_pickup_enabled: false }])
    ).toBe(false);
  });

  it('does not treat a missing line or a string flag as pay at pickup', () => {
    expect(linesPickupEligible([null, { pay_at_pickup_enabled: true }])).toBe(false);
    expect(
      linesPickupEligible([{ pay_at_pickup_enabled: 'true' as unknown as boolean }])
    ).toBe(false);
  });

  it('eat in needs pickup and a restaurant location, including for cooked food', () => {
    expect(
      linesEatInEligible([
        { pay_at_pickup_enabled: true, is_cooked_food: true, location_is_restaurant: true },
      ])
    ).toBe(true);
    expect(linesEatInEligible([{ pay_at_pickup_enabled: true, is_cooked_food: true }])).toBe(false);
    expect(linesEatInEligible([{ pay_at_pickup_enabled: true, is_cooked_food: false }])).toBe(false);
    expect(linesEatInEligible([{ pay_at_pickup_enabled: false, is_cooked_food: true }])).toBe(false);
    expect(linesEatInEligible([])).toBe(false);
  });

  it('eat in also allows pickup items sold by a restaurant location', () => {
    expect(
      linesEatInEligible([
        { pay_at_pickup_enabled: true, is_cooked_food: false, location_is_restaurant: true },
      ])
    ).toBe(true);
    expect(
      linesEatInEligible([
        { pay_at_pickup_enabled: false, is_cooked_food: false, location_is_restaurant: true },
      ])
    ).toBe(false);
    expect(
      linesEatInEligible([
        { pay_at_pickup_enabled: true, is_cooked_food: false, location_is_restaurant: true },
        { pay_at_pickup_enabled: true, is_cooked_food: false, location_is_restaurant: true },
      ])
    ).toBe(true);
    expect(
      linesEatInEligible([
        { pay_at_pickup_enabled: true, is_cooked_food: false, location_is_restaurant: true },
        { pay_at_pickup_enabled: true, is_cooked_food: false, location_is_restaurant: false },
      ])
    ).toBe(false);
  });

  it('store summary offers eat-in at a restaurant with any pickup item', () => {
    expect(
      storeFulfillmentSummary({ ...base, anyPickupItem: true, locationIsRestaurant: true }).eat_in
    ).toBe(true);
    expect(
      storeFulfillmentSummary({ ...base, anyPickupItem: false, locationIsRestaurant: true }).eat_in
    ).toBe(false);
    expect(
      storeFulfillmentSummary({ ...base, anyPickupItem: true, locationIsRestaurant: false }).eat_in
    ).toBe(false);
  });

  it('delivery is payable with card, MoMo flag, pay-after location, pay on delivery or cooked food', () => {
    const none = {
      rail: 'mobile_money' as const,
      momoPayNowDeliveryEnabled: false,
      locationPayAfter: false,
      allPayOnDelivery: false,
      cookedFoodOrPayAfter: false,
    };
    expect(deliveryHasPayableMethod(none)).toBe(false);
    expect(deliveryHasPayableMethod({ ...none, rail: 'stripe' })).toBe(true);
    expect(deliveryHasPayableMethod({ ...none, momoPayNowDeliveryEnabled: true })).toBe(true);
    expect(deliveryHasPayableMethod({ ...none, locationPayAfter: true })).toBe(true);
    expect(deliveryHasPayableMethod({ ...none, allPayOnDelivery: true })).toBe(true);
    expect(deliveryHasPayableMethod({ ...none, cookedFoodOrPayAfter: true })).toBe(true);
  });

  it('store summary offers nothing without visible items', () => {
    expect(storeFulfillmentSummary({ ...base, rail: 'stripe', hasItems: false })).toEqual({
      delivery: false,
      pickup: false,
      eat_in: false,
    });
  });

  it('store summary hides delivery on MoMo when no item has a payable method', () => {
    expect(storeFulfillmentSummary({ ...base, anyPickupItem: true })).toEqual({
      delivery: false,
      pickup: true,
      eat_in: false,
    });
  });

  it('store summary does not offer eat in for cooked food at a non-restaurant', () => {
    expect(
      storeFulfillmentSummary({
        ...base,
        anyCookedFoodItem: true,
        anyPickupItem: true,
        anyCookedFoodPickupItem: true,
      })
    ).toEqual({ delivery: true, pickup: true, eat_in: false });
  });

  it('does not offer eat in when cooked food and pickup are different items', () => {
    expect(
      storeFulfillmentSummary({
        ...base,
        anyCookedFoodItem: true,
        anyPickupItem: true,
        anyCookedFoodPickupItem: false,
      })
    ).toEqual({ delivery: true, pickup: true, eat_in: false });
  });
});
