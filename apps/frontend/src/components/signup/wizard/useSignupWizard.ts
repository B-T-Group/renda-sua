import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  useForm,
  useWatch,
  type Resolver,
  type UseFormReturn,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createDefaultCustomHoursValue,
  validateWorkingHoursSelection,
} from '../../business/location-setup/locationSetupPresets';
import { resolveNewLocationCommissionPricingMode } from '../../../utils/buyerPrice';
import { buildSignupSchema } from '../schemas/signupSchema';
import { buildWizardSteps, type WizardStepDefinition } from './stepRegistry';
import {
  DEFAULT_SIGNUP_VALUES,
  isRestaurantFromIntent,
  mainInterestFromIntent,
  parseSignupIntent,
  personasFromIntent,
  type CountryOnboardingUi,
  type SignupFormValues,
  type SignupIntent,
  type WizardStepId,
} from './types';
import { loadSignupDraft, useSignupDraft } from './useSignupDraft';
import { useMarket } from '../../../contexts/MarketContext';
import { resolveTypedStoreAddress } from '../../../utils/resolveTypedStoreAddress';
import {
  loadPresignup,
  mainInterestForActivities,
  restaurantAnswerForActivities,
} from '../presignup/presignupStorage';

function isValidEmailFormat(email: string): boolean {
  const s = email.trim();
  if (!s) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(s);
}

const VALID_STEP_IDS: ReadonlySet<string> = new Set<WizardStepId>([
  'contact',
  'personas',
  'agentFocus',
  'storeLocation',
  'restaurant',
  'commissionModel',
  'workingHours',
]);

const VALID_HOURS_CHOICES = new Set(['mon_sat', 'every_day', 'custom', 'skip']);

export function resolveRestoredIsRestaurant(
  draftIsRestaurant: unknown,
  signupIntent: SignupIntent | null
): boolean | null {
  if (typeof draftIsRestaurant === 'boolean') {
    return draftIsRestaurant;
  }
  return isRestaurantFromIntent(signupIntent) ? true : null;
}

export interface UseSignupWizardOptions {
  intentParam: string | null;
  countries: CountryOnboardingUi[];
}

export interface UseSignupWizardResult {
  form: UseFormReturn<SignupFormValues>;
  steps: WizardStepDefinition[];
  activeStepId: WizardStepId;
  activeStep: WizardStepDefinition;
  activeIndex: number;
  isFirst: boolean;
  isLast: boolean;
  signupIntent: SignupIntent | null;
  postalCodeRequired: boolean;
  goNext: () => Promise<boolean>;
  goBack: () => void;
  setActiveStepId: (id: WizardStepId) => void;
  selectedCountryConfig: CountryOnboardingUi | null;
}

