import type {
  CreateBusinessLocationPayload,
  UpdateBusinessLocationPayload,
} from '../types/business/locations';
import type { CommissionPricingMode } from './buyerPrice';
import type { OperatingHours } from './operatingHours';

export interface CreateLocationPayloadInput {
  name: string;
  isStripeRail: boolean;
  phone: string;
  mobilePaymentPhoneId: string | null;
  addressForm: {
    address_line_1: string;
    address_line_2?: string;
    city: string;
    state: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
  };
  isRestaurant?: boolean;
  commissionPricingMode?: CommissionPricingMode;
  operatingHours?: OperatingHours;
}

/**
 * Stripe accounts must omit auto_withdraw_commissions so the server applies its
 * Stripe default; Mobile Money locations opt into automatic payout on creation.
 */
export function createLocationPayload({
  name,
  isStripeRail,
  phone,
  mobilePaymentPhoneId,
  addressForm,
  isRestaurant,
  commissionPricingMode,
  operatingHours,
}: CreateLocationPayloadInput): CreateBusinessLocationPayload {
  return {
    name: name.trim(),
    ...(isStripeRail
      ? { phone: phone.trim() || undefined }
      : {
          mobile_payment_phone_id: mobilePaymentPhoneId,
          auto_withdraw_commissions: true,
        }),
    ...(typeof isRestaurant === 'boolean' ? { is_restaurant: isRestaurant } : {}),
    ...(commissionPricingMode
      ? { commission_pricing_mode: commissionPricingMode }
      : {}),
    ...(operatingHours ? { operating_hours: operatingHours } : {}),
    address: {
      address_line_1: addressForm.address_line_1.trim(),
      address_line_2: addressForm.address_line_2?.trim() || undefined,
      city: addressForm.city.trim(),
      state: addressForm.state,
      postal_code: addressForm.postal_code?.trim() || undefined,
      latitude: addressForm.latitude,
      longitude: addressForm.longitude,
    },
  };
}

export interface BasicsLocationPatchInput {
  name: string;
  email: string;
  logoUrl: string;
  isStripeRail: boolean;
  phone: string;
}

/** Name, email, logo, and (for Stripe) phone — never alters auto_withdraw_commissions. */
export function basicsLocationPatch({
  name,
  email,
  logoUrl,
  isStripeRail,
  phone,
}: BasicsLocationPatchInput): UpdateBusinessLocationPayload {
  return {
    name: name.trim(),
    email: email.trim() || undefined,
    logo_url: logoUrl.trim() ? logoUrl.trim() : null,
    ...(isStripeRail ? { phone: phone.trim() || undefined } : {}),
  };
}
