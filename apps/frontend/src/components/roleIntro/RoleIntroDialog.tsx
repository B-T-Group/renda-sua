import { useCallback, useEffect, useState } from 'react';
import { Box, Button, Dialog, Typography, keyframes } from '@mui/material';
import ArrowForward from '@mui/icons-material/ArrowForward';
import { useTranslation } from 'react-i18next';
import type { RoleIntroPersona } from '../../utils/roleIntroStorage';
import { RoleIntroArt } from './RoleIntroArt';
import {
  ROLE_INTRO_BADGE,
  ROLE_INTRO_CTA,
  ROLE_INTRO_SLIDES,
  type RoleIntroTrack,
} from './roleIntroSlides';

export type RoleIntroOutcome = 'completed' | 'skipped';

type Props = {
  open: boolean;
  persona: RoleIntroPersona;
  /** Slide set when it differs from the persona (pre-signup "Rent"). */
  track?: RoleIntroTrack;
  onDone: (outcome: RoleIntroOutcome) => void;
  /** Start on a given slide (screenshots). */
  initialIndex?: number;
};

const textIn = keyframes`
  from { opacity: 0; transform: translateX(16px); }
  to { opacity: 1; transform: none; }
`;

function Dots({ count, index }: { count: number; index: number }) {
  return (
    <Box aria-hidden sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      {Array.from({ length: count }).map((_, i) => {
        const on = i === index;
        return (
          <Box key={i} sx={{ display: 'flex', alignItems: 'center' }}>
            {on ? (
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px', mr: 0.5 }}>
                {[{ w: 14, o: 1 }, { w: 10, o: 0.6 }, { w: 6, o: 0.35 }].map((l) => (
                  <Box key={l.w} sx={{ width: l.w, height: 1.5, borderRadius: 1, bgcolor: 'primary.main', opacity: l.o }} />
                ))}
              </Box>
            ) : null}
            <Box
              sx={{
                width: on ? 26 : 8,
                height: 8,
                borderRadius: 4,
                bgcolor: on ? 'accent.main' : 'divider',
                transition: 'width 200ms cubic-bezier(0.2,0,0,1)',
              }}
            />
          </Box>
        );
      })}
    </Box>
  );
}