export function useSignupWizard({
  intentParam,
  countries,
}: UseSignupWizardOptions): UseSignupWizardResult {
  const signupIntent = useMemo(
    () => parseSignupIntent(intentParam),
    [intentParam]
  );

  const draft = useMemo(() => loadSignupDraft(), []);
  const presignup = useMemo(() => loadPresignup(), []);

  const defaultValues = useMemo((): SignupFormValues => {
    if (draft?.values) {
      const draftChoice = draft.values.workingHoursChoice;
      return {
        ...DEFAULT_SIGNUP_VALUES,
        ...draft.values,
        contact: {
          ...DEFAULT_SIGNUP_VALUES.contact,
          ...draft.values.contact,
        },
        business: {
          ...DEFAULT_SIGNUP_VALUES.business,
          ...draft.values.business,
          mainInterest:
            signupIntent === 'business_rent'
              ? 'rent_items'
              : signupIntent === 'business_restaurant'
                ? 'sell_items'
                : draft.values.business?.mainInterest || 'sell_items',
        },
        storeLocation: {
          ...DEFAULT_SIGNUP_VALUES.storeLocation,
          ...draft.values.storeLocation,
        },
        isRestaurant: resolveRestoredIsRestaurant(
          draft.values.isRestaurant,
          signupIntent
        ),
        commissionPricingMode: resolveNewLocationCommissionPricingMode(
          draft.values.commissionPricingMode
        ),
        workingHoursChoice:
          typeof draftChoice === 'string' && VALID_HOURS_CHOICES.has(draftChoice)
            ? (draftChoice as SignupFormValues['workingHoursChoice'])
            : DEFAULT_SIGNUP_VALUES.workingHoursChoice,
        customOperatingHours:
          draft.values.customOperatingHours ?? createDefaultCustomHoursValue(),
        otpChannel:
          draft.values.otpChannel === 'sms' || draft.values.otpChannel === 'email'
            ? draft.values.otpChannel
            : DEFAULT_SIGNUP_VALUES.otpChannel,
      };
    }
    return {
      ...DEFAULT_SIGNUP_VALUES,
      personas: personasFromIntent(signupIntent),
      business: {
        ...DEFAULT_SIGNUP_VALUES.business,
        mainInterest: mainInterestFromIntent(signupIntent),
      },
      isRestaurant: isRestaurantFromIntent(signupIntent) ? true : null,
    };
  }, [draft, signupIntent]);

  const initialValues = useMemo((): SignupFormValues => {
    if (!presignup) return defaultValues;
    const isBusiness = presignup.role === 'business';
    const activities = isBusiness ? presignup.activities : [];
    const impliedRestaurant = restaurantAnswerForActivities(activities);
    return {
      ...defaultValues,
      personas: [presignup.role],
      business: {
        ...defaultValues.business,
        name: isBusiness && presignup.businessName.trim()
          ? presignup.businessName.trim()
          : defaultValues.business.name,
        mainInterest: activities.length
          ? mainInterestForActivities(activities)
          : defaultValues.business.mainInterest,
        referralAgentCode:
          presignup.referralCode.trim() || defaultValues.business.referralAgentCode,
      },
      isRestaurant:
        impliedRestaurant !== null ? impliedRestaurant : defaultValues.isRestaurant,
    };
  }, [defaultValues, presignup]);

  const [activeStepId, setActiveStepId] = useState<WizardStepId>(() => {
    const restored = draft?.activeStepId;
    if (restored && VALID_STEP_IDS.has(restored)) {
      return restored as WizardStepId;
    }
    return 'contact';
  });

  const [postalCodeRequired, setPostalCodeRequired] = useState(false);

  const resolver = useMemo(
    () =>
      zodResolver(
        buildSignupSchema({ postalCodeRequired })
      ) as unknown as Resolver<SignupFormValues>,
    [postalCodeRequired]
  );

  const form = useForm<SignupFormValues>({
    mode: 'onTouched',
    defaultValues: initialValues,
    shouldUnregister: false,
    resolver,
  });

  const personas =
    useWatch({ control: form.control, name: 'personas' }) ??
    defaultValues.personas;
  const country =
    useWatch({ control: form.control, name: 'country' }) ??
    defaultValues.country;

  const signupCountries = useMemo(
    () => countries.filter((c) => c.signupEnabled),
    [countries]
  );

  const { selectedMarket, hydrated: marketHydrated } = useMarket();
  const marketCountry = (selectedMarket?.countryCode || '').toUpperCase();

  useEffect(() => {
    if (!signupCountries.length) return;
    if (
      country &&
      signupCountries.some((c) => c.code.toUpperCase() === country.toUpperCase())
    ) {
      return;
    }
    // Follow the country selected or detected in the header, not the first
    // signup country in the list (which can be unrelated, e.g. Benin).
    if (!marketHydrated) return;
    const preferred = signupCountries.find(
      (c) => c.code.toUpperCase() === marketCountry
    );
    form.setValue('country', (preferred ?? signupCountries[0]).code, {
      shouldDirty: false,
    });
  }, [country, form, signupCountries, marketHydrated, marketCountry]);

  const countryConfig = useMemo(() => {
    const code = (country || '').toUpperCase();
    return countries.find((c) => c.code.toUpperCase() === code) ?? null;
  }, [countries, country]);

  useEffect(() => {
    setPostalCodeRequired(Boolean(countryConfig?.postalCodeRequired));
  }, [countryConfig?.postalCodeRequired]);

  const steps = useMemo(
    () =>
      buildWizardSteps({
        personas,
        country,
        countryConfig,
        skipPersonas:
          Boolean(presignup) &&
          (!personas.includes('business') || Boolean(presignup?.businessName.trim())),
        skipRestaurant:
          restaurantAnswerForActivities(presignup?.activities ?? []) !== null,
      }),
    [personas, country, countryConfig, presignup]
  );

  useEffect(() => {
    if (!steps.some((s) => s.id === activeStepId)) {
      const idx = Math.max(0, steps.length - 1);
      setActiveStepId(steps[idx]?.id ?? 'contact');
    }
  }, [steps, activeStepId]);

  useSignupDraft(form, activeStepId, true);

  const activeIndex = Math.max(
    0,
    steps.findIndex((s) => s.id === activeStepId)
  );
  const activeStep = steps[activeIndex] ?? steps[0];

  const goNext = useCallback(async (): Promise<boolean> => {
    const step = steps[activeIndex];
    if (!step) return false;

    if (step.id === 'agentFocus') {
      const focus = form.getValues('agentFocus');
      if (
        focus !== 'delivery' &&
        focus !== 'commercial' &&
        focus !== 'both'
      ) {
        form.setError('agentFocus', { message: 'Select a focus' });
        return false;
      }
    } else if (step.id === 'personas' && personas.includes('business')) {
      const ok = await form.trigger(['personas', 'business.name']);
      if (!ok) return false;
    } else if (step.id === 'storeLocation') {
      // Typed an address without picking a suggestion: resolve it instead of
      // failing validation on city/region fields that are not on screen.
      const typedStreet = form.getValues('storeLocation.street').trim();
      const needsResolve =
        Boolean(typedStreet) &&
        (!form.getValues('storeLocation.city').trim() ||
          !form.getValues('storeLocation.region').trim() ||
          (postalCodeRequired &&
            !form.getValues('storeLocation.postalCode').trim()));
      if (needsResolve) {
        const resolved = await resolveTypedStoreAddress(
          typedStreet,
          form.getValues('country') || ''
        );
        if (resolved) {
          form.setValue('storeLocation.street', resolved.street, { shouldDirty: true });
          form.setValue('storeLocation.region', resolved.region, { shouldDirty: true });
          form.setValue('storeLocation.city', resolved.city, { shouldDirty: true });
          if (resolved.postalCode) {
            form.setValue('storeLocation.postalCode', resolved.postalCode, {
              shouldDirty: true,
            });
          }
          form.clearErrors([
            'storeLocation.street',
            'storeLocation.city',
            'storeLocation.region',
            'storeLocation.postalCode',
          ]);
        }
      }
      const fields: Array<
        | 'storeLocation.street'
        | 'storeLocation.city'
        | 'storeLocation.region'
        | 'storeLocation.postalCode'
      > = [
        'storeLocation.street',
        'storeLocation.city',
        'storeLocation.region',
      ];
      if (postalCodeRequired) fields.push('storeLocation.postalCode');
      const ok = await form.trigger(fields);
      const postalMissing =
        postalCodeRequired &&
        !form.getValues('storeLocation.postalCode').trim();
      if (!ok || postalMissing) {
        if (typedStreet) {
          // City/region inputs are hidden until an address is picked or manual
          // entry is opened, so explain on the visible search field.
          form.setError('storeLocation.street', {
            message:
              'storeAddressNotFound',
          });
        } else {
          form.setError('storeLocation.street', {
            message: 'storeAddressRequired',
          });
        }
        if (postalMissing) {
          form.setError('storeLocation.postalCode', { message: 'Required' });
        }
        return false;
      }
    } else if (step.id === 'restaurant') {
      const isRest = form.getValues('isRestaurant');
      if (typeof isRest !== 'boolean') {
        form.setError('isRestaurant', { message: 'Please choose Yes or No' });
        return false;
      }
    } else if (step.id === 'workingHours') {
      const choice = form.getValues('workingHoursChoice');
      const custom = form.getValues('customOperatingHours');
      const isRest = form.getValues('isRestaurant') === true;
      const err = validateWorkingHoursSelection(choice, custom, isRest);
      if (err === 'invalid_range') {
        form.setError('customOperatingHours', {
          message: 'Closing time must be after opening time',
        });
        return false;
      }
      if (err === 'all_closed') {
        form.setError('customOperatingHours', {
          message: 'Restaurants must be open at least one day',
        });
        return false;
      }
    } else if (step.fields.length) {
      const ok = await form.trigger(step.fields);
      if (!ok) return false;
    }

    if (step.id === 'contact') {
      const email = form.getValues('contact.email');
      if (!isValidEmailFormat(email)) {
        form.setError('contact.email', { message: 'Invalid email' });
        return false;
      }
    }

    const next = steps[activeIndex + 1];
    if (next) setActiveStepId(next.id);
    return true;
  }, [activeIndex, form, personas, postalCodeRequired, steps]);

  const goBack = useCallback(() => {
    const prev = steps[activeIndex - 1];
    if (prev) setActiveStepId(prev.id);
  }, [activeIndex, steps]);

  return {
    form,
    steps,
    activeStepId,
    activeStep,
    activeIndex,
    isFirst: activeIndex <= 0,
    isLast: activeIndex >= steps.length - 1,
    signupIntent,
    postalCodeRequired,
    goNext,
    goBack,
    setActiveStepId,
    selectedCountryConfig: countryConfig,
  };
}
