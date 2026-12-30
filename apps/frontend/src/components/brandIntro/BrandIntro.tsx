import ArrowForward from '@mui/icons-material/ArrowForward';
import ChevronRight from '@mui/icons-material/ChevronRight';
import FmdGood from '@mui/icons-material/FmdGood';
import Key from '@mui/icons-material/Key';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import PersonAddAlt1 from '@mui/icons-material/PersonAddAlt1';
import PhoneIphone from '@mui/icons-material/PhoneIphone';
import Public from '@mui/icons-material/Public';
import Restaurant from '@mui/icons-material/Restaurant';
import ShoppingCart from '@mui/icons-material/ShoppingCart';
import ShoppingCartOutlined from '@mui/icons-material/ShoppingCartOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import Storefront from '@mui/icons-material/Storefront';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import { alpha, Box, Button, ButtonBase, Typography, useMediaQuery, useTheme } from '@mui/material';
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import rendasuaLogo from '../../assets/rendasua.svg';
import LanguageSwitcher from '../common/LanguageSwitcher';
import { swiftRadius } from '../../theme/themeUtils';
import {
  BRAND_INTRO_SLIDE_COUNT,
  BRAND_INTRO_WHO,
  BRAND_INTRO_WHY,
  type BrandIntroAudience,
  type BrandIntroChip,
} from './brandIntroSlides';

type Props = {
  onDone: () => void;
  initialIndex?: number;
  /** When set, the Businesses / Agents / Shoppers cards open signup with that intent. */
  onSelectAudience?: (audience: BrandIntroAudience) => void;
};

const ICONS: Record<string, React.ElementType> = {
  storefront: StorefrontOutlined,
  moped: TwoWheeler,
  cart: ShoppingCartOutlined,
  pickup: Storefront,
  delivery: TwoWheeler,
  shipping: LocalShippingOutlined,
  eatIn: Restaurant,
  export: Public,
  jobs: FmdGood,
  referrals: PersonAddAlt1,
  shop: ShoppingCart,
  rent: Key,
  rentals: Key,
  pay: PhoneIphone,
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

function Chip({ chip }: { chip: BrandIntroChip }) {
  const { t } = useTranslation();
  const Icon = ICONS[chip.icon] ?? Storefront;
  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        px: 1.4,
        py: 0.8,
        borderRadius: swiftRadius.button,
        fontWeight: 600,
        fontSize: 14,
        lineHeight: 1.2,
        bgcolor: chip.accent ? 'accent.main' : (th) => alpha(th.palette.primary.main, 0.14),
        color: chip.accent ? 'accent.contrastText' : 'primary.dark',
        [SHORT]: { px: 1, py: 0.5, fontSize: 12, gap: 0.5 },
      }}
    >
      <Icon sx={{ fontSize: 17, [SHORT]: { fontSize: 13 } }} />
      {t(chip.key, chip.label)}
    </Box>
  );
}

const cardSx = {
  borderRadius: swiftRadius.card,
  bgcolor: 'background.paper',
  border: '1px solid',
  borderColor: 'divider',
} as const;

function WhoCards({ onSelectAudience }: { onSelectAudience?: (audience: BrandIntroAudience) => void }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ display: 'grid', gap: { xs: 1.5, md: 2 }, [SHORT]: { gap: 1 } }}>
      {BRAND_INTRO_WHO.rows.map((row) => (
        <Box
          key={row.id}
          {...(onSelectAudience
            ? {
                component: ButtonBase,
                onClick: () => onSelectAudience(row.id),
                'aria-label': `${t(row.titleKey, row.title)}. ${t(row.bodyKey, row.body)}`,
              }
            : {})}
          data-testid={`brand-intro-row-${row.id}`}
          sx={{
            ...cardSx,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            p: { xs: 2, md: 2.5 },
            textAlign: 'left',
            width: '100%',
            ...(onSelectAudience
              ? {
                  cursor: 'pointer',
                  transition: 'border-color 120ms, background-color 120ms',
                  '&:hover': { borderColor: 'primary.main' },
                  '&:active': { bgcolor: 'action.selected' },
                  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                }
              : {}),
            [SHORT]: { p: 1.25, gap: 1.5 },
          }}
        >
          <IconTile icon={row.icon} accent={row.accent} size={52} />
          <Box>
            <Typography sx={{ fontWeight: 700, fontSize: { xs: 16, md: 18 }, lineHeight: 1.3 }}>
              {t(row.titleKey, row.title)}
            </Typography>
            <Typography sx={{ color: 'text.secondary', fontSize: { xs: 15, md: 16 }, lineHeight: 1.4, [SHORT]: { fontSize: 13.5 } }}>
              {t(row.bodyKey, row.body)}
            </Typography>
          </Box>
  {onSelectAudience ? <ChevronRight sx={{ ml: 'auto', color: 'primary.main' }} /> : null}
        </Box>
      ))}
    </Box>
  );
}

