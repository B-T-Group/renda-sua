import { ArrowBack, ArrowForward, Check } from '@mui/icons-material';
import EmailOutlined from '@mui/icons-material/EmailOutlined';
import KeyOutlined from '@mui/icons-material/VpnKeyOutlined';
import RestaurantOutlined from '@mui/icons-material/RestaurantOutlined';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import {
  Box,
  Button,
  ButtonBase,
  Container,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMarket } from '../../../contexts/MarketContext';
import { swiftRadius } from '../../../theme/themeUtils';
import LoginMethodDialog from '../../auth/LoginMethodDialog';
import SocialAuthButtons from '../../auth/SocialAuthButtons';
import { Trail } from '../../common/Trail';
import {
  intentForChoice,
  loadPresignup,
  savePresignup,
  clearPresignup,
  type BusinessActivity,
  type PresignupChoice,
  type PresignupRole,
} from './presignupStorage';

type Stage = 'role' | 'activities' | 'businessName' | 'account';

type Props = {
  /** Stage to open on (deep links skip ahead). */
  initialStage: Stage;
  initialChoice: PresignupChoice;
  onEmailPhone: (choice: PresignupChoice) => void;
};

const ACTIVITIES: Array<{
  id: BusinessActivity;
  Icon: typeof StorefrontOutlined;
  titleKey: string;
  title: string;
  subKey: string;
  sub: string;
}> = [
  { id: 'store', Icon: StorefrontOutlined, titleKey: 'presignup.store', title: 'Store items', subKey: 'presignup.storeSub', sub: 'Fashion, electronics, home goods' },
  { id: 'restaurant', Icon: RestaurantOutlined, titleKey: 'presignup.restaurant', title: 'Restaurant / meals', subKey: 'presignup.restaurantSub', sub: 'Put your menu online' },
  { id: 'rentals', Icon: KeyOutlined, titleKey: 'presignup.rentals', title: 'Item rentals', subKey: 'presignup.rentalsSub', sub: 'Offer your items for rent' },
];

const cardSx = {
  display: 'flex',
  alignItems: 'center',
  gap: 2,
  width: '100%',
  minHeight: 88,
  px: 2,
  py: 1.5,
  textAlign: 'left' as const,
  borderRadius: swiftRadius.card,
  border: '1.5px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
  boxShadow: '0px 1px 2px rgba(15, 23, 42, 0.04)',
};

const iconBoxSx = {
  width: 56,
  height: 56,
  flexShrink: 0,
  display: 'grid',
  placeItems: 'center',
  bgcolor: 'primary.main',
  color: 'primary.contrastText',
  borderRadius: swiftRadius.button,
};

