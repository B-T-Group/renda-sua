import { ArrowBack, ArrowForward, Check } from '@mui/icons-material';
import DirectionsBikeOutlined from '@mui/icons-material/DirectionsBikeOutlined';
import EmailOutlined from '@mui/icons-material/EmailOutlined';
import KeyOutlined from '@mui/icons-material/VpnKeyOutlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import RestaurantOutlined from '@mui/icons-material/RestaurantOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Container,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  Link,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useMarket } from '../../../contexts/MarketContext';
import { useSessionAuth } from '../../../contexts/SessionAuthContext';
import { swiftRadius } from '../../../theme/themeUtils';
import {
  applyServerSignupDraft,
  completeManualSignupDraft,
  deleteServerSignupDraft,
  identifyManualSignup,
  saveServerSignupDraft,
  verifyExistingLoginOtp,
  verifyManualSignupCode,
} from '../../../utils/signupDraftApi';
import LoginMethodDialog from '../../auth/LoginMethodDialog';
import SocialAuthButtons from '../../auth/SocialAuthButtons';
import { BrandIntro } from '../../brandIntro/BrandIntro';
import type { BrandIntroAudience } from '../../brandIntro/brandIntroSlides';
import { PreSignupAddressStep } from './PreSignupAddressStep';
import {
  clearPresignup,
  intentForChoice,
  loadPresignup,
  savePresignup,
  type PresignupAgentFocus,
  type BusinessActivity,
  type PresignupChoice,
  type PresignupRole,
  type PresignupStage,
} from './presignupStorage';

type Stage =
  | PresignupStage
  | 'manualIdentifier'
  | 'manualCode'
  | 'manualName'
  | 'addBusiness';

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

const POSTAL_REQUIRED_COUNTRIES = new Set(['CA', 'US', 'FR']);

type Props = {
  initialStage: PresignupStage;
  initialChoice: PresignupChoice;
  resumeDraft?: PresignupChoice | null;
  onEmailPhone?: (choice: PresignupChoice) => void;
  onReturnToWelcome?: () => void;
  onSkip?: () => void;
  onWelcomeBack?: () => void;
  welcomeBackToLogin?: boolean;
};

type ActivityCard = {
  id: BusinessActivity;
  titleKey: string;
  title: string;
  subKey: string;
  sub: string;
  Icon: typeof StorefrontOutlined;
};

const ACTIVITIES: ActivityCard[] = [
  {
    id: 'store',
    titleKey: 'presignup.actStore',
    title: 'Store items',
    subKey: 'presignup.actStoreSub',
    sub: 'Products, fashion, electronics, groceries',
    Icon: StorefrontOutlined,
  },
  {
    id: 'restaurant',
    titleKey: 'presignup.actRestaurant',
    title: 'Restaurant or meals',
    subKey: 'presignup.actRestaurantSub',
    sub: 'Prepared food and takeaway',
    Icon: RestaurantOutlined,
  },
  {
    id: 'rentals',
    titleKey: 'presignup.actRentals',
    title: 'Item rentals',
    subKey: 'presignup.actRentalsSub',
    sub: 'Cars, equipment, event gear',
    Icon: KeyOutlined,
  },
];

const AGENT_FOCUSES: Array<{
  id: Exclude<PresignupAgentFocus, ''>;
  titleKey: string;
  title: string;
  subKey: string;
  sub: string;
  Icon: typeof DirectionsBikeOutlined;
}> = [
  {
    id: 'delivery',
    titleKey: 'presignup.agentDeliveries',
    title: 'Deliver orders',
    subKey: 'presignup.agentDeliveriesSub',
    sub: 'Pick up and deliver packages in your area',
    Icon: DirectionsBikeOutlined,
  },
  {
    id: 'commercial',
    titleKey: 'presignup.agentReferrals',
    title: 'Refer businesses',
    subKey: 'presignup.agentReferralsSub',
    sub: 'Bring stores onto Rendasua and earn on sales',
    Icon: StorefrontOutlined,
  },
  {
    id: 'both',
    titleKey: 'presignup.agentBoth',
    title: 'Both',
    subKey: 'presignup.agentBothSub',
    sub: 'Deliver orders and refer businesses',
    Icon: LocalShippingOutlined,
  },
];

const iconBoxSx = {
  width: 56,
  height: 56,
  borderRadius: '14px',
  bgcolor: 'rgba(37, 99, 235, 0.10)',
  color: 'primary.main',
  display: 'grid',
  placeItems: 'center',
  flexShrink: 0,
};

const cardSx = {
  width: '100%',
  textAlign: 'left',
  p: 2,
  borderRadius: '16px',
  border: '1.5px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
  display: 'flex',
  alignItems: 'center',
  gap: 2,
  transition: 'border-color 140ms ease, background-color 140ms ease',
  '&:hover': { borderColor: 'primary.main' },
};

