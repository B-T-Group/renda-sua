import { useMarketingCta } from '../../hooks/useMarketingCta';
import { ArrowForward, CheckCircle } from '@mui/icons-material';
import { Box, Button, Container, Grid, Stack, Typography } from '@mui/material';
import { motion, useReducedMotion } from 'framer-motion';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { useForBusinessTracking } from '../../hooks/useForBusinessTracking';
import MockScreenCard from './MockScreenCard';
import { FB_ACCENT, FB_HERO_GRADIENT } from './forBusinessTheme';

const HeroSection: React.FC = () => {
  const { t } = useTranslation();
  const shouldReduce = useReducedMotion();
  const { signupHref, trackCtaClick } = useForBusinessTracking();
  const marketingCta = useMarketingCta();

  return (
    <Box
      component="section"
      sx={{
        background: FB_HERO_GRADIENT,
        position: 'relative',
        overflow: 'hidden',
        py: { xs: 6, md: 12 },
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse at 70% 30%, rgba(16,185,129,0.2) 0%, transparent 55%)',
          pointerEvents: 'none',
        },
      }}
    >
      <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1 }}>
        <Grid container spacing={4} alignItems="center">
          <Grid size={{ xs: 12, md: 6 }}>
            <motion.div
              initial={{ opacity: 0, y: shouldReduce ? 0 : 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
            >
              <Typography
                variant="overline"
                sx={{
                  color: 'rgba(255,255,255,0.75)',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  mb: 2,
                  display: 'block',
                }}
              >
                {t('forBusiness.hero.eyebrow', 'For businesses')}
              </Typography>
              <Typography
                component="h1"
                sx={{
                  fontSize: { xs: '2.1rem', md: '3.25rem' },
                  fontWeight: 800,
                  letterSpacing: '-0.03em',
                  lineHeight: 1.08,
                  color: '#fff',
                  mb: 2.5,
                }}
              >
                {t(
                  'forBusiness.hero.headline',
                  'Sell to more local customers — without building a website.'
                )}
              </Typography>
              <Typography
                variant="h6"
                component="p"
                sx={{
                  color: 'rgba(255,255,255,0.85)',
                  fontWeight: 400,
                  mb: 3,
                  lineHeight: 1.65,
                  fontSize: { xs: '1rem', md: '1.15rem' },
                }}
              >
                {t(
                  'forBusiness.hero.subheadline',
                  'Rendasua gives you a storefront, secure payments, AI listings, and delivery agents — ready in under 5 minutes.'
                )}
              </Typography>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                alignItems={{ xs: 'stretch', sm: 'center' }}
              >
                <Button
                  component={RouterLink}
                  to={marketingCta.business?.to ?? signupHref()}
                  onClick={() => trackCtaClick('hero')}
                  variant="contained"
                  size="large"
                  endIcon={<ArrowForward />}
                  data-testid="for-business-hero-cta"
                  sx={{
                    bgcolor: 'white',
                    color: FB_ACCENT,
                    fontWeight: 700,
                    px: 3.5,
                    py: 1.4,
                    fontSize: '1.05rem',
                    '&:hover': { bgcolor: 'grey.50' },
                  }}
                >
                  {marketingCta.business?.label ??
                    t('forBusiness.cta.primary', 'Create my store for free')}
                </Button>
                {!marketingCta.isAuthenticated && (
                  <Button
                    component={RouterLink}
                    to={signupHref('business_restaurant')}
                    onClick={() => trackCtaClick('hero_restaurant')}
                    variant="outlined"
                    size="large"
                    data-testid="for-business-hero-restaurant-cta"
                    sx={{
                      color: '#fff',
                      borderColor: 'rgba(255,255,255,0.7)',
                      fontWeight: 700,
                      px: 3,
                      py: 1.4,
                      fontSize: '1.05rem',
                      '&:hover': {
                        borderColor: '#fff',
                        bgcolor: 'rgba(255,255,255,0.08)',
                      },
                    }}
                  >
                    {t(
                      'forBusiness.cta.restaurant',
                      'Get started as a restaurant'
                    )}
                  </Button>
                )}
              </Stack>
              <Stack
                direction="row"
                flexWrap="wrap"
                useFlexGap
                spacing={2}
                sx={{ mt: 2 }}
              >
                {[
                  t('forBusiness.hero.trust1', 'Free to join'),
                  t('forBusiness.hero.trust2', 'No subscription'),
                  t('forBusiness.hero.trust3', 'Ready in under 5 minutes'),
                ].map((item) => (
                  <Stack key={item} direction="row" spacing={0.5} alignItems="center">
                    <CheckCircle sx={{ fontSize: 16, color: 'rgba(255,255,255,0.85)' }} />
                    <Typography sx={{ color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: 600 }}>
                      {item}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </motion.div>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }} sx={{ display: { xs: 'none', md: 'block' } }}>
            <motion.div
              initial={{ opacity: 0, scale: shouldReduce ? 1 : 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.1 }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'center' }}>
                <MockScreenCard
                  kind="dashboard"
                  title={t(
                    'forBusiness.showcase.dashboard',
                    'Merchant dashboard'
                  )}
                />
              </Box>
            </motion.div>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
};

export default HeroSection;
