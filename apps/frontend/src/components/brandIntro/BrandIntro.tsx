import ArrowBack from '@mui/icons-material/ArrowBack';
import ChevronRight from '@mui/icons-material/ChevronRight';
import ShoppingCartOutlined from '@mui/icons-material/ShoppingCartOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import { Box, Button, ButtonBase, IconButton, Typography } from '@mui/material';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WelcomeStoryCarousel } from './WelcomeStoryCarousel';
import LanguageSwitcher from '../common/LanguageSwitcher';
import { swiftRadius } from '../../theme/themeUtils';
import { BRAND_INTRO_WHO, type BrandIntroAudience } from './brandIntroSlides';
import { isFirstVisitWelcome, markFirstVisitWelcomeSeen } from './firstVisitWelcome';
import {
  trackWelcomeLanguage,
  trackWelcomeOption,
  useWelcomeView,
} from '../../utils/welcomeAnalytics';

type Props = {
  onSelectAudience: (audience: BrandIntroAudience) => void;
  /** Skip signup and browse the marketplace. */
  onSkip: () => void;
  onLogin: () => void;
  onBack?: () => void;
};

const ICONS: Record<string, React.ElementType> = {
  storefront: StorefrontOutlined,
  moped: TwoWheeler,
  cart: ShoppingCartOutlined,
};

/** Phones this short (iPhone SE class) get tighter spacing so nothing scrolls. */
const SHORT = '@media (max-height: 700px)';

function IconTile({ icon, accent, size }: { icon: string; accent?: boolean; size: number }) {
  const Icon = ICONS[icon] ?? StorefrontOutlined;
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: swiftRadius.button,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: accent ? 'accent.main' : 'primary.main',
        color: accent ? 'accent.contrastText' : 'primary.contrastText',
      }}
    >
      <Icon sx={{ fontSize: Math.round(size * 0.55) }} />
    </Box>
  );
}

const cardSx = {
  borderRadius: swiftRadius.card,
  bgcolor: 'background.paper',
  border: '1px solid',
  borderColor: 'divider',
} as const;

function WhoCards({ onSelectAudience }: { onSelectAudience: (audience: BrandIntroAudience) => void }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ display: 'grid', gap: { xs: 1, md: 2 }, [SHORT]: { gap: 1 } }}>
      {BRAND_INTRO_WHO.rows.map((row) => (
        <Box
          key={row.id}
          component={ButtonBase}
          data-testid={`brand-intro-row-${row.id}`}
          onClick={() => onSelectAudience(row.id)}
          aria-label={t(row.titleKey, row.title) + '. ' + t(row.bodyKey, row.body)}
          sx={{
            ...cardSx,
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 1.5, md: 2 },
            p: { xs: 1.5, md: 2.5 },
            textAlign: 'left',
            width: '100%',
            cursor: 'pointer',
            transition: 'border-color 120ms, background-color 120ms',
            '&:hover': { borderColor: 'primary.main' },
            '&:active': { bgcolor: 'action.selected' },
            '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            [SHORT]: { p: 1.25, gap: 1.5 },
          }}
        >
          <IconTile icon={row.icon} accent={row.accent} size={52} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, fontSize: { xs: 16, md: 18 }, lineHeight: 1.3 }}>
              {t(row.titleKey, row.title)}
            </Typography>
            <Typography sx={{ color: 'text.secondary', fontSize: { xs: 15, md: 16 }, lineHeight: 1.4, [SHORT]: { fontSize: 13.5 } }}>
              {t(row.bodyKey, row.body)}
            </Typography>
          </Box>
          <ChevronRight sx={{ ml: 'auto', flexShrink: 0, color: 'primary.main' }} />
        </Box>
      ))}
    </Box>
  );
}

