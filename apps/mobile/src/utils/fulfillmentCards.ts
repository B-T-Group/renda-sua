import type { TFunction } from 'i18next';
import type { ResolvedCheckoutConfig } from '../types/checkout';
import type { ItemDeliveryFeeResponse } from '../types/placeOrderPricing';
import type { DeliveryAddressCheckStatus } from './deliveryAddressCheck';
import { isCashAtPickupBlockerCode } from './cashAtPickup';
import { formatCheckoutEtaRange } from './deliveryWindowUtils';

type Method = 'pickup' | 'delivery' | 'shipping';

export const FULFILLMENT_CARDS_KEY = 'client.placeOrder.fulfillmentCards';
const K = FULFILLMENT_CARDS_KEY;

export function fulfillmentCardTiming(args: {
  method: 'pickup' | 'delivery';
  selected: Method;
  config: ResolvedCheckoutConfig | null;
  food: boolean;
  scheduledLabel?: string | null;
  scheduledOnly?: boolean;
  language?: string;
  t: TFunction;
}): string {
  const {
    method,
    selected,
    config,
    food,
    scheduledLabel,
    scheduledOnly,
    language,
    t,
  } = args;
  const tr = (key: string, options: Record<string, unknown> = {}) =>
    String(t(K + '.' + key, options));
  const pickup = method === 'pickup';
  if (selected !== method)
    return tr(pickup ? 'pickupTimeAfterSelect' : 'deliveryTimeAfterSelect');
  if (scheduledLabel) return tr('scheduled', { time: scheduledLabel });
  if (!config) return tr(pickup ? 'choosePickupTime' : 'chooseDeliveryTime');
  if (
    scheduledOnly ||
    (config.schedule_allowed !== false && config.schedule_required)
  ) {
    return tr(pickup ? 'choosePickupTime' : 'chooseDeliveryTime');
  }
  const fallback = String(
    t(
      pickup
        ? 'client.placeOrder.deliveryWindow.nowChoicePickupHint'
        : 'client.placeOrder.deliveryWindow.nowChoiceDeliveryHint'
    )
  );
  // Same timing rules as the Now / Later section below.
  if (config.schedule_allowed === false || food) return fallback;
  const eta = formatCheckoutEtaRange(
    config.estimated_ready_at,
    config.estimated_fulfill_by,
    language
  );
  return eta ? tr(pickup ? 'ready' : 'arrives', { eta }) : fallback;
}

export function fulfillmentDeliveryFee(args: {
  selected: Method;
  hasAddress: boolean;
  savedAddress: boolean;
  loading: boolean;
  error: string | null;
  data: Pick<ItemDeliveryFeeResponse, 'deliveryFee' | 'deliveryFeeWaived'> | null;
  format: (amount: number) => string;
  t: TFunction;
}): { text: string; known: boolean } {
  const {
    selected,
    hasAddress,
    savedAddress,
    loading,
    error,
    data,
    format,
    t,
  } = args;
  const tr = (key: string, options: Record<string, unknown> = {}) =>
    String(t(K + '.' + key, options));
  if (selected !== 'delivery') {
    return {
      text: tr(savedAddress ? 'feeAfterSelect' : 'feeAfterAddress'),
      known: false,
    };
  }
  if (!hasAddress) return { text: tr('feeAfterAddress'), known: false };
  if (loading) return { text: tr('calculating'), known: false };
  if (error) return { text: tr('feeError'), known: false };
  if (
    !data ||
    data.deliveryFee == null ||
    !Number.isFinite(Number(data.deliveryFee))
  ) {
    return { text: tr('calculating'), known: false };
  }
  if (data.deliveryFeeWaived) return { text: tr('waived'), known: true };
  const fee = Number(data.deliveryFee);
  if (fee === 0) return { text: tr('freeDelivery'), known: true };
  return { text: tr('fee', { amount: format(fee) }), known: true };
}

export function fulfillmentCardPayments(args: {
  selected: Method;
  config: ResolvedCheckoutConfig | null;
  isDiaspora: boolean;
  isStripe: boolean;
  deliveryStatus: DeliveryAddressCheckStatus;
  pickupAmount: number;
}): { cashAtPickup: boolean; payOnDelivery: boolean } {
  const {
    selected,
    config,
    isDiaspora,
    isStripe,
    deliveryStatus,
    pickupAmount,
  } = args;
  if (!config || isDiaspora)
    return { cashAtPickup: false, payOnDelivery: false };
  const max = config.max_cash_order_amount;
  const overPickupLimit = max != null && max > 0 && pickupAmount > max;
  const cashAtPickup =
    selected === 'pickup' &&
    (config.cash_at_pickup_eligible === true ||
      config.cash_only_market === true) &&
    !overPickupLimit &&
    config.cash_at_pickup_standing?.eligible !== false &&
    config.cash_at_pickup_standing?.disabled !== true &&
    !(config.blocking_errors ?? []).some((b) =>
      isCashAtPickupBlockerCode(b.code)
    );
  const payOnDelivery =
    selected === 'delivery' &&
    deliveryStatus === 'available' &&
    !isStripe &&
    config.checkout_method === 'MOBILE_MONEY' &&
    config.cash_at_delivery_eligible === true &&
    config.cash_at_delivery_max_exceeded !== true;
  return { cashAtPickup, payOnDelivery };
}
