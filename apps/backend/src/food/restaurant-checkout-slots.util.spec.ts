import {
  checkoutServingWindow,
  scheduledSlotFitsServingWindow,
} from './restaurant-checkout-slots.util';

const HOURS = {
  monday: { open: '09:00', close: '17:00' },
  tuesday: { open: '09:00', close: '17:00' },
  wednesday: { open: '09:00', close: '17:00' },
  thursday: { open: '09:00', close: '17:00' },
  friday: { open: '09:00', close: '17:00' },
  saturday: { closed: true },
  sunday: { closed: true },
};

const location = {
  is_restaurant: true,
  hours_confirmed: true,
  operating_hours: HOURS,
};

describe('checkoutServingWindow', () => {
  it('does not let a later item extend a coffee cutoff', () => {
    const window = checkoutServingWindow([
      {
        business_location: location,
        food_settings: [
          {
            availability_slots: [
              { day_of_week: 1, start_time: '09:00', end_time: '12:00' },
            ],
          },
        ],
      },
      {
        business_location: location,
        food_settings: [{ availability_slots: [] }],
      },
    ]);
    expect(window.restaurant).toBe(true);
    expect(window.slots).toEqual([
      { day_of_week: 1, start_time: '09:00', end_time: '12:00' },
    ]);
  });

  it('blocks a new restaurant that has not confirmed hours', () => {
    const window = checkoutServingWindow([
      {
        business_location: { ...location, hours_confirmed: false },
        food_settings: [],
      },
    ]);
    expect(window.blocked).toBe(true);
    expect(window.slots).toEqual([]);
  });

  it('keeps the cooked-food union for a non-restaurant kitchen', () => {
    const window = checkoutServingWindow([
      {
        item: { is_cooked_food: true },
        business_location: { is_restaurant: false },
        food_settings: [
          {
            availability_slots: [
              { day_of_week: 6, start_time: '08:00', end_time: '20:00' },
            ],
          },
        ],
      },
    ]);
    expect(window.restaurant).toBe(false);
    expect(window.slots).toHaveLength(1);
  });

  it('accepts a scheduled slot only inside the common serving window', () => {
    const slots = [{ day_of_week: 1, start_time: '09:00', end_time: '12:00' }];
    expect(
      scheduledSlotFitsServingWindow(slots, '2026-08-24', '09:00', '10:00')
    ).toBe(true);
    expect(
      scheduledSlotFitsServingWindow(slots, '2026-08-24', '11:30', '12:30')
    ).toBe(false);
    expect(
      scheduledSlotFitsServingWindow(slots, '2026-08-25', '09:00', '10:00')
    ).toBe(false);
  });

  it('blocks a mixed cart whose item windows do not overlap', () => {
    const window = checkoutServingWindow([
      {
        business_location: location,
        food_settings: [
          {
            availability_slots: [
              { day_of_week: 1, start_time: '09:00', end_time: '12:00' },
            ],
          },
        ],
      },
      {
        business_location: location,
        food_settings: [
          {
            availability_slots: [
              { day_of_week: 1, start_time: '13:00', end_time: '17:00' },
            ],
          },
        ],
      },
    ]);
    expect(window.blocked).toBe(true);
    expect(window.slots).toEqual([]);
  });
});
