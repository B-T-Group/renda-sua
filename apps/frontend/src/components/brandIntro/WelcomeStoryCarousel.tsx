import { Box, Button, ButtonBase, Dialog, DialogContent, DialogTitle, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WelcomeArt0, WelcomeArt1, WelcomeArt2 } from './WelcomeStoryArt';
import { trackWelcomeStorySwipe } from '../../utils/welcomeAnalytics';
import {
  WELCOME_STORY_IDS,
  WELCOME_STORY_INTERVAL_MS,
  nextWelcomeStory,
  swipeWelcomeStory,
  welcomeStoryCopy,
} from './welcomeStory';

const ART = [WelcomeArt0, WelcomeArt1, WelcomeArt2];
const SHORT = '@media (max-height: 700px)';

function Art({ index, size }: { index: number; size?: number }) {
  const Illustration = ART[index];
  return (
    <Box
      aria-hidden="true"
      sx={{
        flex: 'none',
        bgcolor: '#FFFFFF',
        borderRadius: 2,
        p: 0.5,
        width: size ? size + 8 : { xs: 60, md: 124 },
        height: size ? size + 8 : { xs: 60, md: 124 },
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        '& svg': { width: '100%', height: '100%' },
      }}
    >
      <Illustration />
    </Box>
  );
}

export function WelcomeStoryCarousel({ onHowItWorks }: { onHowItWorks?: () => void }) {
  const { i18n } = useTranslation();
  const copy = welcomeStoryCopy(i18n?.language);
  const [index, setIndex] = useState(0);
  const [reduced, setReduced] = useState(
    () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [touching, setTouching] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener?.('change', update);
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      media.removeEventListener?.('change', update);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  useEffect(() => {
    if (reduced || touching || hovering || focused || hidden || open) return;
    const timer = window.setTimeout(
      () => setIndex((current) => nextWelcomeStory(current)),
      WELCOME_STORY_INTERVAL_MS
    );
    return () => window.clearTimeout(timer);
  }, [index, reduced, touching, hovering, focused, hidden, open]);

  return (
    <Box
      component="section"
      aria-roledescription="carousel"
      aria-label={copy.how}
      data-testid="welcome-story"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      onKeyDown={(e) => {
        if (open) return;
        if (e.key === 'ArrowRight') setIndex((i) => swipeWelcomeStory(i, -50));
        if (e.key === 'ArrowLeft') setIndex((i) => swipeWelcomeStory(i, 50));
      }}
      sx={{
        bgcolor: '#0A4FB5',
        color: '#FFFFFF',
        borderRadius: 3,
        px: { xs: 1.5, md: 3 },
        pt: { xs: 1, md: 3 },
        pb: 0.5,
        mb: 1.5,
        [SHORT]: { mb: 1 },
      }}
    >
      <Box
        data-testid="welcome-story-viewport"
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') {
            start.current = { x: e.clientX, y: e.clientY };
            setTouching(true);
          }
        }}
        onPointerUp={(e) => {
          const from = start.current;
          start.current = null;
          setTouching(false);
          if (!from) return;
          const dx = e.clientX - from.x;
          const dy = e.clientY - from.y;
          if (Math.abs(dx) > Math.abs(dy)) {
              const next = swipeWelcomeStory(index, dx);
              if (next !== index) trackWelcomeStorySwipe(next);
              setIndex((i) => swipeWelcomeStory(i, dx));
            }
        }}
        onPointerCancel={() => {
          start.current = null;
          setTouching(false);
        }}
        sx={{ display: 'grid', overflow: 'hidden', touchAction: 'pan-y', userSelect: 'none' }}
      >
        {WELCOME_STORY_IDS.map((id, i) => (
          <Box
            key={id}
            aria-hidden={i !== index}
            data-testid={'welcome-story-' + id}
            sx={{
              gridArea: '1 / 1',
              display: 'flex',
              alignItems: 'center',
              gap: { xs: 1.5, md: 2.5 },
              transform: 'translateX(' + (i - index) * 100 + '%)',
              opacity: i === index ? 1 : 0,
              visibility: i === index ? 'visible' : 'hidden',
              transition: reduced
                ? 'none'
                : 'transform 300ms ease, opacity 300ms ease, visibility 300ms',
            }}
          >
            <Art index={i} />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                sx={{
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: { xs: 17, md: 24 },
                  lineHeight: 1.2,
                  [SHORT]: { fontSize: 15 },
                }}
              >
                {copy.slides[id].title}
              </Typography>
              <Typography
                sx={{
                  color: 'rgba(255,255,255,0.92)',
                  mt: 0.5,
                  fontSize: { xs: 13, md: 16 },
                  lineHeight: 1.3,
                  [SHORT]: { fontSize: 12 },
                }}
              >
                {copy.slides[id].body}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          {WELCOME_STORY_IDS.map((id, i) => (
            <ButtonBase
              key={id}
              onClick={() => setIndex(i)}
              aria-label={copy.slide + ' ' + (i + 1) + ' / ' + WELCOME_STORY_IDS.length}
              aria-current={i === index ? 'true' : undefined}
              data-testid={'welcome-story-dot-' + i}
              sx={{ px: '3px', py: '6px', borderRadius: 1 }}
            >
              <Box
                sx={{
                  width: i === index ? 16 : 7,
                  height: 7,
                  borderRadius: 4,
                  bgcolor: i === index ? '#F5B91E' : 'rgba(255,255,255,0.5)',
                }}
              />
            </ButtonBase>
          ))}
        </Box>
        <ButtonBase
          onClick={() => {
            onHowItWorks?.();
            setTouching(false);
            start.current = null;
            setOpen(true);
          }}
          data-testid="welcome-story-how"
          sx={{
            ml: 'auto',
            color: '#FFFFFF',
            fontSize: 12.5,
            textDecoration: 'underline',
            py: 0.5,
            textAlign: 'right',
          }}
        >
          {copy.how}
        </ButtonBase>
      </Box>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm" aria-labelledby="welcome-story-dialog-title">
        <DialogTitle id="welcome-story-dialog-title">{copy.how}</DialogTitle>
        <DialogContent>
          {WELCOME_STORY_IDS.map((id, i) => (
            <Box key={id} sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
              <Art index={i} size={48} />
              <Box>
                <Typography fontWeight={700}>{copy.slides[id].title}</Typography>
                <Typography color="text.secondary">{copy.slides[id].body}</Typography>
              </Box>
            </Box>
          ))}
          <Typography variant="caption" color="text.secondary">{copy.note}</Typography>
          <Button variant="contained" fullWidth sx={{ mt: 2 }} onClick={() => setOpen(false)}>
            {copy.close}
          </Button>
        </DialogContent>
      </Dialog>
    </Box>
  );
}
