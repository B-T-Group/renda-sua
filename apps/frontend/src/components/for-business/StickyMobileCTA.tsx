import { ArrowForward } from '@mui/icons-material';
import { Box, Button, Paper } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { useForBusinessTracking } from '../../hooks/useForBusinessTracking';
import { useAppDownloadBanner } from '../../hooks/useAppDownloadBanner';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useMarketingCta } from '../../hooks/useMarketingCta';
import { FB_ACCENT, FB_ACCENT_DARK } from './forBusinessTheme';

/** Mobile-only sticky join CTA, shown after the visitor scrolls past the hero. */
const StickyMobileCTA: React.FC = () => {
  const { t } = useTranslation();
  const { signupHref, trackCtaClick } = useForBusinessTracking();
  const [pastHero, setPastHero] = useState(false);
  const [endInView, setEndInView] = useState(false);
  const visible = pastHero && !endInView;
  const { dismissed } = useAppDownloadBanner();
  const { isAuthenticated } = useSessionAuth();
  const marketingCta = useMarketingCta();
  // The app-download banner sits at the bottom on mobile; stack this CTA above it.
  const bannerVisible = !dismissed && !isAuthenticated;

  useEffect(() => {
    const onScroll = () => setPastHero(window.scrollY > 480);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const targets = document.querySelectorAll(
      '[data-hide-for-business-sticky-cta]'
    );
    const inView = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) inView.add(entry.target);
        else inView.delete(entry.target);
      }
      setEndInView(inView.size > 0);
    });
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  return (
    <Box
      sx={{
        display: { xs: 'block', md: 'none' },
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: bannerVisible ? 'calc(66px + env(safe-area-inset-bottom))' : 0,
        zIndex: (theme) => theme.zIndex.appBar,
        transform: visible ? 'translateY(0)' : 'translateY(calc(110% + 80px))',
        transition: 'transform 200ms ease',
        pointerEvents: visible ? 'auto' : 'none',
      }}
      aria-hidden={!visible}
    >
      <Paper
        elevation={8}
        square
        sx={{ px: 2, pt: 1.5, pb: 'calc(12px + env(safe-area-inset-bottom))' }}
      >
        <Button
          component={RouterLink}
          to={marketingCta.business?.to ?? signupHref()}
          onClick={() => trackCtaClick('sticky_mobile')}
          variant="contained"
          size="large"
          fullWidth
          tabIndex={visible ? 0 : -1}
          endIcon={<ArrowForward />}
          data-testid="for-business-sticky-cta"
          sx={{
            bgcolor: FB_ACCENT,
            fontWeight: 700,
            py: 1.25,
            '&:hover': { bgcolor: FB_ACCENT_DARK },
          }}
        >
          {marketingCta.business?.label ??
            t('forBusiness.cta.primary', 'Create my store for free')}
        </Button>
      </Paper>
    </Box>
  );
};

export default StickyMobileCTA;
