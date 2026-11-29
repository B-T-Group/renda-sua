import {
  configDefaultHours,
  listingBufferFields,
  pickBufferConfig,
  RENTAL_PICKUP_WINDOW_KEY,
  RENTAL_PICKUP_WINDOW_RANGE,
  RENTAL_RETURN_BUFFER_KEY,
  RENTAL_RETURN_BUFFER_RANGE,
  RENTALS_BUFFERS_FLAG,
  resolveBufferHours,
} from './rental-buffers.policy';

const rows = [
  { config_key: RENTALS_BUFFERS_FLAG, country_code: null, boolean_value: false },
  { config_key: RENTALS_BUFFERS_FLAG, country_code: 'CM', boolean_value: true },
  { config_key: RENTAL_PICKUP_WINDOW_KEY, country_code: null, number_value: 2 },
  { config_key: RENTAL_PICKUP_WINDOW_KEY, country_code: 'CM', number_value: '4' },
  { config_key: RENTAL_RETURN_BUFFER_KEY, country_code: null, number_value: 3 },
];

describe('rental buffers config precedence', () => {
  it('country row wins over the global row for the flag', () => {
    expect(pickBufferConfig(rows, RENTALS_BUFFERS_FLAG, 'cm')?.boolean_value).toBe(true);
    expect(pickBufferConfig(rows, RENTALS_BUFFERS_FLAG, 'CA')?.boolean_value).toBe(false);
    expect(pickBufferConfig(rows, RENTALS_BUFFERS_FLAG, null)?.boolean_value).toBe(false);
  });

  it('reads country, then global, then the 2h fallback', () => {
    expect(configDefaultHours(rows, RENTAL_PICKUP_WINDOW_KEY, 'CM', RENTAL_PICKUP_WINDOW_RANGE)).toEqual({
      hours: 4,
      source: 'country',
    });
    expect(configDefaultHours(rows, RENTAL_RETURN_BUFFER_KEY, 'CM', RENTAL_RETURN_BUFFER_RANGE)).toEqual({
      hours: 3,
      source: 'default',
    });
    expect(configDefaultHours([], RENTAL_RETURN_BUFFER_KEY, 'CM', RENTAL_RETURN_BUFFER_RANGE)).toEqual({
      hours: 2,
      source: 'default',
    });
  });

  it('ignores out-of-range or fractional config values', () => {
    const bad = [
      { config_key: RENTAL_PICKUP_WINDOW_KEY, country_code: null, number_value: 0 },
      { config_key: RENTAL_RETURN_BUFFER_KEY, country_code: null, number_value: 1.5 },
    ];
    expect(configDefaultHours(bad, RENTAL_PICKUP_WINDOW_KEY, null, RENTAL_PICKUP_WINDOW_RANGE).hours).toBe(2);
    expect(configDefaultHours(bad, RENTAL_RETURN_BUFFER_KEY, null, RENTAL_RETURN_BUFFER_RANGE).hours).toBe(2);
  });
});

describe('resolveBufferHours', () => {
  const fallback = { hours: 2, source: 'default' as const };

  it('listing > location > business > fallback', () => {
    const range = RENTAL_PICKUP_WINDOW_RANGE;
    expect(resolveBufferHours({ listing: 5, location: 4, business: 3 }, fallback, range)).toEqual({
      hours: 5,
      source: 'listing',
    });
    expect(resolveBufferHours({ listing: null, location: 4, business: 3 }, fallback, range).source).toBe('location');
    expect(resolveBufferHours({ business: 3 }, fallback, range).source).toBe('business');
    expect(resolveBufferHours({}, fallback, range)).toBe(fallback);
  });

  it('keeps a 0h return buffer instead of falling through', () => {
    expect(resolveBufferHours({ listing: 0, business: 6 }, fallback, RENTAL_RETURN_BUFFER_RANGE)).toEqual({
      hours: 0,
      source: 'listing',
    });
  });

  it('skips a 0h pickup window because the minimum is 1h', () => {
    expect(resolveBufferHours({ listing: 0, business: 6 }, fallback, RENTAL_PICKUP_WINDOW_RANGE).hours).toBe(6);
  });
});

describe('listingBufferFields', () => {
  it('copies only the fields sent, including null clears', () => {
    expect(listingBufferFields({})).toEqual({});
    expect(listingBufferFields({ pickup_window_hours: null, return_buffer_hours: 0 })).toEqual({
      pickup_window_hours: null,
      return_buffer_hours: 0,
    });
  });

  it.each([
    [{ pickup_window_hours: 0 }, /pickup_window_hours/],
    [{ pickup_window_hours: 25 }, /pickup_window_hours/],
    [{ return_buffer_hours: -1 }, /return_buffer_hours/],
    [{ return_buffer_hours: 2.5 }, /return_buffer_hours/],
  ])('rejects %p', (dto, message) => {
    expect(listingBufferFields(dto)).toMatch(message);
  });
});
