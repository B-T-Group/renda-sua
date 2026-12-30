import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import {
  CHECKOUT_BLOCKER_MESSAGES,
  type CheckoutTranslate,
  preflightBlockerText,
  translateCheckoutBlocker,
} from './checkoutBlockerText';
import { getCashAtPickupBlockerCopy } from './cashAtPickup';

async function translator(lng: 'en' | 'fr'): Promise<CheckoutTranslate> {
  const resources = (lng === 'fr' ? fr : en) as unknown as Record<
    string,
    unknown
  >;
  return (key, defaultValue, options) => {
    let value: unknown = resources;
    for (const part of key.split('.')) {
      value =
        value && typeof value === 'object'
          ? (value as Record<string, unknown>)[part]
          : undefined;
    }
    const text = typeof value === 'string' ? value : defaultValue;
    return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
      String(options?.[name] ?? '')
    );
  };
}

describe('checkout blocker localization', () => {
  it('shows a paused merchant in French with the business name', async () => {
    const t = await translator('fr');
    const blocker = {
      code: 'MERCHANT_PAUSED',
      message:
        'RANA SHOP is temporarily not accepting orders. Please try again later.',
    };
    expect(preflightBlockerText(blocker, t, 'RANA SHOP')).toBe(
      'RANA SHOP n’accepte temporairement pas de commandes. Réessayez plus tard.'
    );
    expect(preflightBlockerText(blocker, t)).toBe(
      fr.checkoutBlockers.MERCHANT_PAUSED
    );
    expect(translateCheckoutBlocker('MERCHANT_NOT_ACCEPTING_ORDERS', t)).toBe(
      fr.checkoutBlockers.MERCHANT_NOT_ACCEPTING_ORDERS
    );
  });

  it('shows a paused merchant in English', async () => {
    const t = await translator('en');
    expect(
      preflightBlockerText({ code: 'MERCHANT_PAUSED' }, t, 'RANA SHOP')
    ).toBe(
      'RANA SHOP is temporarily not accepting orders. Please try again later.'
    );
  });

  it('translates every known preflight blocker and unknown future blockers', async () => {
    const t = await translator('fr');
    for (const code of Object.keys(CHECKOUT_BLOCKER_MESSAGES)) {
      const text = preflightBlockerText(
        { code, message: 'English backend message' },
        t
      );
      expect(text).toBe((fr.checkoutBlockers as Record<string, string>)[code]);
      expect(text).not.toBe('English backend message');
    }
    expect(
      preflightBlockerText(
        { code: 'FUTURE_BLOCKER', message: 'English backend message' },
        t
      )
    ).toBe(fr.checkoutBlockers.CHECKOUT_BLOCKED);
    expect(preflightBlockerText(null, t)).toBeNull();
    expect(translateCheckoutBlocker('UNRELATED', t)).toBeNull();
  });

  it('localizes Cash at Pickup blockers that previously preferred the server message', async () => {
    const t = await translator('fr');
    for (const code of [
      'CASH_PICKUP_COOLDOWN',
      'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED',
      'CASH_AT_PICKUP_NOT_ENABLED',
    ]) {
      const copy = getCashAtPickupBlockerCopy(
        { code, message: 'English backend message' },
        t as unknown as TFunction
      );
      expect(copy?.body).toBeTruthy();
      expect(copy?.body).not.toBe('English backend message');
    }
  });
});
