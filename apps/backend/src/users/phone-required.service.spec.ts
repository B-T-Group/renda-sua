import { HttpException } from '@nestjs/common';
import { assertOrderPurchasePhone, PhoneRequiredService } from './phone-required.service';

function service(query: jest.Mock, enabledCountries: string[] = ['CA', 'US']) {
  return new PhoneRequiredService(
    { executeQuery: query } as any,
    { get: () => ({ enabledCountries }) } as any
  );
}

describe('PhoneRequiredService', () => {
  it('requires a phone number for a purchase and returns a localized code', async () => {
    const query = jest.fn().mockResolvedValue({
      users_by_pk: { phone_number: null },
    });
    const svc = service(query);
    await expect(
      svc.assertHasPhoneNumber('user-1', 'purchase', 'fr-FR')
    ).rejects.toMatchObject({
      response: {
        code: 'PHONE_NUMBER_REQUIRED',
        action: 'purchase',
        error: 'Ajoutez un numéro de téléphone pour passer votre commande.',
      },
    });
  });

  it('allows a purchase when the account already has a phone number', async () => {
    const query = jest.fn().mockResolvedValue({
      users_by_pk: { phone_number: '+237600000000' },
    });
    await expect(
      service(query).assertHasPhoneNumber('user-1', 'purchase')
    ).resolves.toBeUndefined();
  });

  it('treats an active non-Stripe payment system as a mobile-money rail', async () => {
    const query = jest.fn().mockResolvedValue({
      supported_payment_systems: [{ name: 'mypvit' }],
    });
    await expect(service(query).isMobileMoneyRailCountry('CM')).resolves.toBe(true);
  });

  it('does not treat cash-only or Stripe countries as mobile-money rails', async () => {
    const none = jest.fn().mockResolvedValue({ supported_payment_systems: [] });
    await expect(service(none).isMobileMoneyRailCountry('TG')).resolves.toBe(false);
    const stripe = jest.fn().mockResolvedValue({
      supported_payment_systems: [{ name: 'stripe' }],
    });
    await expect(service(stripe).isMobileMoneyRailCountry('CA')).resolves.toBe(false);
  });

  it('does not prompt after social signup when the account already has a phone', async () => {
    const query = jest.fn();
    await expect(
      service(query).shouldPromptAddPhoneAfterSocialSignup('CM', '+237600000000')
    ).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it('prompts after social signup when a mobile-money country account has no phone', async () => {
    const query = jest.fn().mockResolvedValue({
      supported_payment_systems: [{ name: 'mypvit' }],
    });
    await expect(
      service(query).shouldPromptAddPhoneAfterSocialSignup('CM', null)
    ).resolves.toBe(true);
  });

  it('requires a phone number for a withdrawal and returns the withdrawal copy', async () => {
    const query = jest.fn().mockResolvedValue({
      users_by_pk: { phone_number: '   ' },
    });
    await expect(
      service(query).assertHasPhoneNumber('user-1', 'withdrawal', 'en')
    ).rejects.toMatchObject({
      response: {
        code: 'PHONE_NUMBER_REQUIRED',
        action: 'withdrawal',
        error: 'Add a phone number to request a withdrawal.',
      },
    });
  });

  it('skips the phone lookup when no user id is present', async () => {
    const query = jest.fn();
    await expect(
      service(query).assertHasPhoneNumber(undefined, 'purchase')
    ).resolves.toBeUndefined();
    expect(query).not.toHaveBeenCalled();
  });

  it('does not treat a Stripe-primary country as a mobile-money rail even if MoMo is also listed', async () => {
    const query = jest.fn().mockResolvedValue({
      supported_payment_systems: [{ name: 'stripe' }, { name: 'mypvit' }],
    });
    await expect(service(query).isMobileMoneyRailCountry('CA')).resolves.toBe(false);
  });

  it('treats a dual-rail country as mobile money when Stripe is not the primary rail', async () => {
    const query = jest.fn().mockResolvedValue({
      supported_payment_systems: [{ name: 'stripe' }, { name: 'mypvit' }],
    });
    await expect(
      service(query, ['US']).isMobileMoneyRailCountry('CM')
    ).resolves.toBe(true);
  });
});

void HttpException;

describe('assertOrderPurchasePhone', () => {
  it.each(['credit_card', 'wallet', 'cash'])(
    'does not require a phone for %s orders',
    (paymentSource) => {
      expect(() =>
        assertOrderPurchasePhone({ paymentSource, profilePhone: null, paymentPhone: '' })
      ).not.toThrow();
    }
  );

  it('requires a phone for Mobile Money orders', () => {
    expect(() =>
      assertOrderPurchasePhone({
        paymentSource: 'mobile_payment',
        profilePhone: null,
        paymentPhone: '',
      })
    ).toThrow(HttpException);
    expect(() =>
      assertOrderPurchasePhone({
        paymentSource: 'mobile_payment',
        profilePhone: '+237670000000',
        paymentPhone: '+237670000000',
      })
    ).not.toThrow();
  });

  it('requires both the profile phone and the Mobile Money payment phone', () => {
    expect(() =>
      assertOrderPurchasePhone({
        paymentSource: 'mobile_payment',
        profilePhone: '+237670000000',
        paymentPhone: '',
      })
    ).toThrow(HttpException);
    expect(() =>
      assertOrderPurchasePhone({
        paymentSource: 'mobile_payment',
        profilePhone: '  ',
        paymentPhone: '+237670000000',
      })
    ).toThrow(HttpException);
  });
});
