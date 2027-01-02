import { describe, expect, it } from 'vitest';
import { createInstance } from 'i18next';
import type { TFunction } from 'i18next';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import type { ResolvedCheckoutConfig } from '../types/checkout';
import {
  fulfillmentCardPayments,
  fulfillmentCardTiming,
  fulfillmentDeliveryFee,
} from './fulfillmentCards';

const instance = createInstance();
await instance.init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en }, fr: { translation: fr } },
  interpolation: { escapeValue: false },
});
const t = instance.getFixedT('en') as TFunction;
const tFr = instance.getFixedT('fr') as TFunction;

const config = (overrides: Partial<ResolvedCheckoutConfig> = {}) =>
  ({
    success: true,
    can_proceed: true,
    blocking_errors: [],
    checkout_method: 'MOBILE_MONEY',
    ...overrides,
  }) as ResolvedCheckoutConfig;

describe('Place order fulfillment cards', () => {
  const feeBase = {
    selected: 'delivery' as const,
    hasAddress: true,
    savedAddress: true,
    loading: false,
    error: null,
    data: null,
    format: (n: number) => n.toLocaleString('en-US') + ' FCFA',
    t,
  };

  it('does not invent a delivery fee before an address or fee is known', () => {
    expect(
      fulfillmentDeliveryFee({ ...feeBase, selected: 'pickup', hasAddress: false, savedAddress: false })
    ).toEqual({ text: en.client.placeOrder.fulfillmentCards.feeAfterAddress, known: false });
    expect(fulfillmentDeliveryFee({ ...feeBase, hasAddress: false }).known).toBe(false);
    expect(fulfillmentDeliveryFee({ ...feeBase, loading: true }).text).toBe('Calculating fee…');
    expect(fulfillmentDeliveryFee({ ...feeBase, error: 'failed' })).toEqual({
      text: en.client.placeOrder.fulfillmentCards.feeError,
      known: false,
    });
  });

  it('shows the actual delivery fee, including free and waived delivery', () => {
    const data = { success: true, deliveryFee: 1000, method: 'flat_fee' as const, currency: 'XAF' };
    expect(fulfillmentDeliveryFee({ ...feeBase, data })).toEqual({
      text: '+1,000 FCFA',
      known: true,
    });
    expect(
      fulfillmentDeliveryFee({ ...feeBase, data: { ...data, deliveryFee: 0 } }).text
    ).toBe('Free delivery');
    expect(
      fulfillmentDeliveryFee({ ...feeBase, data: { ...data, deliveryFeeWaived: true } }).text
    ).toBe('Delivery fee waived');
  });

  it('uses existing checkout timing rules and never reuses another method’s estimate', () => {
    const c = config({
      estimated_ready_at: '2027-01-01T19:25:00',
      estimated_fulfill_by: '2027-01-01T20:25:00',
    });
    const base = { method: 'pickup' as const, selected: 'pickup' as const, config: c, food: false, language: 'en', t };
    expect(fulfillmentCardTiming(base)).toContain('7:25');
    expect(fulfillmentCardTiming(base)).toContain('8:25');
    expect(fulfillmentCardTiming({ ...base, method: 'delivery' })).toBe(
      en.client.placeOrder.fulfillmentCards.deliveryTimeAfterSelect
    );
    expect(fulfillmentCardTiming({ ...base, config: null })).not.toContain('7:25');
    expect(
      fulfillmentCardTiming({ ...base, config: { ...c, schedule_required: true } })
    ).toBe(en.client.placeOrder.fulfillmentCards.choosePickupTime);
    expect(fulfillmentCardTiming({ ...base, food: true })).toBe(
      en.client.placeOrder.deliveryWindow.nowChoicePickupHint
    );
    expect(fulfillmentCardTiming({ ...base, scheduledLabel: 'Sat 10:00' })).toBe(
      'Scheduled for Sat 10:00'
    );
    expect(fulfillmentCardTiming({ ...base, t: tFr, language: 'fr' })).toContain(
      'Généralement prêt'
    );
  });

  it('shows payment options only when the current checkout confirms eligibility', () => {
    const c = config({ cash_at_pickup_eligible: true, cash_at_delivery_eligible: true });
    const base = {
      selected: 'pickup' as const,
      config: c,
      isDiaspora: false,
      isStripe: false,
      deliveryStatus: 'not_delivery' as const,
      pickupAmount: 5350,
    };
    expect(fulfillmentCardPayments(base)).toEqual({ cashAtPickup: true, payOnDelivery: false });
    expect(fulfillmentCardPayments({ ...base, config: null }).cashAtPickup).toBe(false);
    expect(fulfillmentCardPayments({ ...base, isDiaspora: true }).cashAtPickup).toBe(false);
    expect(
      fulfillmentCardPayments({
        ...base,
        config: {
          ...c,
          cash_at_pickup_standing: {
            eligible: false,
            strikes_90d: 3,
            open_cash_orders: 0,
            max_open_cash_orders: 2,
            cooldown_until: null,
            disabled: true,
          },
        },
      }).cashAtPickup
    ).toBe(false);
    expect(
      fulfillmentCardPayments({
        ...base,
        config: config({ cash_at_pickup_eligible: true, max_cash_order_amount: 5000 }),
      }).cashAtPickup
    ).toBe(false);
    expect(
      fulfillmentCardPayments({
        ...base,
        config: {
          ...c,
          can_proceed: false,
          blocking_errors: [
            { code: 'CASH_PICKUP_DISABLED', message: 'disabled' } as ResolvedCheckoutConfig['blocking_errors'][number],
          ],
        },
      }).cashAtPickup
    ).toBe(false);
    expect(
      fulfillmentCardPayments({ ...base, config: config({ cash_at_pickup_eligible: false }) })
        .cashAtPickup
    ).toBe(false);

    const delivery = { ...base, selected: 'delivery' as const, deliveryStatus: 'available' as const };
    expect(fulfillmentCardPayments(delivery)).toEqual({ cashAtPickup: false, payOnDelivery: true });
    expect(fulfillmentCardPayments({ ...delivery, isStripe: true }).payOnDelivery).toBe(false);
    expect(
      fulfillmentCardPayments({ ...delivery, config: { ...c, checkout_method: 'STRIPE' } })
        .payOnDelivery
    ).toBe(false);
    expect(fulfillmentCardPayments({ ...delivery, isDiaspora: true }).payOnDelivery).toBe(false);
    expect(
      fulfillmentCardPayments({ ...delivery, deliveryStatus: 'unavailable' }).payOnDelivery
    ).toBe(false);
    expect(
      fulfillmentCardPayments({
        ...delivery,
        config: { ...c, cash_at_delivery_max_exceeded: true },
      }).payOnDelivery
    ).toBe(false);
  });

  it('keeps English and French copy aligned with French punctuation rules', () => {
    const a = en.client.placeOrder.fulfillmentCards as Record<string, string>;
    const b = fr.client.placeOrder.fulfillmentCards as Record<string, string>;
    expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
    for (const value of Object.values(b)) {
      expect(value).not.toMatch(/'/);
      expect(value).not.toMatch(/(?<!\u00a0)[:?!]/);
    }
    for (const value of [...Object.values(a), ...Object.values(b)]) {
      expect(value).not.toMatch(/\b(held|protected)\b/i);
    }
  });
});
