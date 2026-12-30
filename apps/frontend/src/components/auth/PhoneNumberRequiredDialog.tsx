import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import { isValidPhoneNumber } from 'libphonenumber-js';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';
import { useMarket } from '../../contexts/MarketContext';
import { useOptionalUserProfileContext } from '../../contexts/UserProfileContext';
import CountryPhoneNumberInput from '../common/CountryPhoneNumberInput';
import { getDialCodeForActiveCountry } from '../../constants/activeCountries';
import {
  PHONE_NUMBER_REQUIRED_EVENT,
  type PhoneNumberRequiredAction,
} from '../../utils/phoneNumberRequiredEvents';

export const PhoneNumberRequiredDialog: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const apiClient = useApiClient();
  const profile = useOptionalUserProfileContext();
  const { selectedMarket } = useMarket();
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<PhoneNumberRequiredAction>('purchase');
  const [countryCode, setCountryCode] = useState(
    (selectedMarket?.countryCode || 'CM').toUpperCase()
  );
  const [nationalNumber, setNationalNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onRequired = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: PhoneNumberRequiredAction }>).detail;
      setAction(detail?.action === 'withdrawal' ? 'withdrawal' : 'purchase');
      setError(null);
      setOpen(true);
    };
    window.addEventListener(PHONE_NUMBER_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(PHONE_NUMBER_REQUIRED_EVENT, onRequired);
  }, []);

  const phoneE164 = useMemo(() => {
    const dial = getDialCodeForActiveCountry(countryCode);
    const digits = nationalNumber.replace(/\D/g, '');
    return dial && digits ? `+${dial}${digits}` : '';
  }, [countryCode, nationalNumber]);

  const save = async () => {
    if (!phoneE164 || !isValidPhoneNumber(phoneE164)) {
      setError(
        t(
          'auth.addPhoneBanner.phoneInvalid',
          'Please enter a valid phone number for the selected country.'
        )
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/users/me/phone', { phoneNumber: phoneE164 });
      await profile?.refetch?.();
      setOpen(false);
      setNationalNumber('');
    } catch (err: unknown) {
      const data = (err as { response?: { data?: { error?: string } } })?.response?.data;
      setError(
        data?.error ||
          (isFr
            ? 'Impossible d’enregistrer ce numéro. Veuillez réessayer.'
            : 'Could not save this phone number. Please try again.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs">
      <DialogTitle>
        {t('phoneNumberRequired.title', isFr ? 'Ajoutez votre numéro de téléphone' : 'Add your phone number')}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {action === 'withdrawal'
              ? t(
                  'phoneNumberRequired.withdrawal',
                  isFr
                    ? 'Ajoutez un numéro de téléphone pour demander un retrait. Aucun code SMS n’est requis.'
                    : 'Add a phone number to request a withdrawal. No SMS code is required.'
                )
              : t(
                  'phoneNumberRequired.purchase',
                  isFr
                    ? 'Ajoutez un numéro de téléphone pour passer votre commande. Aucun code SMS n’est requis.'
                    : 'Add a phone number to place your order. No SMS code is required.'
                )}
          </Typography>
          <CountryPhoneNumberInput
            countryCode={countryCode}
            onCountryCodeChange={setCountryCode}
            nationalNumber={nationalNumber}
            onNationalNumberChange={setNationalNumber}
            countryLabel={t('auth.phoneCountry', 'Country')}
            phoneLabel={t('auth.phoneNumber', 'Phone Number')}
            invalidPhoneMessage={t(
              'auth.addPhoneBanner.phoneInvalid',
              'Please enter a valid phone number for the selected country.'
            )}
            isPhoneValid={!nationalNumber || isValidPhoneNumber(phoneE164)}
          />
          {error ? (
            <Typography variant="body2" color="error">
              {error}
            </Typography>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setOpen(false)} disabled={busy}>
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button variant="contained" onClick={() => void save()} disabled={busy}>
          {t('phoneNumberRequired.save', isFr ? 'Enregistrer' : 'Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default PhoneNumberRequiredDialog;