/** Step 1 of signup: one welcome screen whose cards open the matching flow. */
export function BrandIntro({ onSelectAudience, onSkip, onLogin, onBack }: Props) {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const slide = BRAND_INTRO_WHO;
  const [firstVisit] = useState(isFirstVisitWelcome);
  useEffect(() => {
    if (firstVisit) markFirstVisitWelcomeSeen();
  }, [firstVisit]);

  useWelcomeView(firstVisit, i18n?.language);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Box
      data-testid="brand-intro"
      sx={{
        minHeight: { xs: 'calc(100dvh - 64px)', sm: 'calc(100dvh - 68px)', md: '100dvh' },
        height: { xs: 'calc(100dvh - 64px)', sm: 'calc(100dvh - 68px)', md: 'auto' },
        overflow: { xs: 'hidden', md: 'visible' },
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        px: { xs: 2, md: 6 },
        py: { xs: 1, md: 3 },
        [SHORT]: { py: 0.5 },
      }}
    >
      <Box sx={{ display: 'flex', flexShrink: 0, alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {onBack ? (
            <IconButton
              onClick={onBack}
              edge="start"
              aria-label={t('common.back', isFr ? 'Retour' : 'Back')}
              data-testid="brand-intro-back"
            >
              <ArrowBack />
            </IconButton>
          ) : null}
          <LanguageSwitcher emphasized={firstVisit} onLanguageChange={trackWelcomeLanguage} />
        </Box>
        {!onBack ? (
          <Button onClick={() => { trackWelcomeOption('log_in', firstVisit, i18n?.language); onLogin(); }} sx={{ textTransform: 'none', fontWeight: 700 }} data-testid="brand-intro-login">
            {t('presignup.logIn', isFr ? 'Se connecter' : 'Log in')}
          </Button>
        ) : null}
      </Box>

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: { xs: 'auto', md: 'visible' },
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          gap: { xs: 2, md: 10 },
          alignItems: { xs: 'stretch', md: 'center' },
          justifyContent: { xs: 'flex-start', md: 'center' },
          maxWidth: 1080,
          width: '100%',
          mx: 'auto',
          [SHORT]: { gap: 1 },
        }}
      >
        <Box sx={{ flex: { xs: 'none', md: '1 1 46%' }, maxWidth: { md: 460 } }}>
          <WelcomeStoryCarousel onHowItWorks={() => trackWelcomeOption('how_it_works', firstVisit, i18n?.language)} />
          <Typography
            component="h1"
            sx={{
              fontFamily: (theme) => theme.typography.h1.fontFamily,
              fontWeight: 700,
              fontSize: { xs: 32, md: 52 },
              lineHeight: 1.1,
              letterSpacing: '-0.025em',
              [SHORT]: { fontSize: 24 },
            }}
          >
            {firstVisit
              ? isFr
                ? t('brandIntro.who.firstLaunchTitle', 'Bienvenue sur Rendasua')
                : t('brandIntro.who.firstLaunchTitle', 'Welcome to Rendasua')
              : t(slide.titleKey, slide.title)}
          </Typography>
          <Box sx={{ width: 56, height: 5, borderRadius: 3, bgcolor: 'accent.main', mt: 1.5, [SHORT]: { mt: 1 } }} />
          <Typography sx={{ mt: 1.25, fontSize: { xs: 16, md: 20 }, lineHeight: 1.35, color: 'text.secondary', [SHORT]: { mt: 0.75, fontSize: 14 } }}>
            {t('brandIntro.who.question', 'What would you like to do today?')}
          </Typography>
        </Box>

        <Box sx={{ flex: { xs: 'none', md: '1 1 54%' }, width: '100%', maxWidth: { md: 520 } }}>
          <WhoCards
              onSelectAudience={(audience) => {
                trackWelcomeOption(audience, firstVisit, i18n?.language);
                onSelectAudience(audience);
              }}
            />
        </Box>
      </Box>

      {!onBack ? (
      <Box
        data-testid="brand-intro-footer"
        sx={{
          flexShrink: 0,
          pt: 1.5,
          pb: 'max(12px, env(safe-area-inset-bottom, 0px))',
          bgcolor: 'background.default',
          textAlign: 'center',
          [SHORT]: { pt: 0.5 },
        }}
      >
        <Button
          onClick={() => { trackWelcomeOption('browse_first', firstVisit, i18n?.language); onSkip(); }}
          data-testid="brand-intro-skip"
          sx={{ textTransform: 'none', fontWeight: 400, fontSize: 14, color: 'text.secondary', textDecoration: 'underline' }}
        >
          {t('brandIntro.browseFirst', isFr ? 'Explorer d’abord' : 'Browse first')}
        </Button>
      </Box>
      ) : null}
    </Box>
  );
}

export default BrandIntro;
