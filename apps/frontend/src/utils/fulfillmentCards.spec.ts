import type { TFunction } from 'i18next';
import en from '../../public/locales/en.json';
import fr from '../../public/locales/fr.json';
import type { CheckoutPreflightResult } from '../hooks/useCheckoutPreflight';
import {
  formatFulfillmentWindow,
  fulfillmentCardPayments,
  fulfillmentCardTiming,
  fulfillmentDeliveryFee,
} from './fulfillmentCards';

function translator(locale: typeof en = en): TFunction {
  const t = (key: string, options: Record<string, unknown> = {}) => {
    const value = key
      .split('.')
      .reduce<unknown>(
        (obj, part) =>
          obj && typeof obj === 'object'
            ? (obj as Record<string, unknown>)[part]
            : undefined,
        locale
      );
    if (typeof value !== 'string') return key;
    return value.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
      String(options[name] ?? '')
    );
  };
  return t as unknown as TFunction;
}

const t = translator();
const feeBase = {
  selected: 'delivery' as const,
  hasAddress: true,
  savedAddress: true,
  loading: false,
  error: null,
  data: { deliveryFee: 1500 },
  format: (amount: number) => amount + ' FCFA',
  t,
};

describe('web checkout fulfillment cards', () => {
  it('shows a delivery fee only when the current delivery quote is known', () => {
    expect(
      fulfillmentDeliveryFee({ ...feeBase, hasAddress: false, data: null })
    ).toEqual({
      text: 'Fee shown after you add an address',
      known: false,
    });
    expect(
      fulfillmentDeliveryFee({
        ...feeBase,
        selected: 'pickup',
        savedAddress: false,
      }).known
    ).toBe(false);
    expect(
      fulfillmentDeliveryFee({ ...feeBase, selected: 'pickup' }).text
    ).toBe('Select delivery to see the fee');
    expect(fulfillmentDeliveryFee({ ...feeBase, loading: true }).known).toBe(
      false
    );
    expect(fulfillmentDeliveryFee({ ...feeBase, error: 'failed' })).toEqual({
      text: 'Unable to calculate delivery fee',
      known: false,
    });
    expect(fulfillmentDeliveryFee(feeBase)).toEqual({
      text: '+1500 FCFA',
      known: true,
    });
    expect(
      fulfillmentDeliveryFee({ ...feeBase, data: { deliveryFee: 0 } }).text
    ).toBe('Free delivery');
    expect(
      fulfillmentDeliveryFee({
        ...feeBase,
        data: { deliveryFee: 0, deliveryFeeWaived: true },
      }).text
    ).toBe('Delivery fee waived');
  });

  it('uses server estimates and the existing scheduled window', () => {
    const ready = new Date(2027, 0, 1, 19, 25).toISOString();
    const end = new Date(2027, 0, 1, 20, 25).toISOString();
    const config: CheckoutPreflightResult = {
      estimated_ready_at: ready,
      estimated_fulfill_by: end,
    };
    const base = {
      method: 'pickup' as const,
      selected: 'pickup' as const,
      config,
      food: false,
      language: 'en',
      t,
    };
    expect(fulfillmentCardTiming(base)).toMatch(
      /^Usually ready .*19:|Usually ready .*7:25 PM/
    );
    expect(fulfillmentCardTiming({ ...base, selected: 'delivery' })).toBe(
      'See time after choosing'
    );
    expect(fulfillmentCardTiming({ ...base, config: {} })).toBe(
      'As soon as it’s ready'
    );
    expect(
      fulfillmentCardTiming({
        ...base,
        scheduledLabel: formatFulfillmentWindow(
          '2027-01-02',
          '09:00:00',
          '12:00:00',
          'en'
        ),
      })
    ).toBe('Scheduled for Sat, Jan 2 · 09:00 – 12:00');
    expect(
      fulfillmentCardTiming({ ...base, config: { schedule_required: true } })
    ).toBe('Choose a pickup time below');
    expect(fulfillmentCardTiming({ ...base, food: true })).toBe(
      'As soon as it’s ready'
    );
  });

  it('mentions payment options only when confirmed eligible', () => {
    const cash: CheckoutPreflightResult = {
      checkout_method: 'MOBILE_MONEY',
      cash_at_pickup_eligible: true,
      cash_at_delivery_eligible: true,
    };
    const pickup = {
      selected: 'pickup' as const,
      config: cash,
      isStripe: false,
      deliveryAvailable: false,
      pickupAmount: 1000,
    };
    expect(fulfillmentCardPayments(pickup).cashAtPickup).toBe(true);
    expect(
      fulfillmentCardPayments({ ...pickup, config: null }).cashAtPickup
    ).toBe(false);
    expect(
      fulfillmentCardPayments({
        ...pickup,
        config: { ...cash, max_cash_order_amount: 500 },
      }).cashAtPickup
    ).toBe(false);
    expect(
      fulfillmentCardPayments({
        ...pickup,
        config: {
          ...cash,
          blocking_errors: [{ code: 'CASH_PICKUP_DISABLED', message: '' }],
        },
      }).cashAtPickup
    ).toBe(false);

    const delivery = {
      ...pickup,
      selected: 'delivery' as const,
      deliveryAvailable: true,
    };
    expect(fulfillmentCardPayments(delivery).payOnDelivery).toBe(true);
    expect(
      fulfillmentCardPayments({ ...delivery, isStripe: true }).payOnDelivery
    ).toBe(false);
    expect(
      fulfillmentCardPayments({ ...delivery, deliveryAvailable: false })
        .payOnDelivery
    ).toBe(false);
    expect(
      fulfillmentCardPayments({
        ...delivery,
        config: { ...cash, cash_at_delivery_max_exceeded: true },
      }).payOnDelivery
    ).toBe(false);
  });

  it('provides matching English and French copy', () => {
    expect(Object.keys(fr.checkout.fulfillmentCards).sort()).toEqual(
      Object.keys(en.checkout.fulfillmentCards).sort()
    );
    expect(fr.checkout.fulfillmentCards.title).toBe(
      'Retrait ou livraison\u00a0?'
    );
    for (const value of Object.values(fr.checkout.fulfillmentCards)) {
      expect(value).not.toMatch(/'/);
      expect(value).not.toContain(' :');
      expect(value).not.toContain(' ?');
      expect(value).not.toContain(' !');
    }
  });
});
