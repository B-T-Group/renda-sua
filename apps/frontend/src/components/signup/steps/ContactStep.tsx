import {
  EmailOutlined as EmailOutlinedIcon,
  PhoneOutlined as PhoneOutlinedIcon,
  Public as PublicIcon,
} from '@mui/icons-material';
import {
  Box,
  Button,
  CircularProgress,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useRef, useState } from 'react';
import { isValidPhoneNumber } from 'libphonenumber-js';
import { Controller, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../../hooks/useApiClient';
import PhoneInput from '../../common/PhoneInput';
import { useSignupWizardUi } from '../wizard/SignupWizardUiContext';
import type { SignupFormValues } from '../wizard/types';
import SocialAuthButtons from '../../auth/SocialAuthButtons';

function isValidEmailFormat(email: string): boolean {
  const s = email.trim();
  if (!s) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(s);
}

function isOwnSignupEmail(email: string, ownSignupEmail: string | null): boolean {
  if (!ownSignupEmail) return false;
  return email.trim().toLowerCase() === ownSignupEmail.trim().toLowerCase();
}

function PhoneTakenHelper({ onLoginInstead }: { onLoginInstead: () => void }) {
  const { t } = useTranslation();
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 0.5,
      }}
    >
      <Box component="span">
        {t(
          'signupPage.phoneTaken',
          'This phone number is already registered.'
        )}
      </Box>
      <Button
        type="button"
        size="small"
        onClick={onLoginInstead}
        sx={{ minHeight: 28, py: 0, px: 0.5, textTransform: 'none', fontWeight: 700 }}
      >
        {t('signupPage.logInInstead', 'Log in instead')}
      </Button>
    </Box>
  );
}

function EmailTakenHelper({ onLoginInstead }: { onLoginInstead: () => void }) {
  const { t } = useTranslation();
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 0.5,
      }}
    >
      <Box component="span">
        {t('signupPage.emailTaken', 'This email is already in use.')}
      </Box>
      <Button
        type="button"
        size="small"
        onClick={onLoginInstead}
        sx={{ minHeight: 28, py: 0, px: 0.5, textTransform: 'none', fontWeight: 700 }}
      >
        {t('signupPage.logInInstead', 'Log in instead')}
      </Button>
    </Box>
  );
}

