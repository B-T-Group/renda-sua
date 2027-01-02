import type { TFunction } from 'i18next';
import type { CheckoutPreflightResult } from '../hooks/useCheckoutPreflight';
import type { DeliveryFeeResponse } from '../hooks/useDeliveryFee';
import { CASH_PICKUP_BLOCKER_CODES } from './cashAtPickup';

export const FULFILLMENT_CARDS_KEY = 'checkout.fulfillmentCards';
const K = FULFILLMENT_CARDS_KEY;
type Method = 'pickup' | 'delivery';

function frenchClock(d: Date): string {
  const minutes = d.getMinutes();
  return (
    d.getHours() +
    '\u00a0h' +
    (minutes === 0 ? '' : '\u00a0' + String(minutes).padStart(2, '0'))
  );
}

function clock(iso: string, language?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (language?.toLowerCase().startsWith('fr')) {
    return (
      d.toLocaleDateString('fr-FR', { weekday: 'short' }) + ' ' + frenchClock(d)
    );
  }
  return d.toLocaleString(language ? 'en-US' : undefined, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatFulfillmentEta(
  readyAt?: string | null,
  fulfillBy?: string | null,
  language?: string
): string | null {
  if (!readyAt && !fulfillBy) return null;
  const ready = readyAt ? clock(readyAt, language) : '';
  let fulfill = fulfillBy ? clock(fulfillBy, language) : '';
  if (ready && fulfill && ready !== fulfill) {
    if (readyAt && fulfillBy && language?.toLowerCase().startsWith('fr')) {
      const start = new Date(readyAt);
      const end = new Date(fulfillBy);
      if (start.toDateString() === end.toDateString())
        fulfill = frenchClock(end);
    }
    return ready + '–' + fulfill;
  }
  return ready || fulfill || null;
}

export function formatFulfillmentWindow(
  date: string,
  start: string | null | undefined,
  end: string | null | undefined,
  language?: string
): string | null {
  const d = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(date) ? date + 'T12:00:00Z' : date
  );
  if (Number.isNaN(d.getTime())) return null;
  const day = d.toLocaleDateString(
    language?.toLowerCase().startsWith('fr') ? 'fr-FR' : 'en-US',
    { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }
  );
  const range = start && end ? start.slice(0, 5) + ' – ' + end.slice(0, 5) : '';
  return range ? day + ' · ' + range : day;
}

export function fulfillmentCardTiming(args: {
  method: Method;
  selected: Method;
  config: CheckoutPreflightResult | null;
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
  const fallback = tr(pickup ? 'nowPickup' : 'nowDelivery');
  if (config.schedule_allowed === false || food) return fallback;
  const eta = formatFulfillmentEta(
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
  data: Pick<DeliveryFeeResponse, 'deliveryFee' | 'deliveryFeeWaived'> | null;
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
  config: CheckoutPreflightResult | null;
  isStripe: boolean;
  deliveryAvailable: boolean;
  pickupAmount: number;
}): { cashAtPickup: boolean; payOnDelivery: boolean } {
  const { selected, config, isStripe, deliveryAvailable, pickupAmount } = args;
  if (!config || config.diaspora?.is_diaspora === true)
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
      CASH_PICKUP_BLOCKER_CODES.has(b.code)
    );
  const payOnDelivery =
    selected === 'delivery' &&
    deliveryAvailable &&
    !isStripe &&
    config.checkout_method === 'MOBILE_MONEY' &&
    config.cash_at_delivery_eligible === true &&
    config.cash_at_delivery_max_exceeded !== true;
  return { cashAtPickup, payOnDelivery };
}
