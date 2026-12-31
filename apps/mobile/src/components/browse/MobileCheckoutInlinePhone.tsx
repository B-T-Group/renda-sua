
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { useIsFocused } from '@react-navigation/native';
import PhoneNumberInput from '../PhoneNumberInput';
import { agentApi } from '../../services/agentApi';
import { mobilePaymentPhonesApi } from '../../services/mobilePaymentPhonesApi';
import type { MobilePaymentPhone } from '../../types/mobilePaymentPhone';
import { pickDefaultPhoneCountry } from '../../utils/deviceDefaultCountry';
import { getProfileMeCache, setProfileMeCache } from '../../utils/dashboardDataCache';
import { registerInlineCheckoutPhone } from '../../utils/phoneNumberRequiredEvents';
import { useTheme } from '../../contexts/ThemeContext';

export interface SavedMobileCheckoutPhone {
  e164: string;
  linked: MobilePaymentPhone | null;
}

export function useMobileInlineCheckoutPhone(options: {
  required: boolean;
  loading: boolean;
  profileReady: boolean;
  profilePhone?: string | null;
  selectedPhoneId: string | null;
}) {
  const focused = useIsFocused();
  const [saved, setSaved] = useState<SavedMobileCheckoutPhone | null>(null);
  const [serverRequired, setServerRequired] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!focused) return;
    return registerInlineCheckoutPhone(() => setServerRequired(true));
  }, [focused]);

  const missing =
    options.required &&
    (!saved &&
      (!options.selectedPhoneId ||
        (options.profileReady && !options.profilePhone?.trim())));
  const show = serverRequired || (!options.loading && missing);
  const phonePayload = useMemo(() => {
    if (!saved) return null;
    return saved.linked
      ? { mobile_payment_phone_id: saved.linked.id }
      : { phone_number: saved.e164 };
  }, [saved]);

  const requirePhone = useCallback(() => setServerRequired(true), []);

  return {
    saved,
    missing,
    show,
    pending,
    setPending,
    phonePayload,
    requirePhone,
    clearSaved: () => setSaved(null),
    save: (phone: SavedMobileCheckoutPhone) => {
      setSaved(phone);
      setServerRequired(false);
      setPending(true);
    },
  };
}

export function useContinueAfterPhoneSave(
  pending: boolean,
  clear: (value: boolean) => void,
  canSubmit: boolean,
  submitting: boolean,
  submit: () => Promise<void>
) {
  useEffect(() => {
    if (!pending) return;
    clear(false);
    if (canSubmit && !submitting) void submit();
  }, [pending, clear, canSubmit, submitting, submit]);
}

export function MobileCheckoutInlinePhone({
  defaultCountry,
  profilePhone,
  suggestedPhone,
  disabled,
  onSaved,
}: {
  defaultCountry?: string | null;
  profilePhone?: string | null;
  suggestedPhone?: string | null;
  disabled?: boolean;
  onSaved: (phone: SavedMobileCheckoutPhone) => void;
}) {
  const { t, i18n } = useTranslation();
  const fr = i18n.language?.toLowerCase().startsWith('fr');
  const copy = (key: string, en: string, french: string) =>
    t('checkoutInlinePhone.' + key, fr ? french : en);
  const { colors, borderRadius } = useTheme();
  const initial = parsePhoneNumberFromString(suggestedPhone || profilePhone || '');
  const [country, setCountry] = useState<CountryCode>(
    initial?.country || pickDefaultPhoneCountry(defaultCountry)
  );
  const [national, setNational] = useState(initial?.country ? String(initial.nationalNumber) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedProfile, setSavedProfile] = useState<string | null>(null);
  const busyRef = useRef(false);
  const parsed = national ? parsePhoneNumberFromString(national, country) : undefined;
  const valid = Boolean(parsed?.isValid() && (!parsed.country || parsed.country === country));

  const save = async () => {
    if (busyRef.current || disabled) return;
    if (!parsed || !valid) {
      setError(copy('invalid', 'Please enter a valid phone number for the selected country.', 'Veuillez saisir un numéro de téléphone valide pour le pays sélectionné.'));
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const e164 = parsed.number;
      if (!profilePhone?.trim() && savedProfile !== e164) {
        const res = await agentApi.users.setMyPhone({ phoneNumber: e164 });
        if (!res.success) throw new Error(res.error || 'Could not save phone number');
        setSavedProfile(e164);
        const cached = getProfileMeCache();
        if (cached) {
          setProfileMeCache({
            ...cached.value,
            me: { ...cached.value.me, phone_number: e164 },
          });
        }
      }
      let linked: MobilePaymentPhone | null = null;
      try {
        const res = await mobilePaymentPhonesApi.create(
          parsed.countryCallingCode,
          String(parsed.nationalNumber),
          { setAsDefault: true }
        );
        linked = res.data?.phone ?? null;
      } catch (err) {
        const availableProfile = savedProfile || profilePhone?.trim() || e164;
        if (availableProfile !== e164) throw err;
      }
      onSaved({ e164, linked });
    } catch (err) {
      const status = (err as { status?: number; statusCode?: number })?.status ??
        (err as { statusCode?: number })?.statusCode;
      setError(
        status === 409
          ? copy('taken', 'This phone number is already in use by another account.', 'Ce numéro de téléphone est déjà utilisé par un autre compte.')
          : copy('saveFailed', 'Could not save this phone number. Please try again.', 'Impossible d’enregistrer ce numéro. Veuillez réessayer.')
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <View
      testID="checkout-inline-phone"
      style={{
        padding: 16,
        marginBottom: 12,
        gap: 12,
        borderWidth: 1,
        borderColor: colors.primary.main,
        borderRadius: borderRadius.md,
      }}
    >
      <Text variant="titleSmall">
        {copy('title', 'Mobile Money phone number', 'Numéro de téléphone Mobile Money')}
      </Text>
      <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
        {copy(
          'help',
          'Enter the number that will receive the payment request. It will be saved for your next orders. No SMS code is required.',
          'Saisissez le numéro qui recevra la demande de paiement. Il sera enregistré pour vos prochaines commandes. Aucun code SMS n’est requis.'
        )}
      </Text>
      <PhoneNumberInput
        countryIso={country}
        nationalDigits={national}
        onCountryIsoChange={setCountry}
        onNationalDigitsChange={setNational}
        hasError={Boolean(error)}
        disabled={busy || disabled}
      />
      {error ? <Text style={{ color: colors.error.main }}>{error}</Text> : null}
      <Button mode="contained" loading={busy} disabled={busy || disabled || !valid} onPress={() => void save()}>
        {copy('saveAndOrder', 'Save and place order', 'Enregistrer et passer commande')}
      </Button>
    </View>
  );
}
