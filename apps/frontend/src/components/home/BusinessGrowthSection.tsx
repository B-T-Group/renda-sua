import { useMarketingCta } from '../../hooks/useMarketingCta';
import { ArrowForward, AutoAwesome, BarChart, Inventory, LocalShipping, People } from '@mui/icons-material';
import { Box, Button, Container, Grid, Stack, Typography, alpha } from '@mui/material';
import { motion } from 'framer-motion';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { HOME_ACCENTS } from './homeTheme';

const businessFeatures = [
  { icon: <Inventory sx={{ fontSize: 22, color: HOME_ACCENTS.business }} />, key: 'home.businessGrowth.features.inventory', defaultLabel: 'Inventory management across locations' },
  { icon: <AutoAwesome sx={{ fontSize: 22, color: HOME_ACCENTS.warning }} />, key: 'home.businessGrowth.features.ai', defaultLabel: 'AI-assisted product descriptions' },
  { icon: <LocalShipping sx={{ fontSize: 22, color: HOME_ACCENTS.primary }} />, key: 'home.businessGrowth.features.delivery', defaultLabel: 'Order & delivery management' },
  { icon: <People sx={{ fontSize: 22, color: HOME_ACCENTS.delivery }} />, key: 'home.businessGrowth.features.messaging', defaultLabel: 'In-app customer messaging' },
  { icon: <BarChart sx={{ fontSize: 22, color: HOME_ACCENTS.info }} />, key: 'home.businessGrowth.features.analytics', defaultLabel: 'Business analytics & growth' },
];

const BusinessGrowthSection: React.FC = () => {
  const { t } = useTranslation();
  const marketingCta = useMarketingCta();

  return (
    <Box
      component="section"
      id="for-business"
      sx={{ py: { xs: 8, md: 14 }, bgcolor: 'background.paper' }}
    >
      <Container maxWidth="lg">
        <Grid container spacing={6} alignItems="center">
          {/* Illustration */}
          <Grid size={{ xs: 12, md: 5 }}>
            <motion.div
              initial={false}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.55 }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'center' }}>
                <svg viewBox="0 0 320 280" style={{ width: '100%', maxWidth: 300 }} aria-hidden="true">
                  {/* Store */}
                  <rect x="40" y="80" width="240" height="160" rx="14" fill={alpha(HOME_ACCENTS.business, 0.07)} stroke={alpha(HOME_ACCENTS.business, 0.2)} strokeWidth="1.5" />
                  <rect x="40" y="56" width="240" height="24" rx="0" fill={HOME_ACCENTS.business} />
                  <rect x="40" y="56" width="240" height="12" rx="14" fill={HOME_ACCENTS.business} />
                  <text x="160" y="73" textAnchor="middle" fill="white" fontSize="11" fontWeight="bold">Your Business</text>
                  {/* Revenue bar chart */}
                  {[60, 80, 50, 90, 70, 100].map((h, i) => (
                    <rect key={i} x={55 + i * 34} y={240 - h} width="22" height={h} rx="4" fill={alpha(HOME_ACCENTS.business, 0.2 + i * 0.1)} />
                  ))}
                  {/* Growth arrow */}
                  <path d="M 55 200 Q 160 160 265 100" stroke={HOME_ACCENTS.business} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeDasharray="0" />
                  <path d="M 255 95 L 265 100 L 260 110" stroke={HOME_ACCENTS.business} strokeWidth="2.5" fill="none" strokeLinecap="round" />
                  {/* AI badge */}
                  <rect x="188" y="95" width="80" height="28" rx="8" fill={HOME_ACCENTS.warning} />
                  <text x="228" y="113" textAnchor="middle" fill="white" fontSize="10" fontWeight="bold">✨ AI powered</text>
                </svg>
              </Box>
            </motion.div>
          </Grid>

          {/* Content */}
          <Grid size={{ xs: 12, md: 7 }}>
            <motion.div
              initial={false}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.55 }}
            >
              <Typography
                variant="overline"
                sx={{ color: HOME_ACCENTS.business, fontWeight: 700, letterSpacing: '0.12em', mb: 2, display: 'block' }}
              >
                {t('home.businessGrowth.eyebrow', 'For businesses')}
              </Typography>
              <Typography
                component="h2"
                sx={{
                  fontSize: { xs: '1.875rem', md: '2.5rem' },
                  fontWeight: 800,
                  letterSpacing: '-0.025em',
                  lineHeight: 1.1,
                  color: 'text.primary',
                  mb: 2,
                }}
              >
                {t('home.businessGrowth.title', 'Get discovered beyond your WhatsApp contacts.')}
              </Typography>
              <Typography variant="body1" sx={{ color: 'text.secondary', mb: 4, lineHeight: 1.7 }}>
                {t(
                  'home.businessGrowth.subtitle',
                  'Look established with a professional storefront — no website build needed. List products or rentals for free, keep 100% of your price, and receive Mobile Money or card orders with tracked delivery.'
                )}
              </Typography>

              {/* Features */}
              <Stack spacing={1.5} sx={{ mb: 4 }}>
                {businessFeatures.map((f) => (
                  <Stack key={f.key} direction="row" spacing={1.5} alignItems="center">
                    <Box sx={{ width: 36, height: 36, borderRadius: 1.5, bgcolor: alpha(HOME_ACCENTS.business, 0.08), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {f.icon}
                    </Box>
                    <Typography variant="body2" sx={{ fontWeight: 500, color: 'text.primary' }}>
                      {t(f.key, f.defaultLabel)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>

              {/* CTAs */}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Button
                  component={RouterLink}
                  to={
                    marketingCta.business?.to ?? '/signup?intent=business_sell'
                  }
                  variant="contained"
                  size="large"
                  endIcon={<ArrowForward />}
                  sx={{ bgcolor: HOME_ACCENTS.business, fontWeight: 700, px: 3, '&:hover': { bgcolor: HOME_ACCENTS.businessDark } }}
                >
                  {marketingCta.business?.label ??
                    t('home.businessGrowth.cta', 'Create Business Account')}
                </Button>
                <Button
                  component={RouterLink}
                  to="/for-business"
                  variant="outlined"
                  size="large"
                  sx={{ borderColor: HOME_ACCENTS.business, color: HOME_ACCENTS.business, fontWeight: 600, borderWidth: 2, '&:hover': { borderWidth: 2 } }}
                >
                  {t('home.businessGrowth.secondaryCta', 'Learn more')}
                </Button>
                <Button
                  component={RouterLink}
                  to="/pricing"
                  variant="text"
                  size="large"
                  sx={{ color: HOME_ACCENTS.business, fontWeight: 600 }}
                >
                  {t('nav.pricing', 'Pricing')}
                </Button>
              </Stack>
            </motion.div>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
};

export default BusinessGrowthSection;
