import type { DeliveryCoverage } from './checkoutPresentation';

/** Coarse, client-safe reason category sent by checkout preflight. */
export type DeliveryUnavailableCategory = 'out_of_range' | 'no_agent' | 'unavailable';

export interface DeliveryAvailabilityLike {
  available?: boolean;
  unavailable_category?: DeliveryUnavailableCategory | null;
}

export type DeliveryAddressCheckStatus =
  /** Delivery is not the chosen fulfillment. */
  | 'not_delivery'
  /** Delivery chosen, but no address selected yet: nothing has been checked. */
  | 'needs_address'
  /** Address selected, preflight for that address still running. */
  | 'checking'
  /** Delivery possible for the selected address (ASAP or scheduled-only). */
  | 'available'
  /** Delivery not possible for the selected address. */
  | 'unavailable';

/**
 * Delivery is offered as a choice regardless of the address or agent
 * availability: availability is only judged once the shopper picked delivery
 * and an address. `delivery_availability` is null when the server did not
 * evaluate it, which is not treated as unavailable.
 */
export function deliveryAddressCheckStatus(args: {
  isDelivery: boolean;
  addressId: string | null | undefined;
  loading: boolean;
  availability: DeliveryAvailabilityLike | null | undefined;
  coverage: Pick<DeliveryCoverage, 'scheduledOnly'>;
  preflightLoaded: boolean;
}): DeliveryAddressCheckStatus {
  if (!args.isDelivery) return 'not_delivery';
  if (!args.addressId) return 'needs_address';
  if (args.loading || !args.preflightLoaded) return 'checking';
  if (args.availability?.available === false && !args.coverage.scheduledOnly) {
    return 'unavailable';
  }
  return 'available';
}

/** True when Continue / place order must stay blocked for delivery. */
export function deliveryAddressCheckBlocks(status: DeliveryAddressCheckStatus): boolean {
  return status === 'needs_address' || status === 'checking' || status === 'unavailable';
}

export interface DeliveryUnavailableCopy {
  message: string;
  action: 'change_address' | 'pickup' | null;
}

type Translate = (key: string, defaultValue: string) => string;

/**
 * Plain-language reason for an unavailable delivery address. Never shows
 * internal rule ids or raw reason codes.
 */
export function deliveryUnavailableCopy(
  category: DeliveryUnavailableCategory | null | undefined,
  pickupAvailable: boolean,
  t: Translate
): DeliveryUnavailableCopy {
  if (category === 'out_of_range') {
    return {
      message: t(
        'checkout.deliveryAddressCheck.outOfRange',
        'This address is outside the store’s delivery area.'
      ),
      action: 'change_address',
    };
  }
  if (category === 'no_agent') {
    const base = t(
      'checkout.deliveryAddressCheck.noAgent',
      'No delivery agent is available near the store right now.'
    );
    return {
      message: pickupAvailable
        ? `${base} ${t(
            'checkout.deliveryAddressCheck.noAgentPickupHint',
            'You can choose store pickup instead.'
          )}`
        : base,
      action: pickupAvailable ? 'pickup' : null,
    };
  }
  return {
    message: pickupAvailable
      ? t(
          'client.placeOrder.deliveryUnavailablePickup',
          'Delivery is currently unavailable. You can still pick up this order at the store.'
        )
      : t('client.placeOrder.deliveryUnavailable', 'Delivery is currently unavailable.'),
    action: pickupAvailable ? 'pickup' : null,
  };
}
