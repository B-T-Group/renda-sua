import { HttpException } from '@nestjs/common';
import {
  hasBusinessLocationSetup,
  validateBusinessLocationSetup,
} from './location-setup.util';

describe('validateBusinessLocationSetup', () => {
  it('returns an empty object when no setup fields are provided', () => {
    expect(validateBusinessLocationSetup({})).toEqual({});
    expect(hasBusinessLocationSetup({})).toBe(false);
  });

  it('rejects a non-boolean restaurant flag', () => {
    expect(() =>
      validateBusinessLocationSetup({ is_restaurant: 'yes' })
    ).toThrow(HttpException);
    try {
      validateBusinessLocationSetup({ is_restaurant: 'yes' });
    } catch (error: any) {
      expect(error.getStatus()).toBe(400);
      expect(error.getResponse()).toEqual({
        success: false,
        error: 'is_restaurant must be a boolean',
      });
    }
  });

  it('rejects an unknown commission pricing mode', () => {
    try {
      validateBusinessLocationSetup({
        commission_pricing_mode: 'gross_up',
      });
      throw new Error('expected validation to fail');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(400);
      expect(error.getResponse().error).toContain('added_to_price');
    }
  });

  it('accepts included_in_price and marks hours confirmed when hours are valid', () => {
    const result = validateBusinessLocationSetup({
      is_restaurant: false,
      commission_pricing_mode: 'included_in_price',
      operating_hours: {
        monday: { closed: false, open: '09:00', close: '18:00' },
        sunday: { closed: true },
      },
    });
    expect(result.commission_pricing_mode).toBe('included_in_price');
    expect(result.hours_confirmed).toBe(true);
    expect(result.operating_hours?.monday).toEqual({
      closed: false,
      open: '09:00',
      close: '18:00',
    });
    expect(hasBusinessLocationSetup(result)).toBe(true);
  });

  it('rejects restaurant hours that are closed every day', () => {
    try {
      validateBusinessLocationSetup({
        is_restaurant: true,
        operating_hours: {
          monday: { closed: true },
          sunday: { closed: true },
        },
      });
      throw new Error('expected validation to fail');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(400);
      expect(error.getResponse().error).toMatch(/at least one open day/);
    }
  });
});
