import { activeSignupLanguage } from '../../../utils/signupLanguage';
import {
  Alert,
  Box,
  Button,
  Container,
  Stack,
} from '@mui/material';
import { isValidPhoneNumber } from 'libphonenumber-js';
import React, { useMemo, useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApiClient } from '../../../hooks/useApiClient';
import { useAgentReferralLookup } from '../../../hooks/useAgentReferralLookup';
import { useSupportedCountries } from '../../../hooks/useSupportedCountries';
import {
  isAfricanMarketCountry,
  isSignupCountryCode,
} from '../../../constants/marketCountries';
import { getMetaBrowserContext } from '../../../utils/metaBrowserIds';
import LoginMethodDialog from '../../auth/LoginMethodDialog';
import { buildSignupPayload } from './buildSignupPayload';
import { SignupWizardUiProvider } from './SignupWizardUiContext';
import { StepHost } from './StepHost';
import type { CountryOnboardingUi } from './types';
import { useSignupWizard } from './useSignupWizard';
import { WizardChrome } from './WizardChrome';

/** Soft Rendasua-tinted canvas behind the white step card. */
const SIGNUP_CANVAS = '#F2F6FC';
/** Site header height (Toolbar minHeight + vertical padding) above the signup canvas. */
const HEADER_HEIGHT = { xs: 64, sm: 68 };

interface SignupAttemptStartResponse {
  success: boolean;
  attemptId: string;
  channel: 'email' | 'sms';
  expiresAt: string;
  resendAvailableAt: string;
  availableChannels?: Array<'email' | 'sms'>;
  maskedEmail?: string;
  maskedPhone?: string;
}

function persistSignupAttemptSession(input: {
  attemptId: string;
  channel: 'email' | 'sms';
  email: string;
  phone: string | null;
  expiresAt: string;
  availableChannels?: Array<'email' | 'sms'>;
  maskedEmail?: string;
  maskedPhone?: string;
}): void {
  sessionStorage.setItem('pendingSignupAttemptId', input.attemptId);
  sessionStorage.setItem('pendingSignupEmail', input.email);
  sessionStorage.setItem('pendingSignupOtpChannel', input.channel);
  sessionStorage.setItem(
    'pendingSignupOtpExpiresAtMs',
    String(Date.parse(input.expiresAt) || Date.now() + 15 * 60 * 1000)
  );
  if (input.phone) {
    sessionStorage.setItem('pendingSignupPhone', input.phone);
  } else {
    sessionStorage.removeItem('pendingSignupPhone');
  }
  const channels: Array<'email' | 'sms'> =
    input.availableChannels && input.availableChannels.length > 0
      ? input.availableChannels
      : [
          ...(input.email ? (['email'] as const) : []),
          ...(input.phone ? (['sms'] as const) : []),
        ];
  sessionStorage.setItem(
    'pendingSignupAvailableChannels',
    JSON.stringify(channels)
  );
  if (input.maskedEmail) {
    sessionStorage.setItem('pendingSignupMaskedEmail', input.maskedEmail);
  }
  if (input.maskedPhone) {
    sessionStorage.setItem('pendingSignupMaskedPhone', input.maskedPhone);
  }
  sessionStorage.removeItem('pendingSignupUserId');
}

