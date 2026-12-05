import ArrowForward from '@mui/icons-material/ArrowForward';
import CreditCardOutlined from '@mui/icons-material/CreditCardOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import { Box, Button, Typography } from '@mui/material';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Logo from '../common/Logo';
import LanguageSwitcher from '../common/LanguageSwitcher';
import { swiftRadius } from '../../theme/themeUtils';
import { BRAND_INTRO_SLIDES } from './brandIntroSlides';

type Props = {
  onDone: () => void;
  initialIndex?: number;
};

function SlideArt({ id }: { id: string }) {
  if (id === 'together') {
    return (
      <Box sx={{ position: 'relative', height: { xs: 220, md: '100%' }, minHeight: { md: 420 } }}>
        <Box
          sx={{
            position: 'absolute',
            inset: '12px 0 0 12px',
            borderRadius: swiftRadius.card,
            bgcolor: 'primary.main',
          }}
        />
        <Box
          sx={{
            position: 'relative',
            height: '100%',
            minHeight: { xs: 220, md: 420 },
            borderRadius: swiftRadius.card,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            px: 3,
          }}
        >
          <Logo size="large" />
        </Box>
      </Box>
    );
  }
  const tile = {
    width: 72,
    height: 72,
    borderRadius: swiftRadius.button,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  return (
    <Box
      sx={{
        height: { xs: 220, md: '100%' },
        minHeight: { md: 420 },
        borderRadius: swiftRadius.card,
        bgcolor: 'primary.main',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
      }}
    >
      <Box sx={{ ...tile, bgcolor: 'rgba(255,255,255,0.16)', color: '#fff' }}>
        <CreditCardOutlined sx={{ fontSize: 36 }} />
      </Box>
      <Box sx={{ ...tile, bgcolor: 'accent.main', color: '#7A5200' }}>
        <TwoWheeler sx={{ fontSize: 36 }} />
      </Box>
      <Box sx={{ ...tile, bgcolor: 'rgba(255,255,255,0.16)', color: '#fff' }}>
        <StorefrontOutlined sx={{ fontSize: 36 }} />
      </Box>
    </Box>
  );
}

/** Two pre-chooser slides: who Rendasua is, then how you pay and receive. Once per device. */
export function BrandIntro({ onDone, initialIndex = 0 }: Props) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(Math.min(initialIndex, BRAND_INTRO_SLIDES.length - 1));
  const slide = BRAND_INTRO_SLIDES[index];
  const isLast = index === BRAND_INTRO_SLIDES.length - 1;

  const next = useCallback(() => {
    if (isLast) onDone();
    else setIndex((i) => i + 1);
  }, [isLast, onDone]);

  return (
    <Box
      data-testid="brand-intro"
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        px: { xs: 2, md: 6 },
        py: { xs: 2, md: 4 },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, minHeight: 44 }}>
        <LanguageSwitcher />
        <Button
          onClick={onDone}
          sx={{ textTransform: 'none', fontWeight: 700 }}
          data-testid="brand-intro-skip"
        >
          {t('brandIntro.skip', 'Skip')}
        </Button>
      </Box>

      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          gap: { xs: 3, md: 8 },
          alignItems: 'center',
          maxWidth: 1100,
          width: '100%',
          mx: 'auto',
        }}
      >
        <Box sx={{ flex: { md: '1 1 50%' }, width: '100%' }}>
          <SlideArt id={slide.id} />
        </Box>
        <Box sx={{ flex: { md: '1 1 50%' }, width: '100%', maxWidth: 520 }}>
          <Typography
            component="h1"
            sx={{
              fontFamily: (theme) => theme.typography.h1.fontFamily,
              fontWeight: 700,
              fontSize: { xs: 30, md: 42 },
              lineHeight: 1.15,
              letterSpacing: '-0.02em',
            }}
          >
            {t(slide.titleKey, slide.title)}
          </Typography>
          <Typography sx={{ mt: 2, fontSize: { xs: 17, md: 19 }, lineHeight: 1.45, color: 'text.secondary' }}>
            {t(slide.bodyKey, slide.body)}
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 4, mb: 2 }}>
            {BRAND_INTRO_SLIDES.map((s, i) => (
              <Box
                key={s.id}
                sx={{
                  width: i === index ? 22 : 8,
                  height: 8,
                  borderRadius: 4,
                  bgcolor: i === index ? 'primary.main' : 'divider',
                }}
              />
            ))}
          </Box>
          <Button
            variant="contained"
            size="large"
            onClick={next}
            endIcon={isLast ? undefined : <ArrowForward />}
            sx={{ height: 54, fontSize: 17, fontWeight: 700, textTransform: 'none' }}
            data-testid="brand-intro-next"
          >
            {isLast ? t('brandIntro.continue', 'Continue') : t('brandIntro.next', 'Next')}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}

export default BrandIntro;