const AUDIENCE_TO_ROLE: Record<BrandIntroAudience, PresignupRole> = { business: 'business', agent: 'agent', shopper: 'client' };

export const PreSignupFlow: React.FC<Props> = ({
  initialStage,
  initialChoice,
  resumeDraft,
  onReturnToWelcome,
  onSkip,
  onWelcomeBack,
  welcomeBackToLogin = false,
}) => {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const navigate = useNavigate();
  const { getAccessToken } = useSessionAuth();
  const { selectedMarket } = useMarket();
  const marketCountryCode = selectedMarket?.countryCode;
  const countryName = selectedMarket?.name;

  const [showResume, setShowResume] = useState(
    Boolean(resumeDraft && initialStage === 'role')
  );
  const [stage, setStage] = useState<Stage>(initialStage);
  const [choice, setChoice] = useState<PresignupChoice>(() => ({
    ...initialChoice,
    country: initialChoice.country || marketCountryCode || 'CM',
  }));
  const [nameError, setNameError] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [termsError, setTermsError] = useState(false);
  const [referralOpen, setReferralOpen] = useState(
    Boolean(initialChoice.referralCode)
  );
  const [loginOpen, setLoginOpen] = useState(false);

  const [identifier, setIdentifier] = useState(initialChoice.typedEmail || '');
  const [code, setCode] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [manualMode, setManualMode] = useState<'new_account' | 'existing_account'>(
    'new_account'
  );
  const [flowId, setFlowId] = useState<string | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [addBizBusy, setAddBizBusy] = useState(false);

  const selectedCountry = choice.country || marketCountryCode || 'CM';
  const postalCodeRequired = POSTAL_REQUIRED_COUNTRIES.has(
    selectedCountry.toUpperCase()
  );

  useEffect(() => {
    if (stage === 'role') return;
    const persistStage: PresignupStage =
      stage === 'activities' ||
      stage === 'businessName' ||
      stage === 'storeAddress' ||
      stage === 'agentFocus' ||
      stage === 'account'
        ? stage
        : 'account';
    savePresignup({ ...choice, stage: persistStage });
  }, [choice, stage]);

  const syncServerDraft = useCallback(
    async (override?: Partial<PresignupChoice>): Promise<string | undefined> => {
      const merged: PresignupChoice = { ...choice, ...override };
      try {
        const res = await saveServerSignupDraft({
          draftId: merged.draftId,
          persona: merged.role,
          country: (merged.country || selectedCountry).toUpperCase(),
          language: isFr ? 'fr' : 'en',
          activities:
            merged.role === 'business' && merged.activities.length > 0
              ? merged.activities
              : undefined,
          businessName:
            merged.role === 'business' && merged.businessName.trim()
              ? merged.businessName.trim()
              : undefined,
          storeLocation:
            merged.role === 'business' &&
            merged.storeLocation?.street?.trim() &&
            merged.storeLocation?.city?.trim() &&
            merged.storeLocation?.region?.trim()
              ? {
                  street: merged.storeLocation.street.trim(),
                  city: merged.storeLocation.city.trim(),
                  region: merged.storeLocation.region.trim(),
                  postal_code: merged.storeLocation.postal_code?.trim() || undefined,
                  latitude: merged.storeLocation.latitude,
                  longitude: merged.storeLocation.longitude,
                }
              : undefined,
          agentFocus:
            merged.role === 'agent' && merged.agentFocus
              ? merged.agentFocus
              : undefined,
          referralCode: merged.referralCode.trim() || undefined,
          acceptedTerms: Boolean(merged.acceptedTerms),
          typedEmail: merged.typedEmail?.trim() || undefined,
        });
        if (res.draftId && res.draftId !== choice.draftId) {
          setChoice((prev) => ({ ...prev, ...override, draftId: res.draftId }));
        }
        return res.draftId;
      } catch {
        return merged.draftId;
      }
    },
    [choice, isFr, selectedCountry]
  );

  const seller = choice.role === 'business';
  const agent = choice.role === 'agent';

  const progress = useMemo(() => {
    if (stage === 'role') return { step: 1, total: 1 };
    if (seller) {
      const map: Record<Stage, number> = {
        role: 1,
        activities: 2,
        businessName: 3,
        storeAddress: 4,
        agentFocus: 2,
        account: 5,
        manualIdentifier: 5,
        manualCode: 5,
        manualName: 5,
        addBusiness: 5,
      };
      return { step: map[stage], total: 5 };
    }
    if (agent) {
      const map: Record<Stage, number> = {
        role: 1,
        activities: 2,
        businessName: 2,
        storeAddress: 2,
        agentFocus: 2,
        account: 3,
        manualIdentifier: 3,
        manualCode: 3,
        manualName: 3,
        addBusiness: 3,
      };
      return { step: map[stage], total: 3 };
    }
    return { step: 2, total: 2 };
  }, [agent, seller, stage]);

  const selectRole = (role: PresignupRole) => {
    setShowResume(false);
    setChoice((c) => ({
      ...c,
      role,
      activities: role === 'business' ? c.activities : [],
      businessName: role === 'business' ? c.businessName : '',
      storeLocation: role === 'business' ? c.storeLocation : null,
      agentFocus: role === 'agent' ? c.agentFocus || 'both' : undefined,
      country: c.country || selectedCountry,
    }));
    if (role === 'business') setStage('activities');
    else if (role === 'agent') setStage('agentFocus');
    else setStage('account');
  };

  const toggleActivity = (id: BusinessActivity) => {
    setChoice((c) => ({
      ...c,
      activities: c.activities.includes(id)
        ? c.activities.filter((x) => x !== id)
        : [...c.activities, id],
    }));
  };

  const returnToWelcome = () => {
    clearPresignup();
    onReturnToWelcome?.();
    setStage('role');
  };

  const goBack = () => {
    setManualError(null);
    if (stage === 'manualName') return setStage('manualCode');
    if (stage === 'manualCode') return setStage('manualIdentifier');
    if (stage === 'manualIdentifier') return setStage('account');
    if (stage === 'account') {
      if (seller) return setStage('storeAddress');
      if (agent) return setStage('agentFocus');
      return returnToWelcome();
    }
    if (stage === 'storeAddress') return setStage('businessName');
    if (stage === 'businessName') return setStage('activities');
    return returnToWelcome();
  };

  const handleResumeContinue = () => {
    if (!resumeDraft) return;
    setShowResume(false);
    setChoice(resumeDraft);
    if (resumeDraft.role === 'business') {
      if (resumeDraft.activities.length === 0) setStage('activities');
      else if (!resumeDraft.businessName.trim()) setStage('businessName');
      else if (!resumeDraft.storeLocation?.street?.trim()) setStage('storeAddress');
      else setStage('account');
    } else if (resumeDraft.role === 'agent') {
      setStage(resumeDraft.agentFocus ? 'account' : 'agentFocus');
    } else {
      setStage('account');
    }
  };

  const handleResumeStartOver = async () => {
    if (resumeDraft?.draftId) {
      await deleteServerSignupDraft(resumeDraft.draftId).catch(() => undefined);
    }
    clearPresignup();
    setShowResume(false);
    setStage('role');
  };

  const validateStoreAddressAndContinue = async () => {
    const loc = choice.storeLocation;
    if (!loc?.street?.trim() || !loc?.city?.trim() || !loc?.region?.trim()) {
      setAddressError(
        t(
          'presignup.addressIncomplete',
          'Enter your street address, region and city.'
        )
      );
      return;
    }
    if (postalCodeRequired && !loc.postal_code?.trim()) {
      setAddressError(
        t('presignup.postalRequired', 'Postal code is required for this country.')
      );
      return;
    }
    setAddressError(null);
    await syncServerDraft();
    setStage('account');
  };

  const handleBeforeSocialStart = async (): Promise<string | null> => {
    if (!choice.acceptedTerms) {
      setTermsError(true);
      return null;
    }
    setTermsError(false);
    const id = await syncServerDraft({ acceptedTerms: true });
    return id ?? '';
  };

  const handleStartManual = async () => {
    if (!choice.acceptedTerms) {
      setTermsError(true);
      return;
    }
    setTermsError(false);
    setManualError(null);
    await syncServerDraft({ acceptedTerms: true });
    setStage('manualIdentifier');
  };

  const handleManualIdentifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed) {
      setManualError(
        t('presignup.enterEmailOrPhone', 'Enter your email or phone number.')
      );
      return;
    }
    setManualBusy(true);
    setManualError(null);
    try {
      const nextDraftId = await syncServerDraft({
        acceptedTerms: true,
        typedEmail: trimmed.includes('@') ? trimmed : undefined,
      });
      const res = await identifyManualSignup(trimmed, nextDraftId);
      setManualMode(res.status);
      setFlowId(res.flowId || null);
      setAttemptId(res.attemptId || null);
      setCode('');
      setStage('manualCode');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })
          ?.response?.data?.message ||
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error ||
        (err as Error)?.message ||
        t('presignup.sendCodeFailed', 'Could not send verification code.');
      setManualError(msg);
    } finally {
      setManualBusy(false);
    }
  };

  const handleManualCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length < 4) return;
    setManualBusy(true);
    setManualError(null);
    try {
      if (manualMode === 'existing_account') {
        const trimmedId = identifier.trim();
        await verifyExistingLoginOtp(
          trimmedId.includes('@')
            ? { email: trimmedId, otp: code.trim() }
            : { phone_number: trimmedId, otp: code.trim() }
        );
        await getAccessToken({ refresh: true, force: true }).catch(() => null);
        if (seller && choice.draftId && choice.businessName.trim()) {
          setStage('addBusiness');
        } else {
          clearPresignup();
          navigate('/app', { replace: true });
        }
      } else {
        if (!attemptId) {
          setManualError(t('presignup.codeExpired', 'Code session expired. Try again.'));
          return;
        }
        const verified = await verifyManualSignupCode(attemptId, code.trim());
        setFlowId(verified.flowId);
        setStage('manualName');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })
          ?.response?.data?.message ||
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error ||
        (err as Error)?.message ||
        t('presignup.invalidCode', 'Invalid or expired code.');
      setManualError(msg);
    } finally {
      setManualBusy(false);
    }
  };

  const handleManualCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim() || !flowId) return;
    setManualBusy(true);
    setManualError(null);
    try {
      const draftId = choice.draftId || (await syncServerDraft({ acceptedTerms: true }));
      if (!draftId) {
        setManualError(t('presignup.draftMissing', 'Could not load signup draft.'));
        return;
      }
      await completeManualSignupDraft({
        flowId,
        draftId,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        accept_terms: true,
      });
      await getAccessToken({ refresh: true, force: true }).catch(() => null);
      clearPresignup();
      navigate('/app', {
        replace: true,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })
          ?.response?.data?.message ||
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error ||
        (err as Error)?.message ||
        t('presignup.completeFailed', 'Could not finish creating your account.');
      setManualError(msg);
    } finally {
      setManualBusy(false);
    }
  };

  const handleApplyBusinessToExisting = async () => {
    if (!choice.draftId) {
      clearPresignup();
      navigate('/app', { replace: true });
      return;
    }
    setAddBizBusy(true);
    setManualError(null);
    try {
      await applyServerSignupDraft(null, choice.draftId);
      clearPresignup();
      navigate('/app', { replace: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })
          ?.response?.data?.message ||
        (err as Error)?.message ||
        t('presignup.addBusinessFailed', 'Could not add business to your account.');
      setManualError(msg);
    } finally {
      setAddBizBusy(false);
    }
  };

  const roleLabel =
    choice.role === 'business'
      ? choice.businessName.trim() || t('presignup.roleSell', 'Sell')
      : choice.role === 'agent'
      ? t('presignup.roleDeliver', 'Deliver and earn')
      : t('presignup.roleBuy', 'Buy or rent');

  const activityLabel = choice.activities
    .map((id) => {
      const card = ACTIVITIES.find((a) => a.id === id);
      return card ? t(card.titleKey, card.title) : '';
    })
    .filter(Boolean)
    .join(', ');

  const title = (text: string) => (
    <Typography
      variant="h4"
      component="h1"
      sx={{
        fontWeight: 700,
        letterSpacing: '-0.02em',
        lineHeight: 1.15,
        fontSize: { xs: '1.65rem', sm: '1.95rem' },
      }}
    >
      {text}
    </Typography>
  );

  const loginLink = (
    <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 3 }}>
      {t('presignup.haveAccount', 'Already have an account?')}{' '}
      <Button
        variant="text"
        size="small"
        onClick={() => setLoginOpen(true)}
        data-testid="presignup-login-link"
        sx={{
          textTransform: 'none',
          fontWeight: 700,
          p: 0,
          minWidth: 0,
          verticalAlign: 'baseline',
        }}
      >
        {t('presignup.logIn', 'Log in')}
      </Button>
    </Typography>
  );

  const countrySelect = (
    <FormControl fullWidth size="small" sx={{ bgcolor: 'background.paper' }}>
      <InputLabel id="presignup-country-label">
        {t('presignup.countryLabel', 'Country')}
      </InputLabel>
      <Select
        labelId="presignup-country-label"
        label={t('presignup.countryLabel', 'Country')}
        value={selectedCountry}
        onChange={(e) =>
          setChoice((c) => ({ ...c, country: String(e.target.value) }))
        }
        data-testid="presignup-country-select"
      >
        {COUNTRIES.map((c) => (
          <MenuItem key={c.code} value={c.code}>
            {isFr ? c.labelFr : c.labelEn}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );

  const referralDisclosure = (
    <Box sx={{ mt: 2 }}>
      {referralOpen ? (
        <TextField
          fullWidth
          size="small"
          label={t('presignup.referralLabel', 'Referral code (optional)')}
          value={choice.referralCode}
          onChange={(e) =>
            setChoice((c) => ({
              ...c,
              referralCode: e.target.value.toUpperCase(),
            }))
          }
          inputProps={{ maxLength: 6, 'data-testid': 'presignup-referral' }}
          sx={{ bgcolor: 'background.paper' }}
        />
      ) : (
        <Button
          onClick={() => setReferralOpen(true)}
          data-testid="presignup-referral-link"
          sx={{ textTransform: 'none', fontWeight: 600, px: 0 }}
        >
          {t('presignup.haveReferral', 'Have a referral code?')}
        </Button>
      )}
    </Box>
  );

  if (stage === 'role') {
    return (
      <>
        {showResume && resumeDraft && (
          <Container maxWidth="sm" sx={{ pt: 2 }}>
            <Paper
              variant="outlined"
              data-testid="presignup-resume-banner"
              sx={{ p: 2, borderRadius: 3, borderColor: 'primary.main' }}
            >
              <Typography variant="subtitle1" fontWeight={700}>
                {t('presignup.resumeTitle', 'Continue where you left off?')}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {resumeDraft.businessName
                  ? t(
                      'presignup.resumeBusinessBody',
                      'You started setting up {{name}}.',
                      { name: resumeDraft.businessName }
                    )
                  : t(
                      'presignup.resumeGenericBody',
                      'Your signup progress is saved.'
                    )}
              </Typography>
              <Stack direction="row" spacing={1}>
                <Button
                  variant="contained"
                  size="small"
                  onClick={handleResumeContinue}
                  data-testid="presignup-resume-continue"
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                >
                  {t('presignup.resumeContinue', 'Continue signup')}
                </Button>
                <Button
                  variant="text"
                  size="small"
                  onClick={() => void handleResumeStartOver()}
                  data-testid="presignup-resume-reset"
                  sx={{ textTransform: 'none' }}
                >
                  {t('presignup.resumeStartOver', 'Start over')}
                </Button>
              </Stack>
            </Paper>
          </Container>
        )}
        <BrandIntro
          onSelectAudience={(audience) => selectRole(AUDIENCE_TO_ROLE[audience])}
          onLogin={() => setLoginOpen(true)}
          onSkip={onSkip ?? (() => undefined)}
          onBack={welcomeBackToLogin ? () => setLoginOpen(true) : onWelcomeBack}
        />
        <LoginMethodDialog open={loginOpen} onClose={() => setLoginOpen(false)} />
      </>
    );
  }

  return (
    <Box
      sx={{
        minHeight: 'calc(100vh - 64px)',
        bgcolor: 'background.default',
        py: { xs: 2, sm: 4 },
        px: 2,
      }}
    >
      <Container maxWidth="sm" disableGutters>
        <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 44, mb: 1 }}>
          {stage !== 'addBusiness' && (
            <IconButton
              aria-label={t('common.back', 'Back')}
              onClick={goBack}
              data-testid="presignup-back"
              edge="start"
            >
              <ArrowBack />
            </IconButton>
          )}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ ml: 'auto', fontWeight: 600 }}
          >
            {t('presignup.stepOf', 'Step {{current}} of {{total}}', { current: progress.step, total: progress.total })}
          </Typography>
        </Box>

        <Box sx={{ maxWidth: 460, mx: 'auto', borderRadius: swiftRadius.card }}>
          {stage === 'activities' && (
            <Box data-testid="presignup-activities">
              {title(t('presignup.activitiesTitle', 'What do you offer?'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t('presignup.activitiesSubtitle', 'Pick all that apply.')}
              </Typography>
              <Stack spacing={1.5}>
                {ACTIVITIES.map((a) => {
                  const on = choice.activities.includes(a.id);
                  const label = t(a.titleKey, a.title);
                  return (
                    <ButtonBase
                      key={a.id}
                      onClick={() => toggleActivity(a.id)}
                      aria-pressed={on}
                      data-testid={'presignup-activity-' + a.id}
                      sx={{
                        ...cardSx,
                        borderColor: on ? 'primary.main' : 'divider',
                        bgcolor: on
                          ? 'rgba(37, 99, 235, 0.06)'
                          : 'background.paper',
                        borderWidth: on ? '2px' : '1.5px',
                      }}
                    >
                      <Box sx={iconBoxSx}>
                        <a.Icon sx={{ fontSize: 30 }} />
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 700, fontSize: 18 }}>
                          {label}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {t(a.subKey, a.sub)}
                        </Typography>
                      </Box>
                      <Box
                        aria-hidden
                        sx={{
                          width: 24,
                          height: 24,
                          borderRadius: '6px',
                          border: '2px solid',
                          borderColor: on ? 'primary.main' : 'divider',
                          bgcolor: on ? 'primary.main' : 'transparent',
                          color: '#fff',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        {on ? <Check sx={{ fontSize: 18 }} /> : null}
                      </Box>
                    </ButtonBase>
                  );
                })}
              </Stack>
              <Typography
                variant="body2"
                color="text.secondary"
                align="center"
                sx={{ mt: 2 }}
              >
                {t(
                  'presignup.oneAccount',
                  'One account for all the activities you choose.'
                )}
              </Typography>
              <Button
                variant="contained"
                size="large"
                fullWidth
                endIcon={<ArrowForward />}
                disabled={choice.activities.length === 0}
                onClick={() => setStage('businessName')}
                data-testid="presignup-activities-continue"
                sx={{
                  mt: 2.5,
                  py: 1.4,
                  borderRadius: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: 16,
                }}
              >
                {t('presignup.continue', 'Continue')}
              </Button>
            </Box>
          )}

          {stage === 'businessName' && (
            <Box
              data-testid="presignup-businessName"
              component="form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!choice.businessName.trim()) {
                  setNameError(true);
                  return;
                }
                void syncServerDraft();
                setStage('storeAddress');
              }}
            >
              {title(t('presignup.nameTitle', 'What is your business name?'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t(
                  'presignup.nameHelper',
                  'This is the name your customers will see.'
                )}
              </Typography>
              <Stack spacing={2}>
                <TextField
                  fullWidth
                  autoFocus
                  value={choice.businessName}
                  onChange={(e) => {
                    setChoice((c) => ({ ...c, businessName: e.target.value }));
                    if (nameError) setNameError(false);
                  }}
                  label={t('presignup.nameLabel', 'Business name')}
                  error={nameError}
                  helperText={
                    nameError
                      ? t('presignup.nameRequired', 'Enter your business name.')
                      : ' '
                  }
                  inputProps={{
                    maxLength: 120,
                    'data-testid': 'presignup-business-name',
                  }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      fontSize: 20,
                      py: 0.5,
                      bgcolor: 'background.paper',
                    },
                  }}
                />
                {countrySelect}
              </Stack>
              <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                endIcon={<ArrowForward />}
                data-testid="presignup-name-continue"
                sx={{
                  mt: 2.5,
                  py: 1.4,
                  borderRadius: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: 16,
                }}
              >
                {t('presignup.continue', 'Continue')}
              </Button>
            </Box>
          )}

          {stage === 'storeAddress' && (
            <Box data-testid="presignup-storeAddress">
              {title(t('presignup.addressTitle', 'Where is your store?'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t(
                  'presignup.addressHelper',
                  'Used for pickup and showing nearby customers.'
                )}
              </Typography>
              <PreSignupAddressStep
                country={selectedCountry}
                postalCodeRequired={postalCodeRequired}
                value={choice.storeLocation}
                onChange={(next) => {
                  setChoice((c) => ({ ...c, storeLocation: next }));
                  if (addressError) setAddressError(null);
                }}
                error={addressError}
              />
              {referralDisclosure}
              <Button
                variant="contained"
                size="large"
                fullWidth
                endIcon={<ArrowForward />}
                onClick={() => void validateStoreAddressAndContinue()}
                data-testid="presignup-address-continue"
                sx={{
                  mt: 2.5,
                  py: 1.4,
                  borderRadius: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: 16,
                }}
              >
                {t('presignup.continue', 'Continue')}
              </Button>
            </Box>
          )}

          {stage === 'agentFocus' && (
            <Box data-testid="presignup-agentFocus">
              {title(t('presignup.agentFocusTitle', 'How do you want to earn?'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t(
                  'presignup.agentFocusSubtitle',
                  'You can change this anytime.'
                )}
              </Typography>
              <Stack spacing={1.5} sx={{ mb: 2.5 }}>
                {AGENT_FOCUSES.map((opt) => {
                  const on = (choice.agentFocus || 'both') === opt.id;
                  return (
                    <ButtonBase
                      key={opt.id}
                      onClick={() =>
                        setChoice((c) => ({ ...c, agentFocus: opt.id }))
                      }
                      aria-pressed={on}
                      data-testid={'presignup-agent-' + opt.id}
                      sx={{
                        ...cardSx,
                        borderColor: on ? 'primary.main' : 'divider',
                        bgcolor: on
                          ? 'rgba(37, 99, 235, 0.06)'
                          : 'background.paper',
                        borderWidth: on ? '2px' : '1.5px',
                      }}
                    >
                      <Box sx={iconBoxSx}>
                        <opt.Icon sx={{ fontSize: 28 }} />
                      </Box>
                      <Box sx={{ flex: 1 }}>
                        <Typography sx={{ fontWeight: 700, fontSize: 17 }}>
                          {t(opt.titleKey, opt.title)}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {t(opt.subKey, opt.sub)}
                        </Typography>
                      </Box>
                    </ButtonBase>
                  );
                })}
              </Stack>
              {countrySelect}
              {referralDisclosure}
              <Button
                variant="contained"
                size="large"
                fullWidth
                endIcon={<ArrowForward />}
                onClick={() => {
                  void syncServerDraft();
                  setStage('account');
                }}
                data-testid="presignup-agent-continue"
                sx={{
                  mt: 2.5,
                  py: 1.4,
                  borderRadius: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: 16,
                }}
              >
                {t('presignup.continue', 'Continue')}
              </Button>
            </Box>
          )}

          {stage === 'account' && (
            <Box data-testid="presignup-account">
              {title(t('presignup.accountTitle', 'Create your account'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 2.5 }}>
                {t(
                  'presignup.accountSubtitle',
                  'Choose the easiest way for you.'
                )}
              </Typography>
              <Stack
                direction="row"
                alignItems="center"
                spacing={1}
                sx={{
                  px: 1.5,
                  py: 1,
                  mb: 2.5,
                  borderRadius: '12px',
                  bgcolor: 'rgba(37, 99, 235, 0.08)',
                }}
                data-testid="presignup-context"
              >
                <StorefrontOutlined sx={{ fontSize: 18, color: 'primary.main' }} />
                <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
                  {seller && activityLabel
                    ? roleLabel + ' · ' + activityLabel
                    : roleLabel}
                </Typography>
                <Button
                  size="small"
                  onClick={() =>
                    seller ? setStage('activities') : returnToWelcome()
                  }
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                >
                  {t('presignup.change', 'Change')}
                </Button>
              </Stack>

              {!seller && !agent && (
                <Box sx={{ mb: 2 }}>{countrySelect}</Box>
              )}

              <FormControlLabel
                control={
                  <Checkbox
                    checked={Boolean(choice.acceptedTerms)}
                    onChange={(e) => {
                      setChoice((c) => ({
                        ...c,
                        acceptedTerms: e.target.checked,
                      }));
                      if (e.target.checked) setTermsError(false);
                    }}
                    inputProps={{
                      'data-testid': 'presignup-terms-checkbox',
                    } as React.InputHTMLAttributes<HTMLInputElement>}
                  />
                }
                label={
                  <Typography variant="body2" color="text.secondary">
                    {t('presignup.agreePrefix', 'I agree to the')}{' '}
                    <Link href="/terms" target="_blank" rel="noopener">
                      {t('presignup.termsLink', 'Terms')}
                    </Link>{' '}
                    {t('presignup.and', 'and')}{' '}
                    <Link href="/privacy" target="_blank" rel="noopener">
                      {t('presignup.privacyLink', 'Privacy Policy')}
                    </Link>
                  </Typography>
                }
                sx={{ mb: termsError ? 0.5 : 2, alignItems: 'flex-start' }}
              />
              {termsError && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
                  {t(
                    'presignup.termsRequired',
                    'Please accept the Terms and Privacy Policy to continue.'
                  )}
                </Alert>
              )}

              <SocialAuthButtons
                surface="signup"
                intent={intentForChoice(choice)}
                activities={seller ? choice.activities : undefined}
                referralCode={choice.referralCode.trim() || undefined}
                draftId={choice.draftId}
                onBeforeStart={handleBeforeSocialStart}
              />

              <Button
                variant="outlined"
                fullWidth
                startIcon={<EmailOutlined />}
                onClick={() => void handleStartManual()}
                data-testid="presignup-email-phone"
                sx={{
                  height: 46,
                  borderRadius: 2,
                  textTransform: 'none',
                  fontWeight: 600,
                }}
              >
                {t('presignup.emailPhone', 'Continue with email or phone')}
              </Button>

              {!seller && !agent && referralDisclosure}

              {countryName && !seller && !agent ? (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: 'block', mt: 2 }}
                >
                  {t('presignup.yourCountry', 'Your country: {{country}}', {
                    country: countryName,
                  })}
                </Typography>
              ) : null}
              {loginLink}
            </Box>
          )}

          {stage === 'manualIdentifier' && (
            <Box component="form" onSubmit={handleManualIdentifySubmit}>
              {title(
                t('presignup.manualIdentifierTitle', 'Your email or phone')
              )}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t(
                  'presignup.manualIdentifierHelper',
                  'We will send you a one-time code.'
                )}
              </Typography>
              {manualError && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
                  {manualError}
                </Alert>
              )}
              <TextField
                fullWidth
                autoFocus
                label={t('presignup.emailOrPhoneLabel', 'Email or phone number')}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                inputProps={{ 'data-testid': 'presignup-manual-identifier' }}
                sx={{ bgcolor: 'background.paper' }}
              />
              <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                disabled={manualBusy}
                data-testid="presignup-manual-send-code"
                sx={{
                  mt: 2.5,
                  py: 1.4,
                  borderRadius: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: 16,
                }}
              >
                {t('presignup.sendCode', 'Send code')}
              </Button>
            </Box>
          )}

          {stage === 'manualCode' && (
            <Box component="form" onSubmit={handleManualCodeSubmit}>
              {title(t('presignup.manualCodeTitle', 'Enter your code'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {manualMode === 'existing_account'
                  ? t(
                      'presignup.existingAccountCodeSent',
                      'You already have an account. We sent a code to {{identifier}}.',
                      { identifier }
                    )
                  : t(
                      'presignup.newAccountCodeSent',
                      'We sent a code to {{identifier}}.',
                      { identifier }
                    )}
              </Typography>
              {manualError && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
                  {manualError}
                </Alert>
              )}
              <TextField
                fullWidth
                autoFocus
                label={t('presignup.codeLabel', 'Verification code')}
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 8))
                }
                inputProps={{
                  inputMode: 'numeric',
                  maxLength: 8,
                  'data-testid': 'presignup-manual-code',
                }}
                sx={{ bgcolor: 'background.paper' }}
              />
              <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                disabled={manualBusy || code.length < 4}
                data-testid="presignup-manual-verify-code"
                sx={{
                  mt: 2.5,
                  py: 1.4,
                  borderRadius: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: 16,
                }}
              >
                {t('presignup.verifyCode', 'Verify code')}
              </Button>
            </Box>
          )}

          {stage === 'manualName' && (
            <Box component="form" onSubmit={handleManualCompleteSubmit}>
              {title(t('presignup.manualNameTitle', 'What is your name?'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t(
                  'presignup.manualNameHelper',
                  'Last step before your account is ready.'
                )}
              </Typography>
              {manualError && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
                  {manualError}
                </Alert>
              )}
              <Stack spacing={2}>
                <TextField
                  fullWidth
                  autoFocus
                  required
                  label={t('presignup.firstNameLabel', 'First name')}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  inputProps={{ 'data-testid': 'presignup-manual-first-name' }}
                  sx={{ bgcolor: 'background.paper' }}
                />
                <TextField
                  fullWidth
                  required
                  label={t('presignup.lastNameLabel', 'Last name')}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  inputProps={{ 'data-testid': 'presignup-manual-last-name' }}
                  sx={{ bgcolor: 'background.paper' }}
                />
              </Stack>
              <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                disabled={manualBusy || !firstName.trim() || !lastName.trim()}
                data-testid="presignup-manual-finish"
                sx={{
                  mt: 2.5,
                  py: 1.4,
                  borderRadius: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: 16,
                }}
              >
                {t('presignup.createAccount', 'Create account')}
              </Button>
            </Box>
          )}

          {stage === 'addBusiness' && (
            <Stack spacing={2}>
              {title(
                t(
                  'presignup.addBusinessTitle',
                  'Add {{name}} to your account?',
                  { name: choice.businessName.trim() }
                )
              )}
              <Typography color="text.secondary">
                {t(
                  'presignup.addBusinessSubtitle',
                  'You are signed in. Would you like to add this business to your existing account?'
                )}
              </Typography>
              {manualError && (
                <Alert severity="error" sx={{ borderRadius: 2 }}>
                  {manualError}
                </Alert>
              )}
              <Button
                variant="contained"
                size="large"
                fullWidth
                disabled={addBizBusy}
                onClick={() => void handleApplyBusinessToExisting()}
                data-testid="presignup-add-business-confirm"
                sx={{
                  py: 1.4,
                  borderRadius: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: 16,
                }}
              >
                {t('presignup.addBusinessConfirm', 'Add business')}
              </Button>
              <Button
                variant="outlined"
                size="large"
                fullWidth
                disabled={addBizBusy}
                onClick={() => {
                  clearPresignup();
                  navigate('/app', { replace: true });
                }}
                data-testid="presignup-add-business-skip"
                sx={{
                  py: 1.2,
                  borderRadius: '12px',
                  textTransform: 'none',
                  fontWeight: 600,
                }}
              >
                {t('presignup.notNow', 'Not now')}
              </Button>
            </Stack>
          )}
        </Box>
      </Container>
      <LoginMethodDialog open={loginOpen} onClose={() => setLoginOpen(false)} />
    </Box>
  );
};

export function storedPresignup(): PresignupChoice | null {
  return loadPresignup();
}

export default PreSignupFlow;
