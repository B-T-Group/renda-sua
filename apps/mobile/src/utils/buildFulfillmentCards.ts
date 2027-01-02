import type { TFunction } from 'i18next';
import type { ResolvedCheckoutConfig } from '../types/checkout';
import type { ItemDeliveryFeeResponse } from '../types/placeOrderPricing';
import type {
  FulfillmentCard,
  FulfillmentCardLine,
} from '../components/place-order/PlaceOrderFulfillmentCards';
import type { OrderFulfillment } from '../components/place-order/PlaceOrderFulfillmentChoice';
import type { DeliveryAddressCheckStatus } from './deliveryAddressCheck';
import {
  FULFILLMENT_CARDS_KEY,
  fulfillmentCardPayments,
  fulfillmentCardTiming,
  fulfillmentDeliveryFee,
} from './fulfillmentCards';

export type FulfillmentFee = Pick<
  ItemDeliveryFeeResponse,
  'deliveryFee' | 'deliveryFeeWaived'
>;

/** Combine the existing per-seller delivery quotes without making another request. */
export function combineCartDeliveryFees(
  sellerCount: number,
  byBusiness: Map<string, ItemDeliveryFeeResponse | null>
): FulfillmentFee | null {
  const fees = [...byBusiness.values()];
  if (
    sellerCount === 0 ||
    fees.length !== sellerCount ||
    fees.some(
      (f) =>
        !f || f.deliveryFee == null || !Number.isFinite(Number(f.deliveryFee))
    )
  ) {
    return null;
  }
  return {
    deliveryFee: fees.reduce(
      (sum, f) => sum + (Number(f?.deliveryFee) || 0),
      0
    ),
    deliveryFeeWaived: fees.every((f) => f?.deliveryFeeWaived === true),
  };
}

export interface BuildFulfillmentCardsArgs {
  fulfillment: OrderFulfillment;
  fulfillmentConfirmed: boolean;
  chooseFulfillment: (value: OrderFulfillment) => void;
  preflightRequest: unknown;
  preflightLoading: boolean;
  addressCheckPending: boolean;
  preflightResolvedKey: string | null;
  preflightConfig: ResolvedCheckoutConfig | null;
  pickupCardAddress: string;
  pickupEnabled: boolean;
  eatInAvailable: boolean;
  eatIn: boolean;
  setEatIn: (value: boolean) => void;
  deliveryOffered: boolean;
  shippingEnabled: boolean;
  shippingDisabled?: boolean;
  deliveryAddressId: string | null | undefined;
  selectedAddress?: {
    address_line_1?: string | null;
    city?: string | null;
  } | null;
  hasSavedAddress: boolean;
  deliveryFeeState: {
    loading: boolean;
    error: string | null;
    data: FulfillmentFee | null;
  };
  currency: string;
  formatCatalogMoney: (amount: number, currency: string) => string;
  isDiaspora: boolean;
  resolvedIsStripeRail: boolean;
  deliveryCheckStatus: DeliveryAddressCheckStatus;
  lineSubtotal: number;
  food: boolean;
  deliveryWindowLabel: string | null;
  scheduledOnly: boolean;
  language: string;
  t: TFunction;
}

