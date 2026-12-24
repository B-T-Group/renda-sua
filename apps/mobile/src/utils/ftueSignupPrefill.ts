import { STORAGE_KEYS } from '../constants/storageKeys';
import {
  cleanPersonalValue,
  countryForCity,
  personalizeKindFor,
  type PersonalizeIntent,
  type PersonalizeKind,
} from '../constants/ftuePersonalize';
import type { PersonaIntent } from '../constants/onboarding';
import type { SignupWizardValues } from '../components/signup/wizard/types';
import { emptyStoreLocation } from '../components/signup/wizard/types';
import StorageService from '../services/storage/StorageService';

/**
 * What the pre-signup personalise step captured, kept on the device only until signup
 * succeeds. Used to prefill the signup wizard; the user can still edit every field.
 */
export interface FtueSignupPrefill {
  intent: PersonalizeIntent;
  kind: PersonalizeKind;
  value: string;
  savedAt: string;
}

const PERSONA_FOR_INTENT: Record<PersonalizeIntent, SignupWizardValues['personas'][number]> = {
  buy: 'client',
  sell: 'business',
  rent: 'business',
  restaurant: 'business',
  deliver: 'agent',
};

export function buildFtueSignupPrefill(
  intent: PersonaIntent,
  raw: string,
  now: Date = new Date()
): FtueSignupPrefill | null {
  const kind = personalizeKindFor(intent);
  const value = cleanPersonalValue(raw);
  if (!kind || !value) return null;
  return { intent: intent as PersonalizeIntent, kind, value, savedAt: now.toISOString() };
}

function isPrefill(v: unknown): v is FtueSignupPrefill {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.value === 'string' &&
    typeof o.intent === 'string' &&
    personalizeKindFor(o.intent as PersonaIntent) === o.kind
  );
}

export async function saveFtueSignupPrefill(prefill: FtueSignupPrefill | null): Promise<void> {
  if (!prefill) {
    await StorageService.remove(STORAGE_KEYS.ftueSignupPrefill);
    return;
  }
  await StorageService.setObject(STORAGE_KEYS.ftueSignupPrefill, prefill);
}

export async function loadFtueSignupPrefill(): Promise<FtueSignupPrefill | null> {
  try {
    const v = await StorageService.getObject<unknown>(STORAGE_KEYS.ftueSignupPrefill);
    return isPrefill(v) ? { ...v, value: cleanPersonalValue(v.value) } : null;
  } catch {
    return null;
  }
}

export async function clearFtueSignupPrefill(): Promise<void> {
  await StorageService.remove(STORAGE_KEYS.ftueSignupPrefill);
}

/**
 * Put the captured value into the matching signup field, only when that field is still empty
 * and the signup is for the same role. Never overwrites what the user typed.
 *
 * - Sell / Rent out → business name
 * - Agent → first name
 * - Buy (city) → signup has no city field for shoppers, so a known city preselects its
 *   country instead (only when `allowCountry` is true, i.e. no saved draft chose one).
 */
export function applyFtueSignupPrefill(
  values: SignupWizardValues,
  prefill: FtueSignupPrefill | null,
  opts: { allowCountry: boolean; allowedCountries?: readonly string[] }
): SignupWizardValues {
  if (!prefill) return values;
  const value = cleanPersonalValue(prefill.value);
  if (!value) return values;
  const persona = PERSONA_FOR_INTENT[prefill.intent];
  if (!persona) return values;
  if (values.personas.length > 0 && !values.personas.includes(persona)) return values;

  if (prefill.kind === 'storeName') {
    if (values.business.name.trim()) return values;
    return { ...values, business: { ...values.business, name: value } };
  }
  if (prefill.kind === 'firstName') {
    if (values.contact.firstName.trim()) return values;
    return { ...values, contact: { ...values.contact, firstName: value } };
  }
  if (!opts.allowCountry) return values;
  const iso = countryForCity(value);
  if (!iso || iso === values.country) return values;
  if (opts.allowedCountries && !opts.allowedCountries.includes(iso)) return values;
  return {
    ...values,
    country: iso,
    contact: {
      ...values.contact,
      phoneCountry: iso as SignupWizardValues['contact']['phoneCountry'],
      phoneNationalDigits: '',
    },
    storeLocation: emptyStoreLocation(iso),
  };
}
