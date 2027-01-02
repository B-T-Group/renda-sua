import { describe, expect, it, vi } from 'vitest';
import { createInstance } from 'i18next';
import type { TFunction } from 'i18next';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import type { ResolvedCheckoutConfig } from '../types/checkout';
import type { ItemDeliveryFeeResponse } from '../types/placeOrderPricing';
import {
  buildFulfillmentCards,
  combineCartDeliveryFees,
  type BuildFulfillmentCardsArgs,
} from './buildFulfillmentCards';

const instance = createInstance();
await instance.init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en }, fr: { translation: fr } },
  interpolation: { escapeValue: false },
});

const fee = (deliveryFee: number, deliveryFeeWaived = false) =>
  ({
    success: true,
    deliveryFee,
    deliveryFeeWaived,
    method: 'flat_fee',
    currency: 'XAF',
  } as ItemDeliveryFeeResponse);

function args(
  overrides: Partial<BuildFulfillmentCardsArgs> = {},
  checkout: Partial<ResolvedCheckoutConfig> = {},
  language = 'en'
): BuildFulfillmentCardsArgs {
  const fulfillment = overrides.fulfillment ?? 'delivery';
  const request = { items: [], fulfillment_method: fulfillment };
  return {
    fulfillment,
    fulfillmentConfirmed: true,
    chooseFulfillment: vi.fn(),
    preflightRequest: request,
    preflightLoading: false,
    addressCheckPending: false,
    preflightResolvedKey: JSON.stringify(request),
    preflightConfig: {
      success: true,
      can_proceed: true,
      blocking_errors: [],
      checkout_method: 'MOBILE_MONEY',
      groups: [],
      cash_at_pickup_eligible: true,
      cash_at_delivery_eligible: true,
      ...checkout,
    } as ResolvedCheckoutConfig,
    pickupCardAddress: 'MM Rail, Second store',
    pickupEnabled: true,
    eatInAvailable: false,
    eatIn: false,
    setEatIn: vi.fn(),
    deliveryOffered: true,
    shippingEnabled: false,
    deliveryAddressId: 'address-1',
    selectedAddress: {
      address_line_1: '3810 Rue Magnan',
      city: "L'Assomption",
    },
    hasSavedAddress: true,
    deliveryFeeState: {
      loading: false,
      error: null,
      data: combineCartDeliveryFees(
        2,
        new Map([
          ['a', fee(500)],
          ['b', fee(750)],
        ])
      ),
    },
    currency: 'XAF',
    formatCatalogMoney: (amount) => amount.toLocaleString('en-US') + ' FCFA',
    isDiaspora: false,
    resolvedIsStripeRail: false,
    deliveryCheckStatus:
      fulfillment === 'delivery' ? 'available' : 'not_delivery',
    lineSubtotal: 5350,
    food: false,
    deliveryWindowLabel: null,
    scheduledOnly: false,
    language,
    t: instance.getFixedT(language) as TFunction,
    ...overrides,
  };
}

const card = (a: BuildFulfillmentCardsArgs, key: string) =>
  buildFulfillmentCards(a).find((c) => c.key === key)!;
const texts = (a: BuildFulfillmentCardsArgs, key: string) =>
  card(a, key).lines.map((l) => l.text);

