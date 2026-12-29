import type { BusinessLocation } from '../types/business/locations';
import {
  currencyMinorFactor,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from './buyerPrice';
import {
  isAllDaysClosed,
  type OperatingHours,
} from './operatingHours';

export type WorkingHoursSelectionMode =
  | 'primary'
  | 'mon_sat'
  | 'every_day'
  | 'custom'
  | 'skip';

export type SignupWorkingHoursMode = Exclude<WorkingHoursSelectionMode, 'primary'>;

/** Mon–Sat 08:00–19:00, Sun closed. */
export const PRESET_MON_SAT_HOURS: OperatingHours = {
  monday: { open: '08:00', close: '19:00' },
  tuesday: { open: '08:00', close: '19:00' },
  wednesday: { open: '08:00', close: '19:00' },
  thursday: { open: '08:00', close: '19:00' },
  friday: { open: '08:00', close: '19:00' },
  saturday: { open: '08:00', close: '19:00' },
  sunday: { closed: true },
};

/** Every day 09:00–21:00. */
export const PRESET_EVERY_DAY_HOURS: OperatingHours = {
  monday: { open: '09:00', close: '21:00' },
  tuesday: { open: '09:00', close: '21:00' },
  wednesday: { open: '09:00', close: '21:00' },
  thursday: { open: '09:00', close: '21:00' },
  friday: { open: '09:00', close: '21:00' },
  saturday: { open: '09:00', close: '21:00' },
  sunday: { open: '09:00', close: '21:00' },
};

const COUNTRY_TO_CURRENCY: Record<string, string> = {
  CM: 'XAF',
  GA: 'XAF',
  CG: 'XAF',
  TG: 'XOF',
  BJ: 'XOF',
  CI: 'XOF',
  CD: 'CDF',
  CA: 'CAD',
  US: 'USD',
  PH: 'PHP',
};

export function currencyForCountryCode(
  countryCode?: string | null,
  preferredCurrency?: string | null
): string {
  const pref = String(preferredCurrency ?? '').trim().toUpperCase();
  if (pref) return pref;
  const iso = String(countryCode ?? '').trim().toUpperCase();
  return COUNTRY_TO_CURRENCY[iso] ?? 'XAF';
}

export function samplePriceForCurrency(currency?: string | null): number {
  return currencyMinorFactor(currency) === 1 ? 10000 : 20;
}

export function resolveWorkingHoursPayload(
  mode: WorkingHoursSelectionMode,
  customHours: OperatingHours,
  primaryConfirmedHours?: OperatingHours | null
): OperatingHours | undefined {
  if (mode === 'skip') return undefined;
  if (mode === 'mon_sat') return PRESET_MON_SAT_HOURS;
  if (mode === 'every_day') return PRESET_EVERY_DAY_HOURS;
  if (mode === 'primary') {
    return primaryConfirmedHours ?? PRESET_MON_SAT_HOURS;
  }
  return customHours;
}

export function canSubmitWorkingHours(
  mode: WorkingHoursSelectionMode,
  customHours: OperatingHours,
  primaryConfirmedHours: OperatingHours | null | undefined,
  isRestaurant: boolean
): boolean {
  if (mode === 'skip') return true;
  if (!isRestaurant) return true;
  const resolved = resolveWorkingHoursPayload(
    mode,
    customHours,
    primaryConfirmedHours
  );
  return !isAllDaysClosed(resolved);
}

export interface PrimaryLocationSetupPrefill {
  primaryLocationName: string | null;
  commissionPricingMode: CommissionPricingMode;
  hasPrimaryLocation: boolean;
  /** Non-null ONLY when the primary location has hours_confirmed === true. */
  primaryConfirmedHours: OperatingHours | null;
}

export function getPrimaryLocationSetupPrefill(
  locations: BusinessLocation[]
): PrimaryLocationSetupPrefill {
  const primary = locations.find((l) => l.is_primary) ?? locations[0] ?? null;
  if (!primary) {
    return {
      primaryLocationName: null,
      commissionPricingMode: 'included_in_price',
      hasPrimaryLocation: false,
      primaryConfirmedHours: null,
    };
  }
  const hasConfirmedHours =
    primary.hours_confirmed === true &&
    Boolean(primary.operating_hours) &&
    !isAllDaysClosed(primary.operating_hours);

  return {
    primaryLocationName: primary.name?.trim() || null,
    commissionPricingMode: normalizeCommissionPricingMode(
      primary.commission_pricing_mode
    ),
    hasPrimaryLocation: true,
    primaryConfirmedHours: hasConfirmedHours
      ? (primary.operating_hours ?? null)
      : null,
  };
}
