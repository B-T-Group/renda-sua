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
});
