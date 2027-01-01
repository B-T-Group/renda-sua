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
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';
import CountryPhoneNumberInput from '../common/CountryPhoneNumberInput';
import { getDialCodeForActiveCountry } from '../../constants/activeCountries';

export const SocialSignupAddPhonePrompt: React.FC<{
  open: boolean;
  defaultCountry: string;
  onDone: () => void;
}> = ({ open, defaultCountry, onDone }) => {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const apiClient = useApiClient();
  const [countryCode, setCountryCode] = useState((defaultCountry || 'CM').toUpperCase());
  const [nationalNumber, setNationalNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      onDone();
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
    <Dialog open={open} onClose={onDone} fullWidth maxWidth="xs">
      <DialogTitle>
        {t('socialAddPhone.title', isFr ? 'Ajoutez votre numéro de téléphone' : 'Add your phone number')}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {t(
              'socialAddPhone.body',
              isFr
                ? 'Facultatif. Votre numéro sert aux mises à jour de commande. Vous pouvez passer cette étape.'
                : 'Optional. Your number is used for order updates. You can skip this step.'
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
        <Button onClick={onDone} disabled={busy}>
          {t('socialAddPhone.skip', isFr ? 'Passer' : 'Skip')}
        </Button>
        <Button variant="contained" onClick={() => void save()} disabled={busy}>
          {t('socialAddPhone.save', isFr ? 'Enregistrer' : 'Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default SocialSignupAddPhonePrompt;