function WhyCards() {
  const { t } = useTranslation();
  return (
    <Box>
      <Box sx={{ display: 'grid', gap: { xs: 1.5, md: 2 }, [SHORT]: { gap: 1 } }}>
        {BRAND_INTRO_WHY.groups.map((group) => (
          <Box
            key={group.id}
            data-testid={`brand-intro-group-${group.id}`}
            sx={{ ...cardSx, p: { xs: 2, md: 2.5 }, [SHORT]: { p: 1.25 } }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1.25, [SHORT]: { mb: 0.75 } }}>
              <IconTile icon={group.icon} accent={group.accent} size={34} />
              <Typography sx={{ fontWeight: 700, fontSize: { xs: 16, md: 18 } }}>
                {t(group.titleKey, group.title)}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
              {group.chips.map((chip) => (
                <Chip key={chip.key} chip={chip} />
              ))}
            </Box>
          </Box>
        ))}
      </Box>
      <Typography sx={{ mt: 1.25, color: 'text.secondary', fontSize: 12.5, lineHeight: 1.35 }}>
        {t(BRAND_INTRO_WHY.noteKey, BRAND_INTRO_WHY.note)}
      </Typography>
    </Box>
  );
}

/** Two pre-chooser slides: who Rendasua is, then why us. Once per device. */
export function BrandIntro({ onDone, initialIndex = 0, onSelectAudience }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [index, setIndex] = useState(Math.min(initialIndex, BRAND_INTRO_SLIDE_COUNT - 1));
  const isLast = index === BRAND_INTRO_SLIDE_COUNT - 1;
  const slide = index === 0 ? BRAND_INTRO_WHO : BRAND_INTRO_WHY;

  const next = useCallback(() => {
    if (isLast) onDone();
    else setIndex((i) => i + 1);
  }, [isLast, onDone]);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [index]);

  return (
    <Box
      data-testid="brand-intro"
      sx={{
        // Fill the viewport below the site header so the pinned footer stays on screen.
        // Do not also set minHeight 100dvh: that wins over height and pushes the footer below the fold.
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
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <LanguageSwitcher />
        <Button onClick={onDone} sx={{ textTransform: 'none', fontWeight: 700 }} data-testid="brand-intro-skip">
          {t('brandIntro.skip', 'Skip')}
        </Button>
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
        <Box sx={{ flex: { md: '1 1 46%' }, maxWidth: { md: 460 } }}>
          <Box
            component="img"
            src={rendasuaLogo}
            alt="Rendasua"
            data-testid="brand-intro-logo"
            sx={{
              display: 'block',
              height: { xs: 64, md: 88 },
              width: 'auto',
              mb: 1,
              [SHORT]: { height: index === 1 ? 0 : 40, mb: index === 1 ? 0 : 0.5 },
            }}
          />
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
            {t(slide.titleKey, slide.title)}
          </Typography>
          <Box sx={{ width: 56, height: 5, borderRadius: 3, bgcolor: 'accent.main', mt: 1.5, [SHORT]: { mt: 1 } }} />
          {isDesktop ? (
            <Box sx={{ mt: 6 }}>
              <Dots index={index} />
              <NextButton isLast={isLast} onClick={next} />
            </Box>
          ) : null}
        </Box>

        <Box sx={{ flex: { md: '1 1 54%' }, width: '100%', maxWidth: { md: 520 } }}>
          {index === 0 ? <WhoCards onSelectAudience={onSelectAudience} /> : <WhyCards />}
        </Box>
      </Box>

      {isDesktop ? null : (
        <Box
          data-testid="brand-intro-footer"
          sx={{
            flexShrink: 0,
            pt: 1.5,
            pb: 'max(12px, env(safe-area-inset-bottom, 0px))',
            bgcolor: 'background.default',
            [SHORT]: { pt: 0.5 },
          }}
        >
          <Dots index={index} />
          <NextButton isLast={isLast} onClick={next} />
        </Box>
      )}
    </Box>
  );
}

function Dots({ index }: { index: number }) {
  return (
    <Box sx={{ display: 'flex', gap: 1, mb: 1.5, [SHORT]: { mb: 0.75 } }}>
      {Array.from({ length: BRAND_INTRO_SLIDE_COUNT }).map((_, i) => (
        <Box
          key={i}
          sx={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, bgcolor: i === index ? 'primary.main' : 'divider' }}
        />
      ))}
    </Box>
  );
}

function NextButton({ isLast, onClick }: { isLast: boolean; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="contained"
      size="large"
      fullWidth
      onClick={onClick}
      endIcon={isLast ? undefined : <ArrowForward />}
      sx={{ height: 54, fontSize: 17, fontWeight: 700, textTransform: 'none', maxWidth: { md: 320 }, [SHORT]: { height: 48 } }}
      data-testid="brand-intro-next"
    >
      {isLast ? t('brandIntro.continue', 'Continue') : t('brandIntro.next', 'Next')}
    </Button>
  );
}

export default BrandIntro;