export const ContactStep: React.FC = () => {
  const { t } = useTranslation();
  const signupIntent =
    typeof window === 'undefined'
      ? undefined
      : new URLSearchParams(window.location.search).get('intent') || undefined;
  const apiClient = useApiClient();
  const {
    countries,
    countriesLoading,
    onLoginInstead,
    emailTaken,
    setEmailTaken,
    ownSignupEmail,
    phoneTaken,
    setPhoneTaken,
    checkingPhone,
    setCheckingPhone,
  } = useSignupWizardUi();
  const {
    control,
    watch,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useFormContext<SignupFormValues>();

  const email = watch('contact.email');
  const phone = (watch('contact.phone') || '').trim();
  const selectedCountry = (watch('country') || 'US').toUpperCase();
  const prevCountry = useRef(selectedCountry);
  const [editingCountry, setEditingCountry] = useState(false);

  // Debounced "is this phone already registered?" check (500ms, abortable).
  // Fails open on network errors / 429 and skips empty or invalid numbers, so
  // the user is never blocked by the check itself.
  useEffect(() => {
    if (!phone || !isValidPhoneNumber(phone)) {
      setPhoneTaken(false);
      setCheckingPhone(false);
      return;
    }
    const controller = new AbortController();
    setPhoneTaken(false);
    const timeout = setTimeout(async () => {
      setCheckingPhone(true);
      try {
        const { data } = await apiClient.get<{ taken: boolean }>(
          '/auth/phone-availability',
          { params: { phone_number: phone }, signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        setPhoneTaken(Boolean(data?.taken));
      } catch {
        if (!controller.signal.aborted) setPhoneTaken(false);
      } finally {
        if (!controller.signal.aborted) setCheckingPhone(false);
      }
    }, 500);
    return () => {
      clearTimeout(timeout);
      controller.abort();
      setCheckingPhone(false);
    };
  }, [apiClient, phone, setCheckingPhone, setPhoneTaken]);

  const signupCountries = countries.filter((c) => c.signupEnabled);
  const countryMatch = signupCountries.find(
    (c) => c.code.toUpperCase() === selectedCountry
  );
  const countryLabel =
    countryMatch?.name ||
    t(`completeProfile.countries.${selectedCountry}`, selectedCountry);

  useEffect(() => {
    if (prevCountry.current && selectedCountry && prevCountry.current !== selectedCountry) {
      setValue('contact.phone', '');
      setValue('storeLocation.street', '');
      setValue('storeLocation.city', '');
      setValue('storeLocation.region', '');
      setValue('storeLocation.postalCode', '');
      setValue('storeLocation.latitude', undefined);
      setValue('storeLocation.longitude', undefined);
    }
    prevCountry.current = selectedCountry;
  }, [selectedCountry, setValue]);

  useEffect(() => {
    if (!isValidEmailFormat(email || '')) {
      setEmailTaken(false);
      clearErrors('contact.email');
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const { data } = await apiClient.get<{ taken: boolean }>(
          '/auth/email-availability',
          { params: { email: email.trim() }, signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        if (data?.taken && !isOwnSignupEmail(email, ownSignupEmail)) {
          setEmailTaken(true);
          setError('contact.email', {
            type: 'emailTaken',
            message: t('signupPage.emailTaken', 'This email is already in use.'),
          });
        } else {
          setEmailTaken(false);
          clearErrors('contact.email');
        }
      } catch {
        if (!controller.signal.aborted) {
          setEmailTaken(false);
          clearErrors('contact.email');
        }
      }
    }, 500);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [apiClient, clearErrors, email, ownSignupEmail, setEmailTaken, setError, t]);

  return (
    <Stack spacing={1.75}>
      <SocialAuthButtons surface="signup" intent={signupIntent} />
      {countriesLoading ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}>
          <CircularProgress size={18} />
        </Box>
      ) : editingCountry ? (
        <Controller
          name="country"
          control={control}
          render={({ field }) => (
            <TextField
              {...field}
              select
              fullWidth
              size="small"
              required
              label={t('completeProfile.country', 'Country')}
              error={Boolean(errors.country)}
              helperText={errors.country?.message}
              onChange={(e) => {
                field.onChange(e);
                setEditingCountry(false);
              }}
              SelectProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <PublicIcon fontSize="small" color="action" />
                  </InputAdornment>
                ),
              }}
            >
              {signupCountries.map((c) => (
                <MenuItem key={c.code} value={c.code}>
                  {c.name || t(`completeProfile.countries.${c.code}`, c.code)}
                </MenuItem>
              ))}
            </TextField>
          )}
        />
      ) : (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 1.5,
            py: 0.75,
            border: 1,
            borderColor: 'divider',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
            <PublicIcon fontSize="small" color="action" />
            <Typography variant="body2" fontWeight={600} noWrap>
              {countryLabel}
            </Typography>
          </Box>
          <Button
            type="button"
            size="small"
            onClick={() => setEditingCountry(true)}
            sx={{ textTransform: 'none', fontWeight: 600, py: 0, minHeight: 28 }}
          >
            {t('common.change', 'Change')}
          </Button>
        </Box>
      )}

      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1.75,
        }}
      >
        <Controller
          name="contact.firstName"
          control={control}
          render={({ field }) => (
            <TextField
              {...field}
              fullWidth
              size="small"
              label={t('signupPage.firstName', 'First name')}
              required
              autoComplete="given-name"
              error={Boolean(errors.contact?.firstName)}
              helperText={errors.contact?.firstName?.message}
            />
          )}
        />
        <Controller
          name="contact.lastName"
          control={control}
          render={({ field }) => (
            <TextField
              {...field}
              fullWidth
              size="small"
              label={t('signupPage.lastName', 'Last name')}
              required
              autoComplete="family-name"
              error={Boolean(errors.contact?.lastName)}
              helperText={errors.contact?.lastName?.message}
            />
          )}
        />
      </Box>

      <Controller
        name="contact.email"
        control={control}
        render={({ field }) => (
          <TextField
            {...field}
            fullWidth
            size="small"
            label={t('signupPage.email', 'Email')}
            type="email"
            required
            autoComplete="email"
            error={emailTaken || Boolean(errors.contact?.email)}
            helperText={
              emailTaken ? (
                <EmailTakenHelper onLoginInstead={onLoginInstead} />
              ) : (
                errors.contact?.email?.message
              )
            }
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <EmailOutlinedIcon fontSize="small" color="action" />
                </InputAdornment>
              ),
            }}
          />
        )}
      />

      <Controller
        name="contact.phone"
        control={control}
        render={({ field }) => (
          <PhoneInput
            value={field.value}
            onChange={(value) => field.onChange(value || '')}
            borderRadius="10px"
            size="small"
            label={t('signupPage.phoneNumber', 'Phone number')}
            helperText={
              checkingPhone && !phoneTaken ? (
                t(
                  'signupPage.checkingPhone',
                  'Checking phone number availability...'
                )
              ) : (
                errors.contact?.phone?.message ||
                t(
                  'signupPage.phoneHelperShort',
                  'Used for order updates.'
                )
              )
            }
            error={phoneTaken || Boolean(errors.contact?.phone)}
            required
            useDevPhoneDropdown
            defaultCountry={selectedCountry}
            country={selectedCountry}
            disableCountrySelect
            startAdornment={
              <InputAdornment position="start">
                <PhoneOutlinedIcon fontSize="small" color="action" />
              </InputAdornment>
            }
          />
        )}
      />

      {phoneTaken ? (
        <Typography variant="body2" component="div" sx={{ mt: -1 }}>
          <PhoneTakenHelper onLoginInstead={onLoginInstead} />
        </Typography>
      ) : null}
    </Stack>
  );
};
