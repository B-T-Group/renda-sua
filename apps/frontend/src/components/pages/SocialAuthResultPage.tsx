import { isoToFlagEmoji } from '../../types/market';
import { PinCodeFields } from '../common/PinCodeFields';
import { formatOtpDestination } from '../../utils/otpDestination';
import { getAuthOtpCodeLength } from '../../config/authConfig';
import { activeSignupLanguage } from '../../utils/signupLanguage';
import {
  Alert,
  Box,
  Button,
  Container,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SignupConsentNotice from '../auth/SignupConsentNotice';
import { SocialSignupAddPhonePrompt } from '../auth/SocialSignupAddPhonePrompt';
import { useNavigate } from 'react-router-dom';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useApiClient } from '../../hooks/useApiClient';
import { capturePostHogEvent } from '../../utils/posthog';
import { clearPresignup, loadPresignup } from '../signup/presignup/presignupStorage';
import { applyServerSignupDraft } from '../../utils/signupDraftApi';
import { webSocialSignIn } from '../../utils/webSocialSignIn';
import LoadingPage from '../common/LoadingPage';

const COUNTRIES = [
  { code: 'CM', labelEn: 'Cameroon', labelFr: 'Cameroun' },
  { code: 'GA', labelEn: 'Gabon', labelFr: 'Gabon' },
  { code: 'CA', labelEn: 'Canada', labelFr: 'Canada' },
  { code: 'US', labelEn: 'United States', labelFr: 'États-Unis' },
  { code: 'FR', labelEn: 'France', labelFr: 'France' },
  { code: 'CD', labelEn: 'DR Congo', labelFr: 'RD Congo' },
  { code: 'CI', labelEn: 'Côte d’Ivoire', labelFr: 'Côte d’Ivoire' },
  { code: 'SN', labelEn: 'Senegal', labelFr: 'Sénégal' },
];

function intentToPersona(intent?: string): 'client' | 'business' | 'agent' {
  const v = (intent || '').toLowerCase();
  if (v.includes('business') || v.includes('sell') || v.includes('rent_out')) return 'business';
  if (v.includes('agent') || v.includes('deliver')) return 'agent';
  return 'client';
}

type SocialCompletionData = {
  success?: boolean;
  returnTo?: string;
  promptAddPhone?: boolean;
};

type SocialFlowRecord = {
  at: number;
  destination: string;
  completed: boolean;
  needsPhone: boolean;
};

type SocialFlow = {
  fragment: Record<string, string>;
  record: SocialFlowRecord;
  pending: Promise<SocialCompletionData> | null;
};

const SOCIAL_FLOW_KEY = 'rs_social_result_flow';
const SOCIAL_FLOW_TTL = 10 * 60 * 1000;
let activeSocialFlow: SocialFlow | null = null;
const socialRedemptions = new Map<string, Promise<SocialCompletionData>>();

function safeSocialDestination(value?: string | null): string | null {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    return null;
  }
  const path = value.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
  if (
    path === '/auth/social-result' ||
    path === '/404.html' ||
    path === '/business/dashboard'
  )
    return '/app';
  return value;
}

function saveSocialFlow(flow: SocialFlow): void {
  try {
    // Never persist the pending codes or personal profile data here.
    sessionStorage.setItem(SOCIAL_FLOW_KEY, JSON.stringify(flow.record));
  } catch {
    // In-memory state still supports remounts.
  }
}