describe('Shared checkout fulfillment cards', () => {
  it('shows the combined delivery fee of every seller and eligible payment label', () => {
    const delivery = card(args(), 'delivery');
    expect(delivery.price).toBe('+1,250 FCFA');
    expect(delivery.selected).toBe(true);
    expect(delivery.lines.map((l) => l.text)).toContain(
      'Pay on delivery available'
    );
    expect(texts(args(), 'pickup')).not.toContain('Cash at pickup available');
  });

  it('asks for an address and reports fee calculation errors', () => {
    const none = args({
      deliveryAddressId: '',
      selectedAddress: undefined,
      hasSavedAddress: false,
    });
    expect(card(none, 'delivery').price).toBe(
      en.client.placeOrder.fulfillmentCards.feeAfterAddress
    );
    expect(texts(none, 'delivery')).toContain('Choose an address below');
    expect(card(args({ fulfillment: 'pickup' }), 'delivery').price).toBe(
      'Select delivery to see the fee'
    );
    expect(
      card(
        args({
          deliveryFeeState: { loading: false, error: 'failed', data: null },
        }),
        'delivery'
      ).price
    ).toBe('Unable to calculate delivery fee');
    const loading = card(
      args({
        deliveryFeeState: { loading: true, error: null, data: fee(500) },
      }),
      'delivery'
    );
    expect(loading.price).toBe(
      en.client.placeOrder.fulfillmentCards.calculating
    );
    expect(loading.loading).toBe(true);
  });

  it('never treats a missing seller quote as free delivery', () => {
    expect(combineCartDeliveryFees(2, new Map([['a', fee(500)]]))).toBeNull();
    expect(
      combineCartDeliveryFees(
        2,
        new Map([
          ['a', fee(500)],
          ['b', null],
        ])
      )
    ).toBeNull();
    expect(combineCartDeliveryFees(0, new Map())).toBeNull();
    const waived = combineCartDeliveryFees(
      2,
      new Map([
        ['a', fee(0, true)],
        ['b', fee(0, true)],
      ])
    );
    expect(
      card(
        args({
          deliveryFeeState: { loading: false, error: null, data: waived },
        }),
        'delivery'
      ).price
    ).toBe('Delivery fee waived');
  });

  it('hides ineligible or stale payment labels', () => {
    expect(texts(args({ fulfillment: 'pickup' }), 'pickup')).toContain(
      'Cash at pickup available'
    );
    expect(
      texts(
        args({ fulfillment: 'pickup' }, { max_cash_order_amount: 1000 }),
        'pickup'
      )
    ).not.toContain('Cash at pickup available');
    expect(
      texts(
        args({ fulfillment: 'pickup' }, { cash_at_pickup_eligible: false }),
        'pickup'
      )
    ).not.toContain('Cash at pickup available');
    for (const a of [
      args({ resolvedIsStripeRail: true }),
      args({ isDiaspora: true }),
      args({ preflightResolvedKey: 'previous-request' }),
      args({ preflightLoading: true }),
      args({ addressCheckPending: true }),
      args({}, { cash_at_delivery_max_exceeded: true }),
      args({}, { checkout_method: 'STRIPE' }),
    ]) {
      expect(texts(a, 'delivery')).not.toContain('Pay on delivery available');
    }
  });

  it('keeps unavailable delivery selectable so the shopper can change address', () => {
    const a = args(
      { deliveryCheckStatus: 'unavailable' },
      {
        delivery_availability: {
          available: false,
          unavailable_category: 'out_of_range',
        },
      }
    );
    const delivery = card(a, 'delivery');
    expect(delivery.price).toBeUndefined();
    expect(delivery.disabled).not.toBe(true);
    expect(delivery.lines.map((l) => l.text)).toContain(
      'This address is outside the delivery area'
    );
    delivery.onPress();
    expect(a.chooseFulfillment).toHaveBeenCalledWith('delivery');
    expect(
      buildFulfillmentCards(args({ pickupEnabled: false })).map((c) => c.key)
    ).toEqual(['delivery']);
  });

  it('supports restaurant choices and sums shipping across sellers', () => {
    const a = args(
      { fulfillment: 'shipping', eatInAvailable: true, shippingEnabled: true },
      {
        groups: [
          { delivery_fee: 1000 },
          { delivery_fee: 2000 },
        ] as ResolvedCheckoutConfig['groups'],
      }
    );
    expect(buildFulfillmentCards(a).map((c) => c.key)).toEqual([
      'eat-in',
      'take-out',
      'delivery',
      'shipping',
    ]);
    expect(card(a, 'shipping').price).toBe('+3,000 FCFA');
    card(a, 'eat-in').onPress();
    expect(a.chooseFulfillment).toHaveBeenCalledWith('pickup');
    expect(a.setEatIn).toHaveBeenCalledWith(true);

    const mixed = card(args({ shippingDisabled: true }), 'shipping');
    expect(mixed.disabled).toBe(true);
    expect(mixed.lines[0].text).toContain('every item');
  });

  it('renders French copy', () => {
    const a = args({}, {}, 'fr');
    expect(card(a, 'delivery').title).toBe(fr.client.placeOrder.delivery);
    expect(texts(a, 'delivery')).toContain(
      'Paiement à la livraison disponible'
    );
    expect(
      texts(args({ fulfillment: 'pickup' }, {}, 'fr'), 'pickup')
    ).toContain('Espèces au retrait acceptées');
  });
});
