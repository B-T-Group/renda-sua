import type { BusinessLocation } from '../../../hooks/useBusinessLocations';
import type { ServiceHoursValue } from '../../admin/ServiceHoursEditor';
import {
  type CommissionPricingMode,
  normalizeCommissionPricingMode,
} from '../../../utils/buyerPrice';
import {
  editorHoursAreValid,
  editorValueToOperatingHours,
  isAllDaysClosed,
  type OperatingHours,
  operatingHoursToEditorValue,
} from '../../../utils/operatingHours';
import { resolveCurrencyForCountry } from '../../../utils/resolveCurrencyForCountry';

export type WorkingHoursChoice =
  | 'same_as_primary'
  | 'mon_sat'
  | 'every_day'
  | 'custom'
  | 'skip';

/** Mon–Sat 08:00–19:00, Sun closed. */
export const WORKING_HOURS_PRESET_MON_SAT: OperatingHours = {
  monday: { open: '08:00', close: '19:00' },
  tuesday: { open: '08:00', close: '19:00' },
  wednesday: { open: '08:00', close: '19:00' },
  thursday: { open: '08:00', close: '19:00' },
  friday: { open: '08:00', close: '19:00' },
  saturday: { open: '08:00', close: '19:00' },
  sunday: { closed: true },
};

/** Every day 09:00–21:00. */
export const WORKING_HOURS_PRESET_EVERY_DAY: OperatingHours = {
  monday: { open: '09:00', close: '21:00' },
  tuesday: { open: '09:00', close: '21:00' },
  wednesday: { open: '09:00', close: '21:00' },
  thursday: { open: '09:00', close: '21:00' },
  friday: { open: '09:00', close: '21:00' },
  saturday: { open: '09:00', close: '21:00' },
  sunday: { open: '09:00', close: '21:00' },
};

export function createDefaultCustomHoursValue(): ServiceHoursValue {
  return operatingHoursToEditorValue(WORKING_HOURS_PRESET_MON_SAT);
}

export function resolveOperatingHoursFromChoice(
  choice: WorkingHoursChoice,
  customValue?: ServiceHoursValue | null,
  primaryConfirmedHours?: OperatingHours | null
): OperatingHours | undefined {
  if (choice === 'skip') return undefined;
  if (choice === 'same_as_primary') {
    return primaryConfirmedHours ?? WORKING_HOURS_PRESET_MON_SAT;
  }
  if (choice === 'mon_sat') return WORKING_HOURS_PRESET_MON_SAT;
  if (choice === 'every_day') return WORKING_HOURS_PRESET_EVERY_DAY;
  return editorValueToOperatingHours(
    customValue ?? createDefaultCustomHoursValue()
  );
}

export function validateWorkingHoursSelection(
  choice: WorkingHoursChoice,
  customValue: ServiceHoursValue,
  isRestaurant: boolean
): 'invalid_range' | 'all_closed' | null {
  if (choice !== 'custom') return null;
  if (!editorHoursAreValid(customValue)) return 'invalid_range';
  if (isRestaurant && isAllDaysClosed(editorValueToOperatingHours(customValue))) {
    return 'all_closed';
  }
  return null;
}

export function examplePriceForMarket(
  countryCode?: string | null,
  currencyOverride?: string | null
): { currency: string; samplePrice: number } {
  const currency = (
    currencyOverride?.trim() ||
    resolveCurrencyForCountry(countryCode, [])
  ).toUpperCase();
  if (currency === 'XAF' || currency === 'XOF' || currency === 'CDF') {
    return { currency, samplePrice: 10000 };
  }
  if (currency === 'PHP') {
    return { currency, samplePrice: 1000 };
  }
  return { currency, samplePrice: 20 };
}

export interface PrimaryLocationPrefill {
  primaryLocation: BusinessLocation | null;
  commissionPricingMode: CommissionPricingMode;
  hasPrimaryMode: boolean;
  confirmedPrimaryHours: OperatingHours | null;
}

export function getPrimaryLocationPrefill(
  locations: BusinessLocation[] | undefined | null
): PrimaryLocationPrefill {
  if (!locations || locations.length === 0) {
    return {
      primaryLocation: null,
      commissionPricingMode: 'included_in_price',
      hasPrimaryMode: false,
      confirmedPrimaryHours: null,
    };
  }
  const primary = locations.find((l) => l.is_primary) ?? locations[0] ?? null;
  const confirmedPrimaryHours =
    primary && primary.hours_confirmed === true && primary.operating_hours
      ? primary.operating_hours
      : null;

  return {
    primaryLocation: primary,
    commissionPricingMode: normalizeCommissionPricingMode(
      primary?.commission_pricing_mode
    ),
    hasPrimaryMode: Boolean(primary),
    confirmedPrimaryHours,
  };
}