export const PreSignupFlow: React.FC<Props> = ({ initialStage, initialChoice, onEmailPhone }) => {
  const { t } = useTranslation();
  const { selectedMarket } = useMarket();
  const [stage, setStage] = useState<Stage>(initialStage);
  const [choice, setChoice] = useState<PresignupChoice>(initialChoice);
  const [nameError, setNameError] = useState(false);
  const [referralOpen, setReferralOpen] = useState(Boolean(initialChoice.referralCode));
  const [loginOpen, setLoginOpen] = useState(false);

  useEffect(() => {
    // Do not record a choice while the user is still on the role chooser:
    // saving the default role there made a reload skip straight to "Buy or rent".
    if (stage === 'role') {
      clearPresignup();
      return;
    }
    savePresignup(choice);
  }, [choice, stage]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stage]);

  const seller = choice.role === 'business';
  const total = seller ? 4 : 2;
  const index =
    stage === 'role' ? 1 : stage === 'activities' ? 2 : stage === 'businessName' ? 3 : total;

  const activityLabel = useMemo(() => {
    const names: Record<BusinessActivity, string> = {
      store: t('presignup.storeShort', 'Store'),
      restaurant: t('presignup.restaurantShort', 'Restaurant'),
      rentals: t('presignup.rentalsShort', 'Rentals'),
    };
    return choice.activities.map((a) => names[a]).join(' + ');
  }, [choice.activities, t]);

  const roleLabel =
    choice.role === 'client'
      ? t('presignup.buy', 'Buy or rent')
      : choice.role === 'agent'
        ? t('presignup.deliver', 'Deliver and earn')
        : t('presignup.sell', 'Sell');

  const goBack = () => {
    if (stage === 'account') {
      if (seller) setStage('businessName');
      else setStage('role');
    } else if (stage === 'businessName') setStage('activities');
    else if (stage === 'activities') setStage('role');
  };

  const pickRole = (role: PresignupRole) => {
    setChoice((c) => ({ ...c, role, activities: role === 'business' ? c.activities : [] }));
    setStage(role === 'business' ? 'activities' : 'account');
  };

  const toggleActivity = (id: BusinessActivity) => {
    setChoice((c) => {
      const has = c.activities.includes(id);
      const next = has ? c.activities.filter((a) => a !== id) : [...c.activities, id];
      const order: BusinessActivity[] = ['store', 'restaurant', 'rentals'];
      return { ...c, activities: order.filter((a) => next.includes(a)) };
    });
  };

  const countryCode = (selectedMarket?.countryCode || '').toUpperCase();
  const countryName = selectedMarket?.name || countryCode;

  const loginLink = (
    <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 3 }}>
      {t('presignup.alreadyAccount', 'Already have an account?')}{' '}
      <Button
        onClick={() => setLoginOpen(true)}
        sx={{ textTransform: 'none', fontWeight: 700, p: 0, minWidth: 0, verticalAlign: 'baseline' }}
      >
        {t('presignup.logIn', 'Log in')}
      </Button>
    </Typography>
  );

  const progress = stage !== 'role' && (
    <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 3 }}>
      <IconButton
        aria-label={t('signupPage.back', 'Back')}
        onClick={goBack}
        edge="start"
        sx={{ ml: -1 }}
      >
        <ArrowBack />
      </IconButton>
      <Stack direction="row" spacing={0.75} sx={{ flex: 1 }}>
        {Array.from({ length: total }).map((_, i) => (
          <Box
            key={i}
            sx={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              bgcolor: i < index ? 'primary.main' : 'divider',
            }}
          />
        ))}
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
        {t('presignup.stepOf', 'Step {{current}} of {{total}}', { current: index, total })}
      </Typography>
    </Stack>
  );

  const title = (text: string) => (
    <Typography
      component="h1"
      sx={{ fontWeight: 800, fontSize: { xs: 30, sm: 36 }, lineHeight: 1.15, letterSpacing: '-0.01em' }}
    >
      {text}
    </Typography>
  );

  const roles: Array<{ role: PresignupRole; Icon: typeof StorefrontOutlined; title: string; sub: string; testid: string }> = [
    { role: 'client', Icon: ShoppingBagOutlined, title: t('presignup.buy', 'Buy or rent'), sub: t('presignup.buySub', 'Shop or rent items near you'), testid: 'presignup-buy' },
    { role: 'business', Icon: StorefrontOutlined, title: t('presignup.sell', 'Sell'), sub: t('presignup.sellSub', 'Store, restaurant or rentals'), testid: 'presignup-sell' },
    { role: 'agent', Icon: TwoWheeler, title: t('presignup.deliver', 'Deliver and earn'), sub: t('presignup.deliverSub', 'Delivery and business agent'), testid: 'presignup-deliver' },
  ];

  return (
    <Box sx={{ bgcolor: '#F2F6FC', minHeight: 'calc(100dvh - 64px)' }}>
      <Container maxWidth="sm" sx={{ py: { xs: 2.5, sm: 5 }, px: { xs: 2.5, sm: 3 } }}>
        <Box sx={{ maxWidth: 480, mx: 'auto' }} data-testid={`presignup-${stage}`}>
          {stage === 'role' ? <Trail width={32} sx={{ mb: 1.5 }} /> : progress}

          {stage === 'role' && (
            <>
              {title(t('presignup.roleTitle', 'What would you like to do?'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t('presignup.roleSubtitle', 'Choose an option to get started.')}
              </Typography>
              <Stack spacing={1.5}>
                {roles.map((r) => (
                  <ButtonBase
                    key={r.role}
                    onClick={() => pickRole(r.role)}
                    data-testid={r.testid}
                    aria-label={`${r.title}. ${r.sub}`}
                    sx={{ ...cardSx, '&:hover, &:focus-visible': { borderColor: 'primary.main' } }}
                  >
                    <Box sx={iconBoxSx}>
                      <r.Icon sx={{ fontSize: 30 }} />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 700, fontSize: 18 }}>{r.title}</Typography>
                      <Typography variant="body2" color="text.secondary">{r.sub}</Typography>
                    </Box>
                    <ArrowForward sx={{ color: 'primary.main' }} />
                  </ButtonBase>
                ))}
              </Stack>
              {loginLink}
            </>
          )}

          {stage === 'activities' && (
            <>
              {title(t('presignup.activitiesTitle', 'What do you offer?'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t('presignup.activitiesSubtitle', 'You can choose more than one.')}
              </Typography>
              <Stack spacing={1.5}>
                {ACTIVITIES.map((a) => {
                  const on = choice.activities.includes(a.id);
                  const label = t(a.titleKey, a.title);
                  return (
                    <ButtonBase
                      key={a.id}
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggleActivity(a.id)}
                      data-testid={`presignup-activity-${a.id}`}
                      sx={{
                        ...cardSx,
                        borderColor: on ? 'primary.main' : 'divider',
                        borderWidth: on ? '2px' : '1.5px',
                      }}
                    >
                      <Box sx={iconBoxSx}>
                        <a.Icon sx={{ fontSize: 30 }} />
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 700, fontSize: 18 }}>{label}</Typography>
                        <Typography variant="body2" color="text.secondary">{t(a.subKey, a.sub)}</Typography>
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
              <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 2 }}>
                {t('presignup.oneAccount', 'One account for all the activities you choose.')}
              </Typography>
              <Button
                variant="contained"
                size="large"
                fullWidth
                endIcon={<ArrowForward />}
                disabled={choice.activities.length === 0}
                onClick={() => setStage('businessName')}
                data-testid="presignup-activities-continue"
                sx={{ mt: 2.5, py: 1.4, borderRadius: '12px', fontWeight: 700, textTransform: 'none', fontSize: 16 }}
              >
                {t('presignup.continue', 'Continue')}
              </Button>
            </>
          )}

          {stage === 'businessName' && (
            <Box
              component="form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!choice.businessName.trim()) {
                  setNameError(true);
                  return;
                }
                setStage('account');
              }}
            >
              {title(t('presignup.nameTitle', 'What is your business name?'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
                {t('presignup.nameHelper', 'This is the name your customers will see.')}
              </Typography>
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
                helperText={nameError ? t('presignup.nameRequired', 'Enter your business name.') : ' '}
                inputProps={{ maxLength: 120, 'data-testid': 'presignup-business-name' }}
                sx={{ '& .MuiOutlinedInput-root': { fontSize: 20, py: 0.5, bgcolor: 'background.paper' } }}
              />
              <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                endIcon={<ArrowForward />}
                sx={{ mt: 2, py: 1.4, borderRadius: '12px', fontWeight: 700, textTransform: 'none', fontSize: 16 }}
              >
                {t('presignup.continue', 'Continue')}
              </Button>
            </Box>
          )}

          {stage === 'account' && (
            <>
              {title(t('presignup.accountTitle', 'Create your account'))}
              <Typography color="text.secondary" sx={{ mt: 1, mb: 2.5 }}>
                {t('presignup.accountSubtitle', 'Choose the easiest way for you.')}
              </Typography>
              <Stack
                direction="row"
                alignItems="center"
                spacing={1}
                sx={{ px: 1.5, py: 1, mb: 2.5, borderRadius: '12px', bgcolor: 'rgba(37, 99, 235, 0.08)' }}
                data-testid="presignup-context"
              >
                <StorefrontOutlined sx={{ fontSize: 18, color: 'primary.main' }} />
                <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
                  {seller && activityLabel ? `${roleLabel} · ${activityLabel}` : roleLabel}
                </Typography>
                <Button
                  size="small"
                  onClick={() => setStage(seller ? 'activities' : 'role')}
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                >
                  {t('presignup.change', 'Change')}
                </Button>
              </Stack>

              <SocialAuthButtons
                surface="signup"
                intent={intentForChoice(choice)}
                activities={seller ? choice.activities : undefined}
                referralCode={choice.referralCode.trim() || undefined}
              />

              <Button
                variant="outlined"
                fullWidth
                startIcon={<EmailOutlined />}
                onClick={() => onEmailPhone(choice)}
                data-testid="presignup-email-phone"
                sx={{ height: 46, borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
              >
                {t('presignup.emailPhone', 'Continue with email or phone')}
              </Button>

              {countryCode ? (
                <Typography variant="body2" sx={{ mt: 3, fontWeight: 600 }}>
                  {t('presignup.yourCountry', 'Your country: {{country}}', { country: countryName })}
                </Typography>
              ) : null}
              <Typography variant="caption" color="text.secondary">
                {t('presignup.changeCountry', 'Change it with the selector at the top.')}
              </Typography>

              <Box sx={{ mt: 2.5 }}>
                {referralOpen ? (
                  <TextField
                    fullWidth
                    size="small"
                    label={t('presignup.referralLabel', 'Referral code (optional)')}
                    value={choice.referralCode}
                    onChange={(e) => setChoice((c) => ({ ...c, referralCode: e.target.value.toUpperCase() }))}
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
              {loginLink}
            </>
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
