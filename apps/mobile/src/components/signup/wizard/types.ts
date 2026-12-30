import type { CountryCode } from 'libphonenumber-js';
import type { SignupMainInterest, SignupStartPersona } from '../../../services/publicAuthApi';
import type { DeliveryAddressFormValue } from '../../forms/DeliveryAddressForm';
import type { AgentFocus } from '../../../types/agentFocus';
import {
  resolveNewLocationCommissionPricingMode,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';
import type { OperatingHours } from '../../../utils/operatingHours';
import {
  PRESET_MON_SAT_HOURS,
  type SignupWorkingHoursMode,
} from '../../../utils/locationSetupHelpers';

export type WizardStepId =
  | 'contact'
  | 'personas'
  | 'agentFocus'
  | 'storeLocation'
  | 'restaurant'
  | 'commissionModel'
  | 'workingHours';

export interface SignupContactState {
  firstName: string;
  lastName: string;
  email: string;
  phoneCountry: CountryCode;
  phoneNationalDigits: string;
}

export interface SignupBusinessState {
  name: string;
  mainInterest: SignupMainInterest;
  referralAgentCode: string;
  /** Optional business website. */
  website?: string;
}

export interface SignupWizardValues {
  contact: SignupContactState;
  personas: SignupStartPersona[];
  agentFocus: AgentFocus | '';
  business: SignupBusinessState;
  country: string;
  storeLocation: DeliveryAddressFormValue;
  /** Explicit restaurant choice (null until merchant selects Yes/No or arrives from a restaurant link). */
  isRestaurant: boolean | null;
  /** Commission pricing model for the first business location. */
  commissionPricingMode: CommissionPricingMode;
  /** Selected working-hours preset/custom/skip mode. */
  workingHoursMode: SignupWorkingHoursMode;
  /** Custom working hours when workingHoursMode === 'custom'. */
  operatingHours: OperatingHours;
}

export interface StepContext {
  personas: SignupStartPersona[];
  skipPersonas?: boolean;
  skipRestaurant?: boolean;
}

export interface WizardStepMeta {
  id: WizardStepId;
  labelKey: string;
  labelDefault: string;
  subtitleKey: string;
  subtitleDefault: string;
  isEnabled: (ctx: StepContext) => boolean;
}

export function emptyStoreLocation(country: string): DeliveryAddressFormValue {
  return {
    address_line_1: '',
    address_line_2: '',
    city: '',
    state: '',
    postal_code: '',
    country,
  };
}

export function createDefaultSignupValues(
  defaultCountry: string
): SignupWizardValues {
  const iso = defaultCountry.toUpperCase();
  return {
    contact: {
      firstName: '',
      lastName: '',
      email: '',
      phoneCountry: iso as CountryCode,
      phoneNationalDigits: '',
    },
    personas: [],
    agentFocus: '',
    business: {
      name: '',
      mainInterest: 'sell_items',
      referralAgentCode: '',
      website: '',
    },
    country: iso,
    storeLocation: emptyStoreLocation(iso),
    isRestaurant: null,
    commissionPricingMode: 'included_in_price',
    workingHoursMode: 'mon_sat',
    operatingHours: PRESET_MON_SAT_HOURS,
  };
}

/** Hydrates persisted drafts safely (handles older drafts missing new setup fields). */
export function normalizeSignupWizardValues(
  raw: Partial<SignupWizardValues> | null | undefined,
  defaultCountry: string
): SignupWizardValues {
  const defaults = createDefaultSignupValues(defaultCountry);
  if (!raw) return defaults;
  const validModes: SignupWorkingHoursMode[] = [
    'mon_sat',
    'every_day',
    'custom',
    'skip',
  ];
  const rawMode = raw.workingHoursMode;
  return {
    ...defaults,
    ...raw,
    contact: { ...defaults.contact, ...(raw.contact ?? {}) },
    business: { ...defaults.business, ...(raw.business ?? {}) },
    storeLocation: { ...defaults.storeLocation, ...(raw.storeLocation ?? {}) },
    isRestaurant:
      typeof raw.isRestaurant === 'boolean' ? raw.isRestaurant : null,
    commissionPricingMode: resolveNewLocationCommissionPricingMode(
      raw.commissionPricingMode
    ),
    workingHoursMode:
      rawMode && validModes.includes(rawMode) ? rawMode : 'mon_sat',
    operatingHours: raw.operatingHours ?? PRESET_MON_SAT_HOURS,
  };
}

/** Matches web: agent > business > client. */
export function legacyUserTypeFromPersonas(
  personas: SignupStartPersona[]
): SignupStartPersona {
  const order: SignupStartPersona[] = ['agent', 'business', 'client'];
  for (const p of order) {
    if (personas.includes(p)) return p;
  }
  return personas[0] ?? 'client';
}

export function isStoreLocationComplete(
  v: DeliveryAddressFormValue,
  postalCodeRequired: boolean
): boolean {
  const base = Boolean(
    v.address_line_1.trim() && v.country && v.state && v.city.trim()
  );
  if (!base) return false;
  if (postalCodeRequired && !v.postal_code.trim()) return false;
  return true;
}
