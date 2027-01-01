import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isActivePhoneCountry } from '../../constants/activeCountries';
import { useApiClient } from '../../hooks/useApiClient';
import type { MobilePaymentPhone } from '../../hooks/useMobilePaymentPhones';
import {
  registerInlineCheckoutPhone,
} from '../../utils/phoneNumberRequiredEvents';
import CountryPhoneNumberInput from '../common/CountryPhoneNumberInput';

export interface SavedCheckoutPhone {
  e164: string;
  linked: MobilePaymentPhone | null;
}

export default function CheckoutInlinePhone({
  defaultCountry,
  profilePhone,
  suggestedPhone,
  onSaved,
  continueLabel,
  disabled = false,
}: {
  defaultCountry?: string | null;
  profilePhone?: string | null;
  suggestedPhone?: string | null;
  onSaved: (phone: SavedCheckoutPhone) => void | Promise<void>;
  continueLabel?: 'order';
  disabled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const fr = i18n?.language?.toLowerCase().startsWith('fr');
  const copy = (key: string, en: string, french: string) =>
    t('checkoutInlinePhone.' + key, fr ? french : en);
  const apiClient = useApiClient();
  const initial = suggestedPhone || profilePhone || '';
  const parsedInitial = initial ? parsePhoneNumberFromString(initial) : undefined;
  const candidate = String(parsedInitial?.country || defaultCountry || '').trim().toUpperCase();
  const [country, setCountry] = useState(isActivePhoneCountry(candidate) ? candidate : 'CM');
  const [national, setNational] = useState(
    parsedInitial?.country && isActivePhoneCountry(parsedInitial.country)
      ? parsedInitial.nationalNumber
      : ''
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedProfile, setSavedProfile] = useState<string | null>(null);
  const busyRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setError(null);
  }, [country]);

  useEffect(
    () =>
      registerInlineCheckoutPhone(() => {
        rootRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        rootRef.current?.querySelector<HTMLInputElement>('input[type="tel"]')?.focus({
          preventScroll: true,
        });
      }),
    []
  );

  const parsed = national
    ? parsePhoneNumberFromString(national, country as CountryCode)
    : undefined;
  const valid = Boolean(parsed?.isValid() && (!parsed.country || parsed.country === country));

  const save = async () => {
    if (busyRef.current || disabled) return;
    if (!parsed || !valid) {
      setError(
        copy(
          'invalid',
          'Please enter a valid phone number for the selected country.',
          'Veuillez saisir un numéro de téléphone valide pour le pays sélectionné.'
        )
      );
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const e164 = parsed.number;
    try {
      if (!profilePhone?.trim() && savedProfile !== e164) {
        await apiClient.post('/users/me/phone', { phoneNumber: e164 });
        setSavedProfile(e164);
      }
      let linked: MobilePaymentPhone | null = null;
      try {
        const res = await apiClient.post<{ data: { phone: MobilePaymentPhone } }>(
          '/mobile-payment-phones',
          {
            countryCode: parsed.countryCallingCode,
            phoneNumber: parsed.nationalNumber,
            setAsDefault: true,
          }
        );
        linked = res.data?.data?.phone ?? null;
      } catch (err) {
        // The order can still use the phone saved on the profile.
        if (!profilePhone?.trim() || profilePhone.trim() === e164 || savedProfile === e164) {
          linked = null;
        } else {
          throw err;
        }
      }
      await onSaved({ e164, linked });
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setError(
        status === 409
          ? copy(
              'taken',
              'This phone number is already in use by another account.',
              'Ce numéro de téléphone est déjà utilisé par un autre compte.'
            )
          : copy(
              'saveFailed',
              'Could not save this phone number. Please try again.',
              'Impossible d’enregistrer ce numéro. Veuillez réessayer.'
            )
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Box
      ref={rootRef}
      id="checkout-inline-phone"
      data-testid="checkout-inline-phone"
      sx={{
        p: 2,
        my: 2,
        border: '1px solid',
        borderColor: 'primary.main',
        borderRadius: 2,
        bgcolor: 'background.paper',
        textAlign: 'left',
      }}
    >
      <Stack spacing={1.5}>
        <Typography variant="subtitle1" fontWeight={700}>
          {copy('title', 'Mobile Money phone number', 'Numéro de téléphone Mobile Money')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {copy(
            'help',
            'Enter the number that will receive the payment request. It will be saved for your next orders. No SMS code is required.',
            'Saisissez le numéro qui recevra la demande de paiement. Il sera enregistré pour vos prochaines commandes. Aucun code SMS n’est requis.'
          )}
        </Typography>
        <CountryPhoneNumberInput
          countryCode={country}
          onCountryCodeChange={setCountry}
          nationalNumber={national}
          onNationalNumberChange={setNational}
          countryLabel={copy('country', 'Country', 'Pays')}
          phoneLabel={copy('phone', 'Phone number', 'Numéro de téléphone')}
          invalidPhoneMessage={copy(
            'invalid',
            'Please enter a valid phone number for the selected country.',
            'Veuillez saisir un numéro de téléphone valide pour le pays sélectionné.'
          )}
          isPhoneValid={valid}
          disabled={busy || disabled}
        />
        {error && <Alert severity="error">{error}</Alert>}
        <Button
          variant="contained"
          fullWidth
          onClick={() => void save()}
          disabled={busy || disabled || !valid}
          startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
          sx={{ textTransform: 'none' }}
        >
          {continueLabel === 'order' ? copy('saveAndOrder', 'Save and place order', 'Enregistrer et passer commande') : copy('saveContinue', 'Save and continue', 'Enregistrer et continuer')}
        </Button>
      </Stack>
    </Box>
  );
}
