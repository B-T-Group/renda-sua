import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import i18n from '@/i18n';
import type { TFunction } from 'i18next';
import { ThemeProvider } from '../../contexts/ThemeContext';
import type { ResolvedCheckoutConfig } from '../../types/checkout';
import type { ItemDeliveryFeeResponse } from '../../types/placeOrderPricing';
import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';
import {
  buildFulfillmentCards,
  combineCartDeliveryFees,
  type BuildFulfillmentCardsArgs,
} from '../../utils/buildFulfillmentCards';
import { PlaceOrderFulfillmentCards } from './PlaceOrderFulfillmentCards';

const instance = { getFixedT: (lng: string) => i18n.getFixedT(lng) };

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
    chooseFulfillment: jest.fn(),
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
    setEatIn: jest.fn(),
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
    t: instance.getFixedT(language) as unknown as TFunction,
    ...overrides,
  };
}

describe('Cart checkout fulfillment cards', () => {
  const initialLanguage = i18n.language;
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage(initialLanguage);
    });
  });

  it.each(['en', 'fr'])(
    'renders combined cart delivery and payment availability in %s',
    async (lang) => {
      await act(async () => {
        await i18n.changeLanguage(lang);
      });
      const dict = (lang === 'fr' ? fr : en).client.placeOrder.fulfillmentCards;
      const a = args({}, {}, lang);
      const view = await renderWithProviders(
        <ThemeProvider>
          <PlaceOrderFulfillmentCards cards={buildFulfillmentCards(a)} />
        </ThemeProvider>
      );
      expect(screen.getByText(dict.title)).toBeTruthy();
      expect(screen.getByText('+1,250 FCFA')).toBeTruthy();
      expect(screen.getByText(dict.payOnDelivery)).toBeTruthy();
      expect(screen.queryByText(dict.cashPickup)).toBeNull();
      await act(async () => {
        fireEvent.press(screen.getByTestId('fulfillment-card-pickup'));
      });
      expect(a.chooseFulfillment).toHaveBeenCalledWith('pickup');

      const pickup = args({ fulfillment: 'pickup' }, {}, lang);
      await view.rerender(
        <ThemeProvider>
          <PlaceOrderFulfillmentCards cards={buildFulfillmentCards(pickup)} />
        </ThemeProvider>
      );
      expect(screen.getByText(dict.cashPickup)).toBeTruthy();
      expect(screen.queryByText(dict.payOnDelivery)).toBeNull();
      expect(screen.getByText(dict.feeAfterSelect)).toBeTruthy();

      const noAddress = args(
        {
          deliveryAddressId: '',
          selectedAddress: undefined,
          hasSavedAddress: false,
          deliveryCheckStatus: 'needs_address',
        },
        {},
        lang
      );
      await view.rerender(
        <ThemeProvider>
          <PlaceOrderFulfillmentCards
            cards={buildFulfillmentCards(noAddress)}
          />
        </ThemeProvider>
      );
      expect(screen.getByText(dict.feeAfterAddress)).toBeTruthy();
      expect(screen.queryByText(dict.payOnDelivery)).toBeNull();
    }
  );
});
