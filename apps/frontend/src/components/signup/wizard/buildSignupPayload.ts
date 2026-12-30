import { resolveOperatingHoursFromChoice } from '../../business/location-setup/locationSetupPresets';
import {
  type CommissionPricingMode,
  resolveNewLocationCommissionPricingMode,
} from '../../../utils/buyerPrice';
import type { OperatingHours } from '../../../utils/operatingHours';
import type { SignupFormValues } from './types';
import { loadPresignup } from '../presignup/presignupStorage';
import { legacyUserTypeFromPersonas } from './types';

export interface SignupStartPayload {
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string;
  personas: Array<'client' | 'agent' | 'business'>;
  user_type_id: 'client' | 'agent' | 'business';
  profile: {
    name?: string;
    main_interest?: 'sell_items' | 'rent_items' | 'both';
    signup_activities?: Array<'store' | 'restaurant' | 'rentals'>;
    vehicle_type_id?: string;
    agent_focus?: 'delivery' | 'commercial' | 'both';
  };
  country: string;
  store_location?: {
    street: string;
    city: string;
    region: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
    is_restaurant?: boolean;
    commission_pricing_mode?: CommissionPricingMode;
    operating_hours?: OperatingHours;
  };
  referral_agent_code?: string;
  /** Optional business website; the backend normalizes it. */
  website?: string;
}

/** Maps RHF values to API DTO; strips inactive sections. */
export function buildSignupPayload(
  values: SignupFormValues
): SignupStartPayload {
  const personas = [...new Set(values.personas)];
  const hasBusiness = personas.includes('business');
  const trimmedReferral = values.business.referralAgentCode.trim();

  const payload: SignupStartPayload = {
    first_name: values.contact.firstName.trim(),
    last_name: values.contact.lastName.trim(),
    email: values.contact.email.trim(),
    phone_number: values.contact.phone.trim(),
    personas,
    user_type_id: legacyUserTypeFromPersonas(personas),
    profile: {
      name: hasBusiness ? values.business.name.trim() : undefined,
      main_interest: hasBusiness ? values.business.mainInterest : undefined,
      ...(hasBusiness && (loadPresignup()?.activities.length ?? 0) > 0
        ? { signup_activities: loadPresignup()?.activities }
        : {}),
      vehicle_type_id: personas.includes('agent') ? 'other' : undefined,
      agent_focus: personas.includes('agent')
        ? values.agentFocus || 'both'
        : undefined,
    },
    country: values.country.trim().toUpperCase(),
  };

  if (hasBusiness) {
    const operatingHours = resolveOperatingHoursFromChoice(
      values.workingHoursChoice ?? 'mon_sat',
      values.customOperatingHours
    );
    payload.store_location = {
      street: values.storeLocation.street.trim(),
      city: values.storeLocation.city.trim(),
      region: values.storeLocation.region.trim(),
      postal_code: values.storeLocation.postalCode.trim() || undefined,
      latitude: values.storeLocation.latitude,
      longitude: values.storeLocation.longitude,
      ...(typeof values.isRestaurant === 'boolean'
        ? { is_restaurant: values.isRestaurant }
        : {}),
      commission_pricing_mode: resolveNewLocationCommissionPricingMode(
        values.commissionPricingMode
      ),
      ...(operatingHours ? { operating_hours: operatingHours } : {}),
    };
  }

  if (trimmedReferral) {
    payload.referral_agent_code = trimmedReferral.toUpperCase();
  }

  return payload;
}