function readSavedSocialFlow(): SocialFlowRecord | null {
  try {
    const raw = sessionStorage.getItem(SOCIAL_FLOW_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as SocialFlowRecord;
    if (
      !value ||
      typeof value.at !== 'number' ||
      Date.now() - value.at > SOCIAL_FLOW_TTL ||
      !safeSocialDestination(value.destination)
    ) {
      return null;
    }
    return {
      ...value,
      destination: safeSocialDestination(value.destination) || '/app',
    };
  } catch {
    return null;
  }
}

function sameFragment(a: Record<string, string>, b: Record<string, string>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

function captureSocialFlow(): SocialFlow {
  const parsed =
    typeof window === 'undefined' ? {} : Object.fromEntries(
      new URLSearchParams(window.location.hash.replace(/^#/, '')).entries()
    );
  if (parsed.status) {
    if (activeSocialFlow && sameFragment(activeSocialFlow.fragment, parsed)) {
      return activeSocialFlow;
    }
    activeSocialFlow = {
      fragment: parsed,
      record: {
        at: Date.now(),
        destination: safeSocialDestination(parsed.returnTo) || '/app',
        completed: false,
        needsPhone: false,
      },
      pending: null,
    };
    saveSocialFlow(activeSocialFlow);
    return activeSocialFlow;
  }
  if (
    activeSocialFlow &&
    (activeSocialFlow.pending || Date.now() - activeSocialFlow.record.at <= SOCIAL_FLOW_TTL)
  ) {
    return activeSocialFlow;
  }
  const saved = readSavedSocialFlow();
  activeSocialFlow = {
    fragment: {},
    record: saved || {
      at: Date.now(),
      destination: '/app',
      completed: false,
      needsPhone: false,
    },
    pending: null,
  };
  return activeSocialFlow;
}

function redeemSocialOnce(
  flow: SocialFlow,
  token: string,
  request: () => Promise<SocialCompletionData>
): Promise<SocialCompletionData> {
  const existing = socialRedemptions.get(token);
  if (existing) return existing;
  const promise = request()
    .then((data) => {
      flow.record = {
        ...flow.record,
        at: Date.now(),
        completed: true,
        destination:
          safeSocialDestination(data?.returnTo) ||
          safeSocialDestination(flow.record.destination) ||
          '/app',
        needsPhone: Boolean(data?.promptAddPhone),
      };
      saveSocialFlow(flow);
      return data;
    })
    .catch((err) => {
      socialRedemptions.delete(token);
      throw err;
    })
    .finally(() => {
      if (flow.pending === promise) flow.pending = null;
    });
  socialRedemptions.set(token, promise);
  flow.pending = promise;
  return promise;
}

export const SocialAuthResultPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const { getAccessToken, isAuthenticated, isLoading } = useSessionAuth();

  const [flow] = useState<SocialFlow>(() => captureSocialFlow());
  const initial = flow.fragment;
  const status = initial.status || 'error';
  useEffect(() => {
    if (status === 'signed_in') {
      clearPresignup();
      if (initial.promptAddPhone === '1') {
        setPendingReturnTo(initial.returnTo || '/app');
        setAddPhoneOpen(true);
      } else {
        navigate(initial.returnTo || '/app', { replace: true });
      }
    }
  }, [status, initial.promptAddPhone, initial.returnTo, navigate]);

  const handleApplyPendingBusiness = async () => {
    if (!initial.draftId) {
      clearPresignup();
      navigate(initial.returnTo || '/app', { replace: true });
      return;
    }
    setAddBizBusy(true);
    setError(null);
    try {
      await applyServerSignupDraft(apiClient, initial.draftId);
      clearPresignup();
      navigate('/app', { replace: true });
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          (isFr ? 'Impossible d’ajouter ce commerce.' : 'Could not add this business.')
      );
    } finally {
      setAddBizBusy(false);
    }
  };

  const [recovering, setRecovering] = useState(
    () => flow.record.completed || Boolean(flow.pending)
  );
  const mounted = useRef(true);
  const provider = initial.provider || 'google';
  const returnTo = safeSocialDestination(initial.returnTo) || flow.record.destination || '/app';

  useEffect(() => {
    // Clear sensitive fragment tokens from browser history immediately
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search
      );
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // --- Link state ---
  const availableChannels = useMemo(
    () =>
      (initial.channels || 'email')
        .split(',')
        .filter((c): c is 'email' | 'sms' => c === 'email' || c === 'sms'),
    [initial.channels]
  );
  const [linkChannel, setLinkChannel] = useState<'email' | 'sms'>(
    availableChannels[0] || 'email'
  );
  const [linkCodeSent, setLinkCodeSent] = useState(false);
  const [linkCode, setLinkCode] = useState('');
  const linkConfirmRef = useRef(false);
  const linkOtpLength = getAuthOtpCodeLength();
  const [manualLinkMode, setManualLinkMode] = useState(false);
  const [manualIdentifier, setManualIdentifier] = useState('');

  // --- Finish signup state ---
  const [firstName, setFirstName] = useState(
    initial.firstName || (initial.name || '').split(' ')[0] || ''
  );
  const [lastName, setLastName] = useState(
    initial.lastName || (initial.name || '').split(' ').slice(1).join(' ') || ''
  );
  const [countryCode, setCountryCode] = useState('CM');
  const [addPhoneOpen, setAddPhoneOpen] = useState(false);
  const [pendingReturnTo, setPendingReturnTo] = useState<string | null>(null);
  const [persona, setPersona] = useState<'client' | 'business' | 'agent'>(
    () => loadPresignup()?.role ?? intentToPersona(initial.intent)
  );
  const roleKnown = Boolean(loadPresignup() || initial.intent);
  const presignup = useMemo(() => loadPresignup(), []);
  const [businessName, setBusinessName] = useState(
    () => loadPresignup()?.businessName || ''
  );
  const [referralCode, setReferralCode] = useState(
    initial.referralCode || loadPresignup()?.referralCode || ''
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const [confirmStage, setConfirmStage] = useState<'confirm' | 'persona' | 'finish'>('confirm');
  const [addBizBusy, setAddBizBusy] = useState(false);

  useEffect(() => {
    if (addPhoneOpen) webSocialSignIn.end();
  }, [addPhoneOpen]);

  const getAccessTokenRef = useRef(getAccessToken);
  getAccessTokenRef.current = getAccessToken;
  const authenticatedRef = useRef(isAuthenticated);
  authenticatedRef.current = isAuthenticated;

  useEffect(() => {
    let cancelled = false;

    const continueCompleted = async () => {
      if (!authenticatedRef.current) {
        const token = await getAccessTokenRef
          .current({ refresh: true, force: true })
          .catch(() => null);
        if (cancelled) return;
        if (!token && !authenticatedRef.current) {
          setRecovering(false);
          setRecoveryFailed(true);
          webSocialSignIn.fail();
          return;
        }
      }
      if (cancelled) return;
      if (flow.record.needsPhone) {
        setPendingReturnTo(flow.record.destination);
        setAddPhoneOpen(true);
        return;
      }
      navigate(flow.record.destination || '/app', { replace: true });
    };

    // ApolloProvider remounts the app when the session changes from signed out
    // to signed in. The fragment has already been removed from the URL, so
    // continue the same flow instead of treating the missing fragment as an error.
    if (recovering) {
      const pending = flow.pending;
      if (pending) {
        void pending
          .then(() => {
            if (!cancelled) return continueCompleted();
            return undefined;
          })
          .catch(() => {
            if (cancelled) return;
            setRecovering(false);
            webSocialSignIn.end();
            setError(
              isFr
                ? 'Impossible de finaliser l’inscription. Veuillez réessayer.'
                : 'Could not finish sign-up. Please try again.'
            );
          });
      } else if (flow.record.completed) {
        void continueCompleted();
      }
    } else if (
      (status !== 'link_required' && status !== 'finish_required') ||
      recoveryFailed
    ) {
      if (isAuthenticated) {
        navigate(flow.record.destination || '/app', { replace: true });
      }
    }
    return () => {
      cancelled = true;
    };
    // Recovery is tied to this mounted flow, not to language changes.
  }, [flow, recovering, recoveryFailed, isAuthenticated, navigate, status]);

  const providerLabel = provider === 'apple' ? 'Apple' : 'Google';

  const continueAfterCompletion = async (data: SocialCompletionData, allowPhone: boolean) => {
    await getAccessToken({ refresh: true, force: true }).catch(() => null);
    if (!mounted.current) return;
    const next = flow.record.destination || returnTo;
    if (allowPhone && data?.promptAddPhone) {
      setPendingReturnTo(next);
      setAddPhoneOpen(true);
      return;
    }
    navigate(next, { replace: true });
  };

  const recoverAfterRedeemError = async (
    err: any,
    wasAuthenticated: boolean
  ): Promise<boolean> => {
    const code = err?.response?.data?.code;
    const networkError = !err?.response;
    if (flow.record.completed) {
      return Boolean(
        authenticatedRef.current ||
          (await getAccessToken({ refresh: true, force: true }).catch(() => null))
      );
    }
    // The server may have completed signup even if its response was lost.
    if ((networkError || code === 'TOKEN_EXPIRED') && !wasAuthenticated) {
      const token = await getAccessToken({ refresh: true, force: true }).catch(() => null);
      if (token) {
        flow.record = { ...flow.record, at: Date.now(), completed: true };
        saveSocialFlow(flow);
        return true;
      }
    }
    return false;
  };

  const handleSendLinkCode = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const token =
        status === 'link_required' ? initial.linkToken : initial.finishToken;
      await apiClient.post('/auth/social/link/start', {
        token,
        channel: manualLinkMode ? undefined : linkChannel,
        identifier: manualLinkMode ? manualIdentifier.trim() : undefined,
      });
      setLinkCodeSent(true);
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          (isFr
            ? 'Impossible d’envoyer le code. Veuillez réessayer.'
            : 'We couldn’t send the code. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmLink = async (e: React.FormEvent) => {
    e.preventDefault();
    return confirmLinkCode(linkCode.trim());
  };

  const confirmLinkCode = async (submittedCode: string) => {
    if (linkConfirmRef.current || submittedCode.length !== linkOtpLength) return;
    linkConfirmRef.current = true;
    setError(null);
    setSubmitting(true);
    webSocialSignIn.begin();
    const wasAuthenticated = isAuthenticated;
    try {
      const token =
        status === 'link_required' ? initial.linkToken : initial.finishToken;
      if (flow.record.completed) {
        if (await recoverAfterRedeemError(null, wasAuthenticated)) {
          navigate(flow.record.destination || returnTo, { replace: true });
          return;
        }
        throw new Error('Session unavailable');
      }
      const data = await redeemSocialOnce(flow, token, async () => {
        const response = await apiClient.post('/auth/social/link/confirm', {
          token,
          code: submittedCode,
          channel: manualLinkMode ? undefined : linkChannel,
          identifier: manualLinkMode ? manualIdentifier.trim() : undefined,
        });
        capturePostHogEvent?.('auth_link_completed', { provider, platform: 'web' });
        return response.data;
      });
      await continueAfterCompletion(data, false);
    } catch (err: any) {
      if (await recoverAfterRedeemError(err, wasAuthenticated)) {
        if (mounted.current) navigate(flow.record.destination || returnTo, { replace: true });
        return;
      }
      webSocialSignIn.end();
      if (mounted.current) {
        setError(
          err?.response?.data?.error ||
            (isFr
              ? 'Code invalide ou expiré. Veuillez réessayer.'
              : 'Invalid or expired code. Please try again.')
        );
      }
    } finally {
      linkConfirmRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  const handleDeclineLink = () => {
    capturePostHogEvent?.('auth_link_declined', { provider, platform: 'web' });
    navigate('/', { replace: true });
  };

  const handleFinishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim()) {
      setError(isFr ? 'Veuillez entrer votre prénom.' : 'Please enter your first name.');
      return;
    }
    setError(null);
    setSubmitting(true);
    webSocialSignIn.begin();
    const wasAuthenticated = isAuthenticated;
    try {
      if (flow.record.completed) {
        if (await recoverAfterRedeemError(null, wasAuthenticated)) {
          navigate(flow.record.destination || returnTo, { replace: true });
          return;
        }
        throw new Error('Session unavailable');
      }
      const data = await redeemSocialOnce(flow, initial.finishToken, async () => {
        const response = await apiClient.post('/auth/social/finish', {
          ...activeSignupLanguage(),
          finishToken: initial.finishToken,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          countryCode,
          persona,
          intent: initial.intent || undefined,
          businessActivities:
            persona === 'business' && presignup?.activities.length
              ? presignup.activities
              : undefined,
          businessName: persona === 'business' ? businessName.trim() || undefined : undefined,
          referralCode: referralCode.trim() || undefined,
          acceptedTerms: true,
        });
        return response.data;
      });
      await continueAfterCompletion(data, true);
    } catch (err: any) {
      if (await recoverAfterRedeemError(err, wasAuthenticated)) {
        if (mounted.current) navigate(flow.record.destination || returnTo, { replace: true });
        return;
      }
      webSocialSignIn.end();
      if (mounted.current) {
        setError(
          err?.response?.data?.error ||
            (isFr
              ? 'Impossible de finaliser l’inscription. Veuillez réessayer.'
              : 'Could not finish sign-up. Please try again.')
        );
      }
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  };

  const showingSignInLoading =
    recovering ||
    ((isLoading || isAuthenticated) &&
      (recoveryFailed ||
        (status !== 'link_required' &&
          status !== 'finish_required' &&
          status !== 'add_business' &&
          status !== 'confirm_required' &&
          status !== 'email_mismatch' &&
          !manualLinkMode)));

  return (
    <>
    <SocialSignupAddPhonePrompt
      open={addPhoneOpen}
      defaultCountry={countryCode}
      onDone={() => {
        flow.record = { ...flow.record, needsPhone: false };
        saveSocialFlow(flow);
        setAddPhoneOpen(false);
        navigate(pendingReturnTo || returnTo, { replace: true });
      }}
    />
    <Container maxWidth="sm" sx={{ py: { xs: 4, sm: 8 } }}>
      <Paper elevation={2} sx={{ p: { xs: 3, sm: 4 }, borderRadius: 3 }}>
        {showingSignInLoading ? (
          <LoadingPage
            opaque
            message={isFr ? 'Connexion en cours…' : 'Signing you in…'}
            subtitle={isFr ? 'Veuillez patienter' : 'Please wait'}
            showProgress
          />
        ) : !recoveryFailed && (status === 'link_required' || manualLinkMode) ? (
          <Stack spacing={2.5} component="form" onSubmit={handleConfirmLink}>
            <Typography variant="h5" fontWeight={700}>
              {manualLinkMode
                ? isFr
                  ? 'Associer à votre compte existant'
                  : 'Link to your existing account'
                : isFr
                ? 'Cet e-mail a déjà un compte'
                : 'This email already has an account'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {isFr
                ? `Pour protéger votre compte, confirmez qu’il s’agit bien de vous avec un code de vérification avant d’associer ${providerLabel}.`
                : `To protect your account, confirm it’s you with a verification code before linking ${providerLabel}.`}
            </Typography>

            {error && <Alert severity="error">{error}</Alert>}

            {manualLinkMode ? (
              <TextField
                label={isFr ? 'E-mail ou téléphone existant' : 'Existing email or phone'}
                value={manualIdentifier}
                onChange={(e) => setManualIdentifier(e.target.value)}
                fullWidth
                disabled={submitting || linkCodeSent}
              />
            ) : (
              availableChannels.length > 1 && (
                <RadioGroup
                  value={linkChannel}
                  onChange={(e) => setLinkChannel(e.target.value as 'email' | 'sms')}
                >
                  {availableChannels.includes('email') && (
                    <FormControlLabel
                      value="email"
                      control={<Radio />}
                      label={
                        isFr
                          ? `E-mail (${initial.maskedEmail || ''})`
                          : `Email (${initial.maskedEmail || ''})`
                      }
                    />
                  )}
                  {availableChannels.includes('sms') && (
                    <FormControlLabel
                      value="sms"
                      control={<Radio />}
                      label={`SMS (${initial.maskedPhone || ''})`}
                    />
                  )}
                </RadioGroup>
              )
            )}

            {!linkCodeSent ? (
              <Button
                type="button"
                variant="contained"
                fullWidth
                size="large"
                disabled={submitting}
                onClick={handleSendLinkCode}
              >
                {isFr ? 'Envoyer le code' : 'Send verification code'}
              </Button>
            ) : (
              <>
                {manualLinkMode && manualIdentifier.trim() ? (
                  <Typography variant="body2" color="text.secondary">
                    {isFr ? 'Code envoyé à ' : 'Code sent to '}
                    {formatOtpDestination(manualIdentifier, countryCode)}
                  </Typography>
                ) : null}
                <PinCodeFields
                  length={linkOtpLength}
                  value={linkCode}
                  onChange={(v) => {
                    setLinkCode(v);
                    setError(null);
                  }}
                  onComplete={(v) => void confirmLinkCode(v)}
                  disabled={submitting}
                  error={!!error}
                  autoFocus
                  autoCompleteOneTimeCode
                />
                <Button
                  type="submit"
                  variant="contained"
                  fullWidth
                  size="large"
                  disabled={submitting || linkCode.length !== linkOtpLength}
                >
                  {isFr ? 'Confirmer et associer' : 'Confirm & link account'}
                </Button>
              </>
            )}

            <Button
              type="button"
              variant="text"
              color="inherit"
              onClick={
                manualLinkMode
                  ? () => {
                      setManualLinkMode(false);
                      setLinkCodeSent(false);
                      setError(null);
                    }
                  : handleDeclineLink
              }
            >
              {manualLinkMode
                ? isFr
                  ? 'Retour'
                  : 'Back'
                : isFr
                ? 'Annuler'
                : 'Cancel'}
            </Button>
          </Stack>
         ) : !recoveryFailed && status === 'add_business' ? (
          <Stack spacing={2.5} data-testid="social-add-business">
            <Typography variant="h5" fontWeight={700}>
              {isFr
                ? 'Ajouter ' + (initial.businessName || 'votre commerce') + ' à votre compte ?'
                : 'Add ' + (initial.businessName || 'your business') + ' to your account?'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {isFr
                ? 'Vous êtes connecté. Souhaitez-vous ajouter ce commerce à votre compte existant ?'
                : 'You are signed in. Would you like to add this business to your existing account?'}
            </Typography>
            {error && <Alert severity="error">{error}</Alert>}
            <Button
              variant="contained"
              fullWidth
              size="large"
              disabled={addBizBusy}
              onClick={() => void handleApplyPendingBusiness()}
              data-testid="social-add-business-confirm"
            >
              {isFr ? 'Ajouter le commerce' : 'Add business'}
            </Button>
            <Button
              variant="outlined"
              fullWidth
              disabled={addBizBusy}
              onClick={() => {
                clearPresignup();
                navigate(initial.returnTo || '/app', { replace: true });
              }}
              data-testid="social-add-business-skip"
            >
              {isFr ? 'Pas maintenant' : 'Not now'}
            </Button>
          </Stack>
        ) : !recoveryFailed && status === 'email_mismatch' ? (
          <Stack spacing={2.5} data-testid="social-email-mismatch">
            <Typography variant="h5" fontWeight={700}>
              {isFr ? 'Quel e-mail voulez-vous utiliser ?' : 'Which email do you want to use?'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {isFr
                ? 'Vous avez saisi ' + (initial.typedEmail || '') + ', mais ' + providerLabel + ' a utilisé ' + (initial.email || '') + '.'
                : 'You entered ' + (initial.typedEmail || '') + ', while ' + providerLabel + ' signed in with ' + (initial.email || '') + '.'}
            </Typography>
            <Button
              variant="contained"
              fullWidth
              size="large"
              onClick={() => navigate('/signup?step=account', { replace: true })}
            >
              {isFr ? 'Continuer avec ' + (initial.email || providerLabel) : 'Continue with ' + (initial.email || providerLabel)}
            </Button>
            <Button
              variant="outlined"
              fullWidth
              onClick={() => navigate('/signup?step=account', { replace: true })}
            >
              {isFr ? 'Utiliser mon e-mail saisi' : 'Use my typed email'}
            </Button>
          </Stack>
        ) : !recoveryFailed && status === 'confirm_required' && confirmStage !== 'finish' ? (
          confirmStage === 'confirm' ? (
            <Stack spacing={2.5} data-testid="social-confirm-required">
              <Typography variant="h5" fontWeight={700}>
                {isFr ? 'Nouveau sur Rendasua ?' : 'New to Rendasua?'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {isFr
                  ? 'Créer votre compte avec ' + (initial.email || providerLabel)
                  : 'Create your account as ' + (initial.email || providerLabel)}
              </Typography>
              <Button
                variant="contained"
                fullWidth
                size="large"
                onClick={() => setConfirmStage('persona')}
                data-testid="social-confirm-create"
              >
                {isFr ? 'Continuer' : 'Continue'}
              </Button>
              <Button
                variant="text"
                fullWidth
                onClick={() => setManualLinkMode(true)}
                data-testid="social-confirm-link-phone"
              >
                {isFr
                  ? 'J’ai déjà un compte avec mon téléphone'
                  : 'I already have an account with my phone'}
              </Button>
            </Stack>
          ) : (
            <Stack spacing={2} data-testid="social-confirm-persona">
              <Typography variant="h5" fontWeight={700}>
                {isFr ? 'Comment voulez-vous utiliser Rendasua ?' : 'How do you want to use Rendasua?'}
              </Typography>
              <Button
                variant="outlined"
                fullWidth
                size="large"
                onClick={() => {
                  setPersona('client');
                  setConfirmStage('finish');
                }}
              >
                {isFr ? 'Acheteurs — Acheter ou louer' : 'Shoppers — Buy or rent'}
              </Button>
              <Button
                variant="outlined"
                fullWidth
                size="large"
                onClick={() => navigate('/signup?intent=business', { replace: true })}
              >
                {isFr ? 'Entreprises — Vendre sur Rendasua' : 'Businesses — Sell on Rendasua'}
              </Button>
              <Button
                variant="outlined"
                fullWidth
                size="large"
                onClick={() => {
                  setPersona('agent');
                  setConfirmStage('finish');
                }}
              >
                {isFr ? 'Agents — Livrer et gagner' : 'Agents — Deliver and earn'}
              </Button>
            </Stack>
          )
        ) : !recoveryFailed && (status === 'finish_required' || (status === 'confirm_required' && confirmStage === 'finish')) ? (
          <Stack spacing={2.5} component="form" onSubmit={handleFinishSubmit}>
            <Typography variant="h5" fontWeight={700}>
              {isFr ? 'Finalisez votre inscription' : 'Finish setting up your account'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {isFr
                ? `Connecté avec ${providerLabel}. Quelques informations suffisent pour commencer.`
                : `Signed in with ${providerLabel}. Just a few details to get started.`}
            </Typography>

            {error && <Alert severity="error">{error}</Alert>}

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label={isFr ? 'Prénom' : 'First name'}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                fullWidth
              />
              <TextField
                label={isFr ? 'Nom' : 'Last name'}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                fullWidth
              />
            </Stack>

            <FormControl fullWidth>
              <InputLabel>{isFr ? 'Pays' : 'Country'}</InputLabel>
              <Select
                value={countryCode}
                label={isFr ? 'Pays' : 'Country'}
                onChange={(e) => setCountryCode(String(e.target.value))}
              >
                {COUNTRIES.map((c) => (
                  <MenuItem key={c.code} value={c.code}>
                    <Box component="span" aria-hidden="true" sx={{ mr: 1 }}>
                      {isoToFlagEmoji(c.code)}
                    </Box>
                    {isFr ? c.labelFr : c.labelEn}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            {!roleKnown && (
            <FormControl fullWidth>
              <InputLabel>{isFr ? 'Je souhaite' : 'I want to'}</InputLabel>
              <Select
                value={persona}
                label={isFr ? 'Je souhaite' : 'I want to'}
                onChange={(e) =>
                  setPersona(e.target.value as 'client' | 'business' | 'agent')
                }
              >
                <MenuItem value="client">
                  {isFr ? 'Acheter ou louer' : 'Shop or rent'}
                </MenuItem>
                <MenuItem value="business">
                  {isFr ? 'Vendre en tant que boutique' : 'Sell as a business'}
                </MenuItem>
                <MenuItem value="agent">
                  {isFr ? 'Livrer en tant qu’agent' : 'Deliver as an agent'}
                </MenuItem>
              </Select>
            </FormControl>
            )}

            {persona === 'business' && (
              <TextField
                label={isFr ? 'Nom de la boutique' : 'Store name'}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                fullWidth
              />
            )}

            <TextField
              label={isFr ? 'Code de parrainage (optionnel)' : 'Referral code (optional)'}
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value)}
              fullWidth
            />


            <Button
              type="submit"
              variant="contained"
              fullWidth
              size="large"
              disabled={submitting}
            >
              {isFr ? 'Créer mon compte' : 'Create my account'}
            </Button>

            <SignupConsentNotice />

            <Box textAlign="center">
              <Button
                type="button"
                variant="text"
                size="small"
                onClick={() => {
                  setManualLinkMode(true);
                  setError(null);
                }}
              >
                {isFr
                  ? 'Vous avez déjà un compte ? Connectez-vous pour l’associer'
                  : 'Already have an account? Log in to link'}
              </Button>
            </Box>
          </Stack>
        ) : (
          <Stack spacing={2.5}>
            <Typography variant="h5" fontWeight={700}>
              {isFr ? 'Connexion interrompue' : 'Sign-in could not be completed'}
            </Typography>
            <Alert severity="error">
              {isFr
                ? 'La connexion sociale a échoué ou a été annulée. Veuillez réessayer.'
                : 'Social sign-in failed or was cancelled. Please try again.'}
            </Alert>
            <Button variant="contained" onClick={() => navigate('/', { replace: true })}>
              {isFr ? 'Retour à l’accueil' : 'Back to home'}
            </Button>
          </Stack>
        )}
      </Paper>
    </Container>
    </>
  );
};

export default SocialAuthResultPage;


