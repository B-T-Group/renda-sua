import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SignupStartDto } from './signup-start.dto';

function makeBusinessSignup(storeOverrides: Record<string, unknown> = {}) {
  return plainToInstance(SignupStartDto, {
    first_name: 'Amina',
    last_name: 'Diallo',
    phone_number: '+237690000000',
    personas: ['business'],
    country: 'CM',
    profile: { name: 'Chez Amina', main_interest: 'sell_items' },
    store_location: {
      street: '10 Rue Akwa',
      city: 'Douala',
      region: 'Littoral',
      ...storeOverrides,
    },
  });
}

describe('SignupStartDto store_location validation', () => {
  it('accepts omitted commission_pricing_mode and operating_hours (backward-compatible)', async () => {
    const errors = await validate(makeBusinessSignup());
    expect(errors).toHaveLength(0);
  });

  it('accepts valid commission_pricing_mode and operating_hours', async () => {
    const errors = await validate(
      makeBusinessSignup({
        is_restaurant: true,
        commission_pricing_mode: 'included_in_price',
        operating_hours: {
          monday: { closed: false, open: '09:00', close: '21:00' },
          sunday: { closed: true },
        },
      })
    );
    expect(errors).toHaveLength(0);
  });

  it('rejects invalid commission_pricing_mode before OTP', async () => {
    const errors = await validate(
      makeBusinessSignup({ commission_pricing_mode: 'invalid_mode' })
    );
    expect(errors.length).toBeGreaterThan(0);
    const storeErr = errors.find((e) => e.property === 'store_location');
    expect(
      storeErr?.children?.some((c) => c.property === 'commission_pricing_mode')
    ).toBe(true);
  });

  it('rejects invalid operating_hours before OTP', async () => {
    const errors = await validate(
      makeBusinessSignup({
        operating_hours: { monday: { closed: false, open: '99:00', close: '18:00' } },
      })
    );
    expect(errors.length).toBeGreaterThan(0);
    const storeErr = errors.find((e) => e.property === 'store_location');
    expect(
      storeErr?.children?.some((c) => c.property === 'operating_hours')
    ).toBe(true);
  });

  it('rejects all-closed operating_hours when is_restaurant is true', async () => {
    const errors = await validate(
      makeBusinessSignup({
        is_restaurant: true,
        operating_hours: { monday: { closed: true }, tuesday: { closed: true } },
      })
    );
    expect(errors.length).toBeGreaterThan(0);
    const storeErr = errors.find((e) => e.property === 'store_location');
    expect(
      storeErr?.children?.some((c) => c.property === 'operating_hours')
    ).toBe(true);
  });
});
