import type { AddPersonaBody } from '../services/agentApi';
import {
  resolveNewLocationCommissionPricingMode,
  type CommissionPricingMode,
} from './buyerPrice';
import type { OperatingHours } from './operatingHours';
import {
  resolveWorkingHoursPayload,
  type SignupWorkingHoursMode,
} from './locationSetupHelpers';

export interface BuildEnrollBusinessPersonaPayloadInput {
  businessName: string;
  mainInterest: 'sell_items' | 'rent_items' | 'both';
  referralAgentCode?: string;
  isRestaurant: boolean;
  commissionPricingMode: CommissionPricingMode;
  workingHoursMode: SignupWorkingHoursMode;
  customHours: OperatingHours;
  skipWorkingHours?: boolean;
}

export function buildEnrollBusinessPersonaPayload({
  businessName,
  mainInterest,
  referralAgentCode,
  isRestaurant,
  commissionPricingMode,
  workingHoursMode,
  customHours,
  skipWorkingHours = false,
}: BuildEnrollBusinessPersonaPayloadInput): AddPersonaBody {
  const trimmedReferral = (referralAgentCode ?? '').trim();
  const operatingHours = skipWorkingHours
    ? undefined
    : resolveWorkingHoursPayload(workingHoursMode, customHours);

  return {
    name: businessName.trim(),
    main_interest: mainInterest,
    ...(trimmedReferral
      ? { referral_agent_code: trimmedReferral.toUpperCase() }
      : {}),
    is_restaurant: isRestaurant,
    commission_pricing_mode: resolveNewLocationCommissionPricingMode(
      commissionPricingMode
    ),
    ...(operatingHours ? { operating_hours: operatingHours } : {}),
  };
}
