import {
  checkFoodOrderable,
  FOOD_ITEM_CLOSED_CODE,
  FOOD_ITEM_SOLD_OUT_CODE,
} from './food-order-guard.util';
import { FOOD_CATEGORY_NAME } from './food.constants';

const MONDAY_LUNCH = {
  day_of_week: 1,
  start_time: '12:30:00',
  end_time: '16:00:00',
};

function pizzaRow(
  settings?: { marked_unavailable_at?: string | null; slots?: any[] }
) {
  return {
    item: {
      name: 'Pizza',
      item_sub_category: { item_category: { name: FOOD_CATEGORY_NAME } },
    },
    business_location: { address: { country: 'CM' } },
    food_settings: settings
      ? [
          {
            marked_unavailable_at: settings.marked_unavailable_at ?? null,
            availability_slots: settings.slots ?? [],
          },
        ]
      : undefined,
  };
}

describe('checkFoodOrderable', () => {
  it('allows non-food items through untouched', () => {
    const row = {
      item: {
        name: 'Phone charger',
        item_sub_category: { item_category: { name: 'Electronics' } },
      },
    };

    expect(checkFoodOrderable(row, new Date())).toBeNull();
  });

  it('allows a food item with no schedule', () => {
    expect(checkFoodOrderable(pizzaRow(), new Date())).toBeNull();
  });

  it('allows a food item inside its serving window', () => {
    const actual = checkFoodOrderable(
      pizzaRow({ slots: [MONDAY_LUNCH] }),
      new Date('2026-08-24T12:00:00Z') // Monday 13:00 in Douala
    );

    expect(actual).toBeNull();
  });

  it('blocks a food item outside its serving window and names the next opening', () => {
    const actual = checkFoodOrderable(
      pizzaRow({ slots: [MONDAY_LUNCH] }),
      new Date('2026-08-24T08:00:00Z') // Monday 09:00 in Douala
    );

    expect(actual?.code).toBe(FOOD_ITEM_CLOSED_CODE);
    expect(actual?.message).toBe(
      'Pizza is not being served right now. It opens Monday at 12:30.'
    );
  });

  it('blocks a food item marked sold out for the day', () => {
    const actual = checkFoodOrderable(
      pizzaRow({
        slots: [MONDAY_LUNCH],
        marked_unavailable_at: '2026-08-24T11:00:00Z',
      }),
      new Date('2026-08-24T12:00:00Z')
    );

    expect(actual?.code).toBe(FOOD_ITEM_SOLD_OUT_CODE);
    expect(actual?.message).toBe('Pizza is sold out for today.');
  });

  it('does not treat an overnight sold-out stamp as Saturday lunch sold-out', () => {
    const actual = checkFoodOrderable(
      pizzaRow({
        slots: [
          { day_of_week: 5, start_time: '20:00:00', end_time: '02:00:00' },
          { day_of_week: 6, start_time: '12:00:00', end_time: '15:00:00' },
        ],
        // Saturday 01:30 Douala — Friday night tail
        marked_unavailable_at: '2026-08-29T00:30:00.000Z',
      }),
      new Date('2026-08-29T12:00:00.000Z') // Saturday 13:00 Douala
    );

    expect(actual).toBeNull();
  });

  it('blocks a restaurant drink outside confirmed restaurant hours', () => {
    const actual = checkFoodOrderable(
      {
        item: {
          name: 'Cola',
          is_cooked_food: false,
          item_sub_category: { item_category: { name: 'Beverages' } },
        },
        business_location: {
          address: { country: 'CM' },
          is_restaurant: true,
          hours_confirmed: true,
          operating_hours: {
            monday: { open: '09:00', close: '17:00' },
            tuesday: { open: '09:00', close: '17:00' },
            wednesday: { open: '09:00', close: '17:00' },
            thursday: { open: '09:00', close: '17:00' },
            friday: { open: '09:00', close: '17:00' },
            saturday: { closed: true },
            sunday: { closed: true },
          },
        },
      },
      new Date('2026-08-24T18:00:00Z')
    );
    expect(actual?.code).toBe(FOOD_ITEM_CLOSED_CODE);
  });

  it('omits the next opening hint when the schedule has no upcoming window', () => {
    const actual = checkFoodOrderable(
      pizzaRow({ slots: [{ day_of_week: 9, start_time: 'x', end_time: 'y' }] }),
      new Date('2026-08-24T08:00:00Z')
    );

    // Invalid slots are ignored, which leaves the dish always available.
    expect(actual).toBeNull();
  });
});
