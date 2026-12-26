import { HttpException, HttpStatus } from '@nestjs/common';
import {
  COMMISSION_PRICING_MODES,
  type CommissionPricingMode,
} from '../order-pricing/order-pricing.util';
import {
  type OperatingHours,
  parseAndValidateOperatingHours,
} from './operating-hours.util';

export interface BusinessLocationSetupInput {
  is_restaurant?: unknown;
  commission_pricing_mode?: unknown;
  operating_hours?: unknown;
}

export interface ValidatedBusinessLocationSetup {
  is_restaurant?: boolean;
  commission_pricing_mode?: CommissionPricingMode;
  operating_hours?: OperatingHours;
  hours_confirmed?: true;
}

export function hasBusinessLocationSetup(
  setup: ValidatedBusinessLocationSetup | undefined
): boolean {
  if (!setup) return false;
  return (
    setup.is_restaurant !== undefined ||
    setup.commission_pricing_mode !== undefined ||
    setup.operating_hours !== undefined
  );
}

/**
 * Validates optional onboarding / location-creation setup fields
 * (`is_restaurant`, `commission_pricing_mode`, `operating_hours`).
 * Throws HTTP 400 on any invalid value so callers can fail fast before creating
 * addresses or business rows.
 *
 * When valid `operating_hours` is provided, `hours_confirmed` is set to `true`;
 * when omitted, `hours_confirmed` is omitted so the DB default (`false`) applies.
 */
export function validateBusinessLocationSetup(
  input: BusinessLocationSetupInput
): ValidatedBusinessLocationSetup {
  const out: ValidatedBusinessLocationSetup = {};

  if (input.is_restaurant !== undefined) {
    if (typeof input.is_restaurant !== 'boolean') {
      throw new HttpException(
        { success: false, error: 'is_restaurant must be a boolean' },
        HttpStatus.BAD_REQUEST
      );
    }
    out.is_restaurant = input.is_restaurant;
  }

  if (input.commission_pricing_mode !== undefined) {
    if (
      typeof input.commission_pricing_mode !== 'string' ||
      !(COMMISSION_PRICING_MODES as readonly string[]).includes(
        input.commission_pricing_mode
      )
    ) {
      throw new HttpException(
        {
          success: false,
          error: `commission_pricing_mode must be one of: ${COMMISSION_PRICING_MODES.join(', ')}`,
        },
        HttpStatus.BAD_REQUEST
      );
    }
    out.commission_pricing_mode =
      input.commission_pricing_mode as CommissionPricingMode;
  }

  if (input.operating_hours !== undefined) {
    const parsed = parseAndValidateOperatingHours(input.operating_hours, {
      requireOpenDay: out.is_restaurant === true,
    });
    if (!parsed.ok) {
      throw new HttpException(
        { success: false, error: parsed.error },
        HttpStatus.BAD_REQUEST
      );
    }
    out.operating_hours = parsed.value;
    out.hours_confirmed = true;
  }

  return out;
}