/** Shared receive-method cards for Buy now and cart checkout. */
export function buildFulfillmentCards({
  fulfillment,
  fulfillmentConfirmed,
  chooseFulfillment,
  preflightRequest,
  preflightLoading,
  addressCheckPending,
  preflightResolvedKey,
  preflightConfig,
  pickupCardAddress,
  pickupEnabled,
  eatInAvailable,
  eatIn,
  setEatIn,
  deliveryOffered,
  shippingEnabled,
  shippingDisabled = false,
  deliveryAddressId,
  selectedAddress,
  hasSavedAddress,
  deliveryFeeState,
  currency,
  formatCatalogMoney,
  isDiaspora,
  resolvedIsStripeRail,
  deliveryCheckStatus,
  lineSubtotal,
  food,
  deliveryWindowLabel,
  scheduledOnly,
  language,
  t,
}: BuildFulfillmentCardsArgs): FulfillmentCard[] {
  const deliveryKnownUnavailable = deliveryCheckStatus === 'unavailable';
  const cardText = (key: string) =>
    String(t(FULFILLMENT_CARDS_KEY + '.' + key));
  const cardConfig =
    preflightRequest &&
    !preflightLoading &&
    !addressCheckPending &&
    preflightResolvedKey === JSON.stringify(preflightRequest)
      ? preflightConfig
      : null;
  const cardDeliveryFee = fulfillmentDeliveryFee({
    selected: fulfillment,
    hasAddress: Boolean(deliveryAddressId),
    savedAddress: hasSavedAddress,
    loading: deliveryFeeState.loading,
    error: deliveryFeeState.error,
    data: deliveryFeeState.data,
    format: (amount) => formatCatalogMoney(amount, currency),
    t,
  });
  const cardPayments = fulfillmentCardPayments({
    selected: fulfillment,
    config: cardConfig,
    isDiaspora: isDiaspora,
    isStripe: resolvedIsStripeRail,
    deliveryStatus: deliveryCheckStatus,
    pickupAmount: lineSubtotal,
  });
  const cardTiming = (method: 'pickup' | 'delivery') =>
    fulfillmentCardTiming({
      method,
      selected: fulfillment,
      config: cardConfig,
      food,
      scheduledLabel: fulfillment === method ? deliveryWindowLabel : null,
      scheduledOnly: method === 'delivery' && scheduledOnly,
      language,
      t,
    });

  const fulfillmentCards: FulfillmentCard[] = [];
  if (eatInAvailable) {
    for (const dineIn of [true, false]) {
      fulfillmentCards.push({
        key: dineIn ? 'eat-in' : 'take-out',
        method: 'pickup',
        icon: dineIn ? 'silverware-fork-knife' : 'shopping-outline',
        title: dineIn
          ? t('orders.eatIn.eatIn', 'Eat in')
          : t('orders.eatIn.takeOut', 'Take out'),
        benefit: cardText(dineIn ? 'eatInBenefit' : 'pickupBenefit'),
        price: cardText('noDeliveryFee'),
        priceIsProminent: true,
        free: true,
        lines: [
          { icon: 'clock-outline', text: cardTiming('pickup') },
          ...(pickupCardAddress
            ? [{ icon: 'map-marker-outline' as const, text: pickupCardAddress }]
            : []),
          ...(cardPayments.cashAtPickup
            ? [
                {
                  icon: 'wallet-outline' as const,
                  text: cardText('cashPickup'),
                  tone: 'payment' as const,
                },
              ]
            : []),
        ],
        selected:
          fulfillmentConfirmed && fulfillment === 'pickup' && eatIn === dineIn,
        onPress: () => {
          chooseFulfillment('pickup');
          setEatIn(dineIn);
        },
      });
    }
  } else if (pickupEnabled) {
    fulfillmentCards.push({
      key: 'pickup',
      method: 'pickup',
      icon: 'store-marker-outline',
      title: t('client.placeOrder.pickup', 'Pick it up'),
      benefit: cardText('pickupBenefit'),
      price: cardText('noDeliveryFee'),
      priceIsProminent: true,
      free: true,
      lines: [
        { icon: 'clock-outline', text: cardTiming('pickup') },
        ...(pickupCardAddress
          ? [{ icon: 'map-marker-outline' as const, text: pickupCardAddress }]
          : []),
        ...(cardPayments.cashAtPickup
          ? [
              {
                icon: 'wallet-outline' as const,
                text: cardText('cashPickup'),
                tone: 'payment' as const,
              },
            ]
          : []),
      ],
      selected: fulfillmentConfirmed && fulfillment === 'pickup',
      onPress: () => chooseFulfillment('pickup'),
    });
  }
  if (deliveryOffered) {
    const deliveryLines: FulfillmentCardLine[] = [];
    if (deliveryKnownUnavailable) {
      const category =
        preflightConfig?.delivery_availability?.unavailable_category;
      deliveryLines.push({
        icon: 'alert-circle-outline',
        text: cardText(
          category === 'out_of_range'
            ? 'outOfRange'
            : category === 'no_agent'
            ? 'noAgent'
            : 'unavailable'
        ),
        tone: 'warning',
      });
    } else {
      deliveryLines.push({
        icon: 'clock-outline',
        text: cardTiming('delivery'),
      });
    }
    const deliveryAddressLine =
      fulfillment === 'delivery' && selectedAddress
        ? [selectedAddress.address_line_1, selectedAddress.city]
            .filter(Boolean)
            .join(', ')
        : cardText('chooseAddress');
    if (deliveryAddressLine) {
      deliveryLines.push({
        icon: 'map-marker-outline',
        text: deliveryAddressLine,
      });
    }
    if (cardPayments.payOnDelivery) {
      deliveryLines.push({
        icon: 'wallet-outline',
        text: cardText('payOnDelivery'),
        tone: 'payment',
      });
    }
    fulfillmentCards.push({
      key: 'delivery',
      method: 'delivery',
      icon: 'truck-delivery-outline',
      title: t('client.placeOrder.delivery', 'Get it delivered'),
      benefit: cardText('deliveryBenefit'),
      // Delivery stays selectable: availability depends on the address, and the
      // shopper must be able to choose or change that address after selecting it.
      price: deliveryKnownUnavailable ? undefined : cardDeliveryFee.text,
      priceIsProminent: cardDeliveryFee.known,
      free:
        cardDeliveryFee.known &&
        Boolean(
          deliveryFeeState.data?.deliveryFeeWaived ||
            Number(deliveryFeeState.data?.deliveryFee) === 0
        ),
      loading:
        fulfillment === 'delivery' &&
        Boolean(deliveryAddressId) &&
        !deliveryKnownUnavailable &&
        cardDeliveryFee.text === cardText('calculating'),
      lines: deliveryLines,
      selected: fulfillmentConfirmed && fulfillment === 'delivery',
      onPress: () => chooseFulfillment('delivery'),
    });
  }
  if (shippingEnabled || shippingDisabled) {
    const shippingGroups = cardConfig?.groups ?? [];
    const shippingFee =
      shippingGroups.length > 1
        ? shippingGroups.every(
            (g) =>
              g.delivery_fee != null && Number.isFinite(Number(g.delivery_fee))
          )
          ? shippingGroups.reduce((sum, g) => sum + Number(g.delivery_fee), 0)
          : null
        : shippingGroups[0]?.delivery_fee;
    const shippingKnown =
      fulfillment === 'shipping' &&
      shippingFee != null &&
      Number.isFinite(Number(shippingFee)) &&
      !preflightLoading;
    fulfillmentCards.push({
      key: 'shipping',
      method: 'shipping',
      icon: 'package-variant-closed',
      title: t('client.placeOrder.shipping', 'Ship to me'),
      benefit: cardText('shippingBenefit'),
      price: shippingKnown
        ? Number(shippingFee) === 0
          ? formatCatalogMoney(0, currency)
          : String(
              t(FULFILLMENT_CARDS_KEY + '.fee', {
                amount: formatCatalogMoney(Number(shippingFee), currency),
              })
            )
        : fulfillment === 'shipping'
        ? !deliveryAddressId
          ? cardText('feeAfterAddress')
          : preflightLoading
          ? cardText('calculating')
          : undefined
        : cardText('feeAfterSelection'),
      priceIsProminent: shippingKnown,
      lines: shippingDisabled
        ? [
            {
              icon: 'alert-circle-outline',
              text: String(
                t(
                  'client.placeOrder.shippingUnavailableMixed',
                  'Shipping is only available when every item in your cart can be shipped.'
                )
              ),
              tone: 'warning',
            },
          ]
        : [],
      selected: fulfillmentConfirmed && fulfillment === 'shipping',
      ...(shippingDisabled ? { disabled: true } : {}),
      onPress: () => chooseFulfillment('shipping'),
    });
  }

  return fulfillmentCards;
}
