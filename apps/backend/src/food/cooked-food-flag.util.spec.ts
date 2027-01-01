import {
  everyLineIsCookedFood,
  anyLineIsCookedFood,
  isCookedFoodItem,
  isCookedFoodFulfillmentOrder,
  isCookedFoodPickupOrder,
  eatInRequestAllowed,
  linesAllowEatIn,
  shouldClearEatInForTakeOut,
} from './cooked-food-flag.util';

describe('cooked-food-flag.util', () => {
  it('reads the item flag', () => {
    expect(isCookedFoodItem({ is_cooked_food: true })).toBe(true);
    expect(isCookedFoodItem({ is_cooked_food: false })).toBe(false);
    expect(isCookedFoodItem({})).toBe(false);
  });

  it('detects every cooked-food line including legacy category', () => {
    expect(
      everyLineIsCookedFood([
        {
          item_sub_category: {
            item_category: { name: 'Restaurant & Cooked Food' },
          },
        },
      ])
    ).toBe(true);
    expect(
      everyLineIsCookedFood([
        { is_cooked_food: true },
        {
          item_sub_category: {
            item_category: { name: 'Restaurant & Cooked Food' },
          },
        },
      ])
    ).toBe(true);
    expect(
      everyLineIsCookedFood([
        { is_cooked_food: true },
        { is_cooked_food: false },
      ])
    ).toBe(false);
  });

  it('treats food-category lines as cooked even when is_cooked_food is false', () => {
    expect(
      everyLineIsCookedFood([
        {
          is_cooked_food: false,
          item_sub_category: {
            item_category: { name: 'Restaurant & Cooked Food' },
          },
        },
      ])
    ).toBe(true);
    expect(
      anyLineIsCookedFood([
        {
          is_cooked_food: false,
          item_sub_category: {
            item_category: { name: 'Restaurant & Cooked Food' },
          },
        },
      ])
    ).toBe(true);
  });

  it('requires every line to be cooked food', () => {
    expect(
      everyLineIsCookedFood([
        { is_cooked_food: true },
        { is_cooked_food: true },
      ])
    ).toBe(true);
    expect(
      everyLineIsCookedFood([
        { is_cooked_food: true },
        { is_cooked_food: false },
      ])
    ).toBe(false);
    expect(everyLineIsCookedFood([])).toBe(false);
  });

  it('detects any cooked-food line including legacy category', () => {
    expect(
      anyLineIsCookedFood([
        { is_cooked_food: false },
        { is_cooked_food: true },
      ])
    ).toBe(true);
    expect(
      anyLineIsCookedFood([
        {
          item_sub_category: {
            item_category: { name: 'Restaurant & Cooked Food' },
          },
        },
      ])
    ).toBe(true);
    expect(anyLineIsCookedFood([{ is_cooked_food: false }])).toBe(false);
    expect(
      anyLineIsCookedFood([
        {
          is_cooked_food: false,
          item_sub_category: {
            item_category: { name: 'Grocery' },
          },
        },
      ])
    ).toBe(false);
  });

  it('is a cooked-food pickup only for pickup carts of cooked food', () => {
    expect(
      isCookedFoodPickupOrder({
        fulfillmentMethod: 'pickup',
        itemFlags: [{ is_cooked_food: true }],
      })
    ).toBe(true);
    expect(
      isCookedFoodPickupOrder({
        fulfillmentMethod: 'delivery',
        itemFlags: [{ is_cooked_food: true }],
      })
    ).toBe(false);
  });

  it('allows eat-in only for restaurant pickup', () => {
    const cooked = [{ is_cooked_food: true, location_is_restaurant: true }];
    expect(
      eatInRequestAllowed({
        requested: true,
        fulfillmentMethod: 'pickup',
        itemFlags: cooked,
      })
    ).toBe(true);
    expect(
      eatInRequestAllowed({
        requested: true,
        fulfillmentMethod: 'delivery',
        itemFlags: cooked,
      })
    ).toBe(false);
    expect(
      eatInRequestAllowed({
        requested: true,
        fulfillmentMethod: 'pickup',
        itemFlags: [{ is_cooked_food: false }],
      })
    ).toBe(false);
    expect(
      eatInRequestAllowed({
        requested: false,
        fulfillmentMethod: 'delivery',
        itemFlags: cooked,
      })
    ).toBe(true);
  });

  describe('eat-in at restaurant locations', () => {
    const drink = { is_cooked_food: false, location_is_restaurant: true };
    const dish = { is_cooked_food: true, location_is_restaurant: true };
    const shopGood = { is_cooked_food: false, location_is_restaurant: false };
    const foodCategoryDrink = {
      is_cooked_food: false,
      item_sub_category: { item_category: { name: 'Restaurant & Cooked Food' } },
    };

    it('allows eat-in pickup for restaurant items that are not cooked food (drinks, desserts)', () => {
      expect(
        eatInRequestAllowed({ requested: true, fulfillmentMethod: 'pickup', itemFlags: [drink] })
      ).toBe(true);
      expect(
        eatInRequestAllowed({
          requested: true,
          fulfillmentMethod: 'pickup',
          itemFlags: [dish, drink],
        })
      ).toBe(true);
    });

    it('blocks cooked food from a non-restaurant location', () => {
      expect(
        eatInRequestAllowed({
          requested: true,
          fulfillmentMethod: 'pickup',
          itemFlags: [{ ...foodCategoryDrink, location_is_restaurant: false }],
        })
      ).toBe(false);
      expect(
        linesAllowEatIn([{ is_cooked_food: true, location_is_restaurant: false }])
      ).toBe(false);
      expect(
        linesAllowEatIn([dish, { is_cooked_food: true, location_is_restaurant: false }])
      ).toBe(false);
    });

    it('keeps non-restaurant stores blocked from eat-in', () => {
      expect(
        eatInRequestAllowed({ requested: true, fulfillmentMethod: 'pickup', itemFlags: [shopGood] })
      ).toBe(false);
      expect(
        eatInRequestAllowed({
          requested: true,
          fulfillmentMethod: 'pickup',
          itemFlags: [{ is_cooked_food: false }],
        })
      ).toBe(false);
    });

    it('blocks a cart mixing a restaurant line with a non-restaurant non-cooked line', () => {
      expect(
        eatInRequestAllowed({
          requested: true,
          fulfillmentMethod: 'pickup',
          itemFlags: [drink, shopGood],
        })
      ).toBe(false);
    });

    it('never allows eat-in on delivery, restaurant or not', () => {
      expect(
        eatInRequestAllowed({ requested: true, fulfillmentMethod: 'delivery', itemFlags: [drink] })
      ).toBe(false);
    });

    it('ignores the restaurant flag when eat-in was not requested', () => {
      expect(
        eatInRequestAllowed({ requested: false, fulfillmentMethod: 'delivery', itemFlags: [shopGood] })
      ).toBe(true);
      expect(linesAllowEatIn([])).toBe(false);
    });
  });

  it('clears eat-in only after the kitchen says there is no table', () => {
    expect(
      shouldClearEatInForTakeOut({ eat_in: true, eat_in_unavailable: true })
    ).toBe(true);
    expect(
      shouldClearEatInForTakeOut({ eat_in: true, eat_in_unavailable: false })
    ).toBe(false);
  });

  it('is cooked-food fulfillment for delivery or pickup carts of cooked food', () => {
    expect(
      isCookedFoodFulfillmentOrder({
        fulfillmentMethod: 'delivery',
        itemFlags: [{ is_cooked_food: true }],
      })
    ).toBe(true);
    expect(
      isCookedFoodFulfillmentOrder({
        fulfillmentMethod: 'pickup',
        itemFlags: [{ is_cooked_food: true }],
      })
    ).toBe(true);
    expect(
      isCookedFoodFulfillmentOrder({
        fulfillmentMethod: 'shipping',
        itemFlags: [{ is_cooked_food: true }],
      })
    ).toBe(false);
  });
});
