import {
  Alert,
  Box,
  Button,
  Checkbox,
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
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SocialSignupAddPhonePrompt } from '../auth/SocialSignupAddPhonePrompt';
import { useNavigate } from 'react-router-dom';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useApiClient } from '../../hooks/useApiClient';
import { capturePostHogEvent } from '../../utils/posthog';
import { loadPresignup } from '../signup/presignup/presignupStorage';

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

function parseFragment(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const raw = window.location.hash.replace(/^#/, '');
  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  params.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

function intentToPersona(intent?: string): 'client' | 'business' | 'agent' {
  const v = (intent || '').toLowerCase();
  if (v.includes('business') || v.includes('sell') || v.includes('rent_out')) return 'business';
  if (v.includes('agent') || v.includes('deliver')) return 'agent';
  return 'client';
}

export const SocialAuthResultPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const { getAccessToken } = useSessionAuth();

  const initial = useMemo(() => parseFragment(), []);
  const status = initial.status || 'error';
  const provider = initial.provider || 'google';
  const returnTo = initial.returnTo || '/app';

  useEffect(() => {
    // Clear sensitive fragment tokens from browser history immediately
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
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
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const providerLabel = provider === 'apple' ? 'Apple' : 'Google';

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
    setError(null);
    setSubmitting(true);
    try {
      const token =
        status === 'link_required' ? initial.linkToken : initial.finishToken;
      const { data } = await apiClient.post('/auth/social/link/confirm', {
        token,
        code: linkCode.trim(),
        channel: manualLinkMode ? undefined : linkChannel,
        identifier: manualLinkMode ? manualIdentifier.trim() : undefined,
      });
      capturePostHogEvent?.('auth_link_completed', { provider, platform: 'web' });
      await getAccessToken({ refresh: true, force: true }).catch(() => null);
      navigate(data?.returnTo || returnTo, { replace: true });
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          (isFr
            ? 'Code invalide ou expiré. Veuillez réessayer.'
            : 'Invalid or expired code. Please try again.')
      );
    } finally {
      setSubmitting(false);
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
    if (!acceptedTerms) {
      setError(
        isFr
          ? 'Veuillez accepter les conditions d’utilisation.'
          : 'Please accept the terms of service.'
      );
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const { data } = await apiClient.post('/auth/social/finish', {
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
      await getAccessToken({ refresh: true, force: true }).catch(() => null);
      const next = data?.returnTo || returnTo;
      if (data?.promptAddPhone) {
        setPendingReturnTo(next);
        setAddPhoneOpen(true);
        return;
      }
      navigate(next, { replace: true });
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          (isFr
            ? 'Impossible de finaliser l’inscription. Veuillez réessayer.'
            : 'Could not finish sign-up. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
    <SocialSignupAddPhonePrompt
      open={addPhoneOpen}
      defaultCountry={countryCode}
      onDone={() => {
        setAddPhoneOpen(false);
        navigate(pendingReturnTo || returnTo, { replace: true });
      }}
    />
    <Container maxWidth="sm" sx={{ py: { xs: 4, sm: 8 } }}>
      <Paper elevation={2} sx={{ p: { xs: 3, sm: 4 }, borderRadius: 3 }}>
        {status === 'link_required' || manualLinkMode ? (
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
                <TextField
                  label={isFr ? 'Code à 4 chiffres' : '4-digit code'}
                  value={linkCode}
                  onChange={(e) => setLinkCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  inputProps={{ inputMode: 'numeric', maxLength: 8 }}
                  fullWidth
                  autoFocus
                />
                <Button
                  type="submit"
                  variant="contained"
                  fullWidth
                  size="large"
                  disabled={submitting || linkCode.length < 4}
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
        ) : status === 'finish_required' ? (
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

            <FormControlLabel
              control={
                <Checkbox
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                />
              }
              label={
                isFr
                  ? 'J’accepte les conditions d’utilisation et la politique de confidentialité.'
                  : 'I accept the Terms of Service and Privacy Policy.'
              }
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