/** Three full-screen slides a new user sees once, right after signing up as a role. */
export function RoleIntroDialog({ open, persona, track, onDone, initialIndex = 0 }: Props) {
  const { t } = useTranslation();
  const slideTrack: RoleIntroTrack = track ?? persona;
  const slides = ROLE_INTRO_SLIDES[slideTrack] ?? ROLE_INTRO_SLIDES.client;
  const [index, setIndex] = useState(Math.min(initialIndex, slides.length - 1));
  const slide = slides[index];
  const isLast = index === slides.length - 1;
  const cta = ROLE_INTRO_CTA[slideTrack];
  const badge = ROLE_INTRO_BADGE[slideTrack];

  const next = useCallback(() => {
    if (isLast) onDone('completed');
    else setIndex((i) => i + 1);
  }, [isLast, onDone]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, slides.length - 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, slides.length]);

  return (
    <Dialog
      open={open}
      fullScreen
      onClose={() => onDone('skipped')}
      aria-labelledby="role-intro-title"
      sx={{ zIndex: (theme) => theme.zIndex.modal + 2 }}
      PaperProps={{ sx: { borderRadius: 0 } }}
      data-testid="role-intro"
    >
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, height: '100%', bgcolor: 'background.paper' }}>
        <Box
          sx={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            flex: { xs: '0 0 50%', md: '1 1 56%' },
            minHeight: { xs: 280, md: 'auto' },
            bgcolor: 'primary.main',
            // Short phones: shrink the art so the longer fulfil body (eat-in) still fits.
            '@media (max-height: 699px)': { flex: { xs: '0 0 46%' }, minHeight: { xs: 220 } },
          }}
        >
          <Box
            sx={{
              display: { xs: 'flex', md: 'none' },
              alignItems: 'center',
              justifyContent: 'space-between',
              px: 2.5,
              pt: 1.5,
              pb: 0.5,
              flexShrink: 0,
              zIndex: 1,
            }}
          >
            <Box
              sx={{
                px: 1.5,
                py: 0.75,
                borderRadius: '14px 6px 14px 6px',
                bgcolor: 'rgba(255,255,255,0.16)',
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {t(badge.key, badge.label)}
            </Box>
            {!isLast ? (
              <Button
                onClick={() => onDone('skipped')}
                sx={{ color: '#FFFFFF', fontWeight: 600, minWidth: 0 }}
                data-testid="role-intro-skip"
              >
                {t('roleIntro.skip', 'Skip')}
              </Button>
            ) : null}
          </Box>
          <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>
            <RoleIntroArt slide={slide} />
          </Box>
          <Box
            sx={{
              display: { xs: 'none', md: 'block' },
              position: 'absolute',
              top: 16,
              left: 20,
              px: 1.5,
              py: 0.75,
              borderRadius: '14px 6px 14px 6px',
              bgcolor: 'rgba(255,255,255,0.16)',
              color: '#FFFFFF',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {t(badge.key, badge.label)}
          </Box>
        </Box>

        <Box
          sx={{
            flex: { xs: 1, md: '1 1 44%' },
            mt: { xs: '-28px', md: 0 },
            position: 'relative',
            bgcolor: 'background.paper',
            borderRadius: { xs: '32px 10px 0 0', md: 0 },
            display: 'flex',
            flexDirection: 'column',
            justifyContent: { md: 'center' },
            px: { xs: 3, md: 8 },
            pt: { xs: 4, md: 6 },
            pb: { xs: 3, md: 6 },
            '@media (max-height: 699px)': { px: 2, pt: 2, pb: 1.5 },
          }}
        >
          {!isLast ? (
            <Button
              onClick={() => onDone('skipped')}
              sx={{ position: 'absolute', top: 20, right: 24, fontWeight: 600, display: { xs: 'none', md: 'inline-flex' } }}
            >
              {t('roleIntro.skip', 'Skip')}
            </Button>
          ) : null}
          <Box key={slide.id} sx={{ maxWidth: 460, animation: `${textIn} 320ms cubic-bezier(0.2,0,0,1) both`, '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }}>
            <Typography
              id="role-intro-title"
              component="h1"
              sx={{ fontFamily: (theme) => theme.typography.h1.fontFamily, fontWeight: 700, fontSize: { xs: 30, md: 40 }, lineHeight: 1.15, letterSpacing: '-0.02em', color: 'text.primary', '@media (max-height: 699px)': { fontSize: 26 } }}
            >
              {t(slide.titleKey, slide.title)}
            </Typography>
            <Typography sx={{ mt: 2, fontSize: { xs: 17, md: 19 }, lineHeight: 1.45, color: 'text.secondary', '@media (max-height: 699px)': { mt: 1, fontSize: 15, lineHeight: 1.4 } }}>
              {t(slide.bodyKey, slide.body)}
            </Typography>
          </Box>

          <Box sx={{ mt: 'auto', pt: 4, maxWidth: 460, display: 'flex', flexDirection: 'column', gap: 3, '@media (min-width: 900px)': { mt: 6 }, '@media (max-height: 699px)': { pt: 1.5, gap: 1.5 } }}>
            <Dots count={slides.length} index={index} />
            <Button
              variant="contained"
              size="large"
              onClick={next}
              endIcon={isLast ? undefined : <ArrowForward />}
              sx={{ height: 54, fontSize: 17, fontWeight: 700, '@media (max-height: 699px)': { height: 48 } }}
              data-testid="role-intro-next"
            >
              {isLast ? t(cta.key, cta.label) : t('roleIntro.next', 'Next')}
            </Button>
          </Box>
        </Box>
      </Box>
    </Dialog>
  );
}

export default RoleIntroDialog;
