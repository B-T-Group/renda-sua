import { HttpException } from '@nestjs/common';
import {
  ALCOHOL_AGE_CONFIRMATION_REQUIRED,
  assertAlcoholAgeConfirmed,
  requiresAlcoholAgeConfirmation,
} from './alcohol-age.util';

const row = (cat: string, sub: string, code: string | null = null) => ({
  item: { stripe_tax_code_id: code, item_sub_category: { name: sub, item_category: { name: cat } } },
});

describe('alcohol age confirmation', () => {
  it('is required only when a line is alcohol', () => {
    expect(requiresAlcoholAgeConfirmation([row('Boissons', 'Sodas')])).toBe(false);
    expect(requiresAlcoholAgeConfirmation([row('Boissons', 'Sodas'), row('Beverages', 'Wine')])).toBe(true);
    expect(requiresAlcoholAgeConfirmation([row('Divers', 'Divers', 'txcd_41020001')])).toBe(true);
    expect(requiresAlcoholAgeConfirmation([])).toBe(false);
    expect(requiresAlcoholAgeConfirmation([null as never, row('Boissons', 'Eau')])).toBe(false);
  });

  it('refuses an alcohol order without the confirmation', () => {
    for (const confirmed of [undefined, null, false, 'true', 1]) {
      try {
        assertAlcoholAgeConfirmed([row('Alcools', 'Whisky')], confirmed);
        throw new Error('expected a refusal');
      } catch (e) {
        expect(e).toBeInstanceOf(HttpException);
        expect((e as HttpException).getStatus()).toBe(400);
        expect((e as HttpException).getResponse()).toMatchObject({
          error: ALCOHOL_AGE_CONFIRMATION_REQUIRED,
        });
      }
    }
  });

  it('lets confirmed alcohol orders and orders without alcohol through', () => {
    expect(() => assertAlcoholAgeConfirmed([row('Alcools', 'Whisky')], true)).not.toThrow();
    expect(() => assertAlcoholAgeConfirmed([row('Boissons', 'Jus')], undefined)).not.toThrow();
    expect(() => assertAlcoholAgeConfirmed([undefined as never], undefined)).not.toThrow();
  });
});