export const SignupWizard: React.FC<{ onBackToAccount?: () => void }> = ({
  onBackToAccount,
}) => {
  const { t } = useTranslation();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const { countries: rawCountries, loading: countriesLoading } =
    useSupportedCountries();

  const countries: CountryOnboardingUi[] = useMemo(
    () =>
      rawCountries.map((c) => ({
        code: c.code,
        name: c.name,
        currencyCode: c.currencyCode,
        signupEnabled: c.signupEnabled ?? isSignupCountryCode(c.code),
        postalCodeRequired:
          c.postalCodeRequired ?? ['US', 'CA'].includes(c.code),
        verificationFlow: c.verificationFlow ?? 'national_id',
        supportedPaymentMethods: c.supportedPaymentMethods || [],
      })),
    [rawCountries]
  );

  const signupCountryCodes = useMemo(
    () => countries.filter((c) => c.signupEnabled).map((c) => c.code),
    [countries]
  );

  const wizard = useSignupWizard({
    intentParam: search.get('intent'),
    countries,
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loginDialogOpen, setLoginDialogOpen] = useState(false);
  const [emailTakenConflict, setEmailTakenConflict] = useState(false);
  const [emailTaken, setEmailTaken] = useState(false);
  const [phoneTaken, setPhoneTaken] = useState(false);
  const [checkingPhone, setCheckingPhone] = useState(false);

  const referralCode = wizard.form.watch('business.referralAgentCode') || '';
  const {
    result: referralLookup,
    loading: referralLookupLoading,
    error: referralLookupError,
  } = useAgentReferralLookup(referralCode);

  const contactEmail =
    (wizard.form.watch('contact.email') || '').trim().toLowerCase();
  const contactEmailTaken = wizard.activeStepId === 'contact' && emailTaken;
  const contactPhoneBlocked =
    wizard.activeStepId === 'contact' && (phoneTaken || checkingPhone);

  const handleWizardNext = async () => {
    if (wizard.activeStepId === 'contact' && (emailTaken || phoneTaken || checkingPhone))
      return;
    await wizard.goNext();
  };

  const handleCreate = async (opts?: { skipWorkingHours?: boolean }) => {
    setSaving(true);
    setError(null);
    setEmailTakenConflict(false);
    try {
      if (opts?.skipWorkingHours) {
        wizard.form.setValue('workingHoursChoice', 'skip', { shouldDirty: true });
      }
      const values = wizard.form.getValues();
      const hasBusiness = values.personas.includes('business');
      const trimmedReferral = values.business.referralAgentCode.trim();

      if (hasBusiness && wizard.postalCodeRequired) {
        const postal = values.storeLocation.postalCode.trim();
        if (!postal) {
          wizard.form.setError('storeLocation.postalCode', {
            message: 'Required',
          });
          setSaving(false);
          return;
        }
      }

      if (trimmedReferral.length > 0 && trimmedReferral.length !== 6) {
        setError(
          t(
            'referrals.invalidCodeLength',
            'Referral code must be 6 characters.'
          )
        );
        setSaving(false);
        return;
      }
      if (trimmedReferral.length === 6) {
        if (referralLookupLoading) {
          setError(
            t(
              'agent.referrals.lookupLoading',
              'Looking up agent... Please wait a moment and try again.'
            )
          );
          setSaving(false);
          return;
        }
        if (
          !referralLookup ||
          referralLookupError ||
          referralLookup.agentCode !== trimmedReferral.toUpperCase()
        ) {
          setError(
            t('agent.referrals.lookupError', 'No agent found for this code')
          );
          setSaving(false);
          return;
        }
      }

      const valid = await wizard.form.trigger();
      if (!valid) {
        setSaving(false);
        return;
      }

      const payload = buildSignupPayload(values);
      const emailNormalized = (payload.email || '').trim().toLowerCase();
      const phoneNormalized = (payload.phone_number || '').trim();
      const hasPhone =
        Boolean(phoneNormalized) && isValidPhoneNumber(phoneNormalized);
      const defaultSms =
        hasPhone && isAfricanMarketCountry(values.country);
      const preferredChannel =
        values.otpChannel === 'sms' || values.otpChannel === 'email'
          ? values.otpChannel
          : defaultSms
            ? 'sms'
            : 'email';
      const useSms = preferredChannel === 'sms' && hasPhone;

      const { data } = await apiClient.post<SignupAttemptStartResponse>(
        '/auth/signup/start',
        {
          ...activeSignupLanguage(),
          ...payload,
          verification_channel: useSms ? 'sms' : 'email',
          ...getMetaBrowserContext(),
          eventSourceUrl:
            typeof window !== 'undefined' ? window.location.href : undefined,
        }
      );

      persistSignupAttemptSession({
        attemptId: data.attemptId,
        channel: data.channel,
        email: emailNormalized,
        phone: phoneNormalized || null,
        expiresAt: data.expiresAt,
        availableChannels: data.availableChannels,
        maskedEmail: data.maskedEmail,
        maskedPhone: data.maskedPhone,
      });
      navigate('/auth/otp?flow=signup');
    } catch (err: unknown) {
      const resp = (err as { response?: { status?: number; data?: { error?: string; message?: string } } })?.response;
      const apiError =
        resp?.data?.error ||
        resp?.data?.message ||
        t(
          'signupPage.createAccountError',
          'Unable to start verification at this time.'
        );
      const apiErrorLower = String(apiError).toLowerCase();
      const isConflict =
        resp?.status === 409 || apiErrorLower.includes('already taken');
      // The API returns 409 "Email is already taken" or "Phone number is already taken".
      const isPhoneConflict = isConflict && apiErrorLower.includes('phone');
      if (isPhoneConflict) {
        setEmailTakenConflict(true);
        setError(
          t(
            'signupPage.phoneTakenLogin',
            'This phone number is already registered. Log in instead.'
          )
        );
      } else if (isConflict) {
        setEmailTakenConflict(true);
        setError(
          t(
            'signupPage.emailTakenLogin',
            'This email is already registered. Log in instead.'
          )
        );
      } else {
        setError(apiError);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Box
        sx={{
          position: 'relative',
          overflow: 'hidden',
          bgcolor: SIGNUP_CANVAS,
          // Fill the viewport below the site header so the card can centre.
          minHeight: {
            xs: `calc(100dvh - ${HEADER_HEIGHT.xs}px)`,
            sm: `calc(100dvh - ${HEADER_HEIGHT.sm}px)`,
          },
          display: 'flex',
          flexDirection: 'column',
        }}
      >
      <Container
        maxWidth="sm"
        sx={{
          position: 'relative',
          zIndex: 1,
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          py: { xs: 1.5, sm: 3 },
          px: { xs: 2, sm: 3 },
        }}
      >
        <Stack spacing={2} sx={{ flex: 1 }}>
            {error && (
              <Alert
                severity="error"
                sx={{ borderRadius: 0 }}
                action={
                  emailTakenConflict ? (
                    <Button
                      color="inherit"
                      size="small"
                      onClick={() => setLoginDialogOpen(true)}
                    >
                      {t('signupPage.logIn', 'Log in')}
                    </Button>
                  ) : undefined
                }
              >
                {error}
              </Alert>
            )}

            <SignupWizardUiProvider
              value={{
                countries,
                countriesLoading,
                postalCodeRequired: wizard.postalCodeRequired,
                signupCountryCodes,
                onLoginInstead: () => setLoginDialogOpen(true),
                emailTaken,
                setEmailTaken,
                ownSignupEmail: contactEmail || null,
                phoneTaken,
                setPhoneTaken,
                checkingPhone,
                setCheckingPhone,
                goToStep: wizard.setActiveStepId,
              }}
            >
              <FormProvider {...wizard.form}>
                <WizardChrome
                  steps={wizard.steps}
                  activeIndex={wizard.activeIndex}
                  isFirst={wizard.isFirst && !onBackToAccount}
                  isLast={wizard.isLast}
                  saving={saving}
                  nextDisabled={contactEmailTaken || contactPhoneBlocked}
                  onBack={
                    wizard.isFirst && onBackToAccount
                      ? onBackToAccount
                      : wizard.goBack
                  }
                  onNext={() => void handleWizardNext()}
                  onCreate={() => void handleCreate()}
                  onLoginClick={() => setLoginDialogOpen(true)}
                  secondaryFooterAction={
                    wizard.activeStepId === 'workingHours'
                      ? {
                          label: t(
                            'locationSetup.workingHours.setLater',
                            'Set later'
                          ),
                          helperText: t(
                            'locationSetup.workingHours.setLaterHelper',
                            'If you skip, we’ll use Mon–Fri · 8:00–20:00 until you change it.'
                          ),
                          onClick: () =>
                            void handleCreate({ skipWorkingHours: true }),
                          disabled: saving,
                        }
                      : undefined
                  }
                >
                  <StepHost step={wizard.activeStep} />
                </WizardChrome>
              </FormProvider>
            </SignupWizardUiProvider>
        </Stack>
      </Container>
      </Box>
      <LoginMethodDialog
        open={loginDialogOpen}
        onClose={() => setLoginDialogOpen(false)}
      />
    </>
  );
};
