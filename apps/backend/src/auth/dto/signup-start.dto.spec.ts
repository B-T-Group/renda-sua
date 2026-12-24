import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { SignupStartDto } from './signup-start.dto';

describe('SignupStartDto store_location.is_restaurant', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true });
  const meta = { type: 'body' as const, metatype: SignupStartDto };
  const run = (body: unknown) => pipe.transform(body, meta);

  const valid = {
    first_name: 'Amina',
    last_name: 'Ngono',
    email: 'amina@example.com',
    personas: ['business'],
    profile: { name: 'Chez Amina', main_interest: 'sell_items' },
    country: 'CM',
    store_location: {
      street: '1 Main',
      city: 'Douala',
      region: 'Littoral',
    },
  };

  it('accepts a restaurant signup flag', async () => {
    await expect(
      run({
        ...valid,
        store_location: { ...valid.store_location, is_restaurant: true },
      })
    ).resolves.toMatchObject({
      store_location: { is_restaurant: true },
    });
  });

  it('accepts a shop signup with the flag omitted', async () => {
    const result = await run(valid);
    expect(result.store_location?.is_restaurant).toBeUndefined();
  });

  it.each(['yes', 1, 'true'])(
    'rejects a non-boolean restaurant flag %p',
    async (is_restaurant) => {
      const error = await run({
        ...valid,
        store_location: { ...valid.store_location, is_restaurant },
      }).catch((e) => e);
      expect(error).toBeInstanceOf(BadRequestException);
    }
  );
});
