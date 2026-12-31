import {
  commonFoodSlots,
  customSlotsConflict,
  customSlotsFitLocation,
  effectiveRestaurantSlots,
  intersectFoodSlots,
  operatingHoursToFoodSlots,
  parseFoodTimeToMinutes,
  restaurantHoursBlockOrders,
  restaurantHoursUsable,
} from './restaurant-hours.util';

const WEEKDAY_HOURS = {
  monday: { open: '09:00', close: '17:00' },
  tuesday: { open: '09:00', close: '17:00' },
  wednesday: { open: '09:00', close: '17:00' },
  thursday: { open: '09:00', close: '17:00' },
  friday: { open: '09:00', close: '17:00' },
  saturday: { closed: true },
  sunday: { closed: true },
};

const CONFIRMED = {
  is_restaurant: true,
  hours_confirmed: true,
  operating_hours: WEEKDAY_HOURS,
};

describe('restaurant hours', () => {
  it('treats the weekday schedule as usable', () => {
    expect(restaurantHoursUsable(WEEKDAY_HOURS)).toBe(true);
    expect(restaurantHoursUsable({ monday: { open: '09:00' } })).toBe(false);
  });

  it('blocks orders until a restaurant confirms usable hours', () => {
    expect(
      restaurantHoursBlockOrders({
        ...CONFIRMED,
        hours_confirmed: false,
      })
    ).toBe(true);
    expect(restaurantHoursBlockOrders(CONFIRMED)).toBe(false);
    expect(
      restaurantHoursBlockOrders({ is_restaurant: false, hours_confirmed: false })
    ).toBe(false);
  });

  it('inherits restaurant hours when an item has no custom slots', () => {
    const slots = effectiveRestaurantSlots([], CONFIRMED);
    expect(slots).toEqual(operatingHoursToFoodSlots(WEEKDAY_HOURS));
  });

  it('intersects a coffee window with restaurant hours', () => {
    const coffee = [{ day_of_week: 1, start_time: '09:00', end_time: '12:00' }];
    expect(effectiveRestaurantSlots(coffee, CONFIRMED)).toEqual(coffee);
  });

  it('closes an item when custom hours no longer overlap shortened restaurant hours', () => {
    const coffee = [{ day_of_week: 1, start_time: '09:00', end_time: '12:00' }];
    const shortened = {
      ...CONFIRMED,
      operating_hours: {
        ...WEEKDAY_HOURS,
        monday: { open: '13:00', close: '17:00' },
      },
    };
    expect(effectiveRestaurantSlots(coffee, shortened)).toEqual([]);
  });

  it('rejects custom hours outside the restaurant window', () => {
    expect(
      customSlotsFitLocation(
        [{ day_of_week: 1, start_time: '08:00', end_time: '12:00' }],
        WEEKDAY_HOURS
      )
    ).toBe(false);
    expect(
      customSlotsFitLocation(
        [{ day_of_week: 1, start_time: '09:00', end_time: '12:00' }],
        WEEKDAY_HOURS
      )
    ).toBe(true);
  });

  it('keeps an overnight window only while the restaurant is open', () => {
    const overnight = {
      ...WEEKDAY_HOURS,
      friday: { open: '18:00', close: '02:00' },
    };
    const slots = operatingHoursToFoodSlots(overnight);
    expect(slots).toContainEqual({
      day_of_week: 5,
      start_time: '18:00',
      end_time: '02:00',
    });
  });

  it('uses the earliest common window across a mixed cart', () => {
    const coffee = [{ day_of_week: 1, start_time: '09:00', end_time: '12:00' }];
    const lunch = operatingHoursToFoodSlots(WEEKDAY_HOURS);
    expect(commonFoodSlots([coffee, lunch])).toEqual(coffee);
  });

  it('does not treat a missing overlap as always available', () => {
    expect(
      intersectFoodSlots(
        [{ day_of_week: 1, start_time: '09:00', end_time: '12:00' }],
        [{ day_of_week: 1, start_time: '13:00', end_time: '17:00' }]
      )
    ).toEqual([]);
  });

  it('blocks a confirmed restaurant whose hours are no longer usable', () => {
    expect(
      restaurantHoursBlockOrders({
        ...CONFIRMED,
        operating_hours: { monday: { open: '09:00' } },
      })
    ).toBe(true);
    expect(restaurantHoursUsable({ monday: { closed: true } })).toBe(false);
  });

  it('treats 24:00 as the end of the day', () => {
    expect(parseFoodTimeToMinutes('24:00')).toBe(24 * 60);
    expect(parseFoodTimeToMinutes('24:00:00')).toBe(24 * 60);
    expect(parseFoodTimeToMinutes('23:59')).toBe(23 * 60 + 59);
  });

  it('intersects an overnight custom window with overnight restaurant hours', () => {
    const overnightHours = {
      ...WEEKDAY_HOURS,
      friday: { open: '18:00', close: '02:00' },
    };
    const lateCoffee = [
      { day_of_week: 5, start_time: '20:00', end_time: '01:00' },
    ];
    expect(
      effectiveRestaurantSlots(lateCoffee, {
        ...CONFIRMED,
        operating_hours: overnightHours,
      })
    ).toEqual([
      { day_of_week: 5, start_time: '20:00', end_time: '24:00' },
      { day_of_week: 6, start_time: '00:00', end_time: '01:00' },
    ]);
    expect(
      customSlotsFitLocation(
        [{ day_of_week: 5, start_time: '17:00', end_time: '01:00' }],
        overnightHours
      )
    ).toBe(false);
  });

  it('flags a saved custom window that no longer fits shortened hours', () => {
    expect(customSlotsConflict([], WEEKDAY_HOURS)).toBe(false);
    expect(
      customSlotsConflict(
        [{ day_of_week: 1, start_time: '09:00', end_time: '12:00' }],
        { ...WEEKDAY_HOURS, monday: { open: '13:00', close: '17:00' } }
      )
    ).toBe(true);
  });
});
