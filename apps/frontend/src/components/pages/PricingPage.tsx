import { useMarketingCta } from '../../hooks/useMarketingCta';
import { CheckCircleOutline, VerifiedUserOutlined } from '@mui/icons-material';
import {
  Box,
  Button,
  Container,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { SEOHead } from '../seo';
import RelatedPagesSection from '../seo/RelatedPagesSection';
import { useSEO } from '../../hooks/useSEO';
import PricingSection from '../for-business/PricingSection';

const PricingPage: React.FC = () => {
  const { t } = useTranslation();
  const marketingCta = useMarketingCta();

  const structuredData = useMemo(
    () => [
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: t('pricingPage.seo.title', 'Rendasua Pricing — Free Storefront, Commission Only on Sales'),
        url: 'https://rendasua.com/pricing',
        description: t(
          'pricingPage.seo.description',
          'Free to join with no monthly subscription. Shops pay 7% in Africa or 12% in Canada, restaurants pay 5%, and Cash at Pickup is 0%.'
        ),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: t('pricingPage.faq.q1', 'Is there a monthly subscription or setup fee?'),
            acceptedAnswer: {
              '@type': 'Answer',
              text: t(
                'pricingPage.faq.a1',
                'No. Creating a store and listing products or rentals is free. There are no paid tiers or monthly fees.'
              ),
            },
          },
          {
            '@type': 'Question',
            name: t('pricingPage.faq.q2', 'What are Rendasua commission rates by market?'),
            acceptedAnswer: {
              '@type': 'Answer',
              text: t(
                'pricingPage.faq.a2',
                'Default retail commission is 7% in Africa markets and 12% in Canada. Restaurants are 5% in all markets, and Cash at Pickup is 0%.'
              ),
            },
          },
          {
            '@type': 'Question',
            name: t('pricingPage.faq.q3', 'Why pay commission instead of using free classifieds?'),
            acceptedAnswer: {
              '@type': 'Answer',
              text: t(
                'pricingPage.faq.a3',
                'Free classifieds charge upfront for ad boosts and leave you handling chats and delivery alone. On Rendasua, you only pay on completed sales, and buyers get verified storefronts, Mobile Money or card checkout, and live map delivery.'
              ),
            },
          },
        ],
      },
    ],
    [t]
  );

  const seoConfig = useSEO({
    title: t('pricingPage.seo.title', 'Rendasua Pricing — Free Storefront, Commission Only on Sales'),
    description: t(
      'pricingPage.seo.description',
      'Free to join with no monthly subscription. Shops pay 7% in Africa or 12% in Canada, restaurants pay 5%, and Cash at Pickup is 0%.'
    ),
    canonical: 'https://rendasua.com/pricing',
    structuredData,
  });

  const marketRows = [
    {
      market: t('pricingPage.table.africa', 'Africa (Cameroon, Gabon, DR Congo, Senegal)'),
      retail: '7%',
      restaurant: '5%',
      cashPickup: '0%',
      subscription: t('pricingPage.table.free', 'Free (0 FCFA)'),
    },
    {
      market: t('pricingPage.table.canada', 'Canada'),
      retail: '12%',
      restaurant: '5%',
      cashPickup: '0%',
      subscription: t('pricingPage.table.freeCad', 'Free (CA$0)'),
    },
  ];

  return (
    <Box sx={{ bgcolor: 'background.default' }}>
      <SEOHead {...seoConfig} />

      {/* Hero */}
      <Box sx={{ py: { xs: 6, md: 9 }, bgcolor: 'background.paper', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Container maxWidth="md" sx={{ textAlign: 'center' }}>
          <Typography
            variant="overline"
            sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: '0.1em', display: 'block', mb: 1 }}
          >
            {t('pricingPage.hero.eyebrow', 'Transparent pricing')}
          </Typography>
          <Typography
            component="h1"
            sx={{
              fontSize: { xs: '2rem', md: '3rem' },
              fontWeight: 800,
              letterSpacing: '-0.025em',
              lineHeight: 1.12,
              mb: 2,
            }}
          >
            {t('pricingPage.hero.title', 'Free to list. Commission only when you sell.')}
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 640, mx: 'auto', mb: 3, fontSize: '1.05rem' }}>
            {t(
              'pricingPage.hero.subtitle',
              'You keep 100% of the price you enter. Rendasua adds a flat commission on top for the buyer. No subscriptions and no paid tiers.'
            )}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="center" sx={{ mb: 2.5 }}>
            <Button
              component={RouterLink}
              to={marketingCta.business?.to ?? '/signup?intent=business_sell'}
              variant="contained"
              size="large"
              sx={{ fontWeight: 700, px: 4 }}
            >
              {marketingCta.business?.label ??
                t('forBusiness.plans.cta', 'Create your store for free')}
            </Button>
            <Button
              component={RouterLink}
              to="/for-business"
              variant="outlined"
              size="large"
              sx={{ fontWeight: 600 }}
            >
              {t('pricingPage.hero.secondaryCta', 'Explore merchant tools')}
            </Button>
          </Stack>
          <Stack direction="row" spacing={1} justifyContent="center" alignItems="center">
            <VerifiedUserOutlined sx={{ fontSize: 18, color: 'success.main' }} />
            <Typography variant="body2" color="text.secondary">
              {t(
                'home.hero.trustCallout',
                "Every business is verified before it sells. Something wrong? Request a refund within 3 days of delivery. Your delivery isn't done until you say so."
              )}
            </Typography>
          </Stack>
        </Container>
      </Box>

      {/* Live market commission cards */}
      <PricingSection />

      {/* All markets rate table */}
      <Box component="section" sx={{ py: { xs: 6, md: 8 }, bgcolor: 'background.paper' }}>
        <Container maxWidth="md">
          <Typography component="h2" variant="h4" fontWeight={800} textAlign="center" gutterBottom>
            {t('pricingPage.table.heading', 'Commission rates across all markets')}
          </Typography>
          <Typography variant="body1" color="text.secondary" textAlign="center" sx={{ mb: 4 }}>
            {t(
              'pricingPage.table.subheading',
              'One simple rule everywhere: free to join, zero monthly fee, and you keep 100% of your listed price.'
            )}
          </Typography>

          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>{t('pricingPage.table.colMarket', 'Market')}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t('pricingPage.table.colRetail', 'Shops & Retail')}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t('pricingPage.table.colRestaurant', 'Restaurants & Food')}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t('pricingPage.table.colCashPickup', 'Cash at Pickup')}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t('pricingPage.table.colSubscription', 'Monthly Fee')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {marketRows.map((row) => (
                  <TableRow key={row.market}>
                    <TableCell sx={{ fontWeight: 600 }}>{row.market}</TableCell>
                    <TableCell>{row.retail}</TableCell>
                    <TableCell>{row.restaurant}</TableCell>
                    <TableCell>{row.cashPickup}</TableCell>
                    <TableCell>{row.subscription}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Container>
      </Box>

      {/* Why commission vs free classifieds */}
      <Box component="section" sx={{ py: { xs: 6, md: 8 }, bgcolor: 'background.default' }}>
        <Container maxWidth="md">
          <Paper variant="outlined" sx={{ p: { xs: 3, md: 4 }, borderRadius: 3 }}>
            <Typography component="h2" variant="h5" fontWeight={800} gutterBottom>
              {t('pricingPage.whyCommission.title', 'Why a per-sale commission instead of paid ad boosts?')}
            </Typography>
            <Typography variant="body1" color="text.secondary" paragraph>
              {t(
                'pricingPage.whyCommission.body1',
                'Free classified sites let you post for free, then charge upfront for visibility boosts whether you sell or not. They leave you handling messages, payment risk, and delivery on your own.'
              )}
            </Typography>
            <Typography variant="body1" color="text.secondary" paragraph>
              {t(
                'pricingPage.whyCommission.body2',
                'On Rendasua, listing is free and commission applies only when a real order completes. You get a verified storefront, Mobile Money or card checkout, AI product listings, and live tracked delivery.'
              )}
            </Typography>
            <Stack spacing={1.25} sx={{ mt: 2 }}>
              {[
                t('pricingPage.whyCommission.point1', 'No upfront boost fees or monthly subscriptions.'),
                t('pricingPage.whyCommission.point2', 'You keep 100% of your listed price on every order.'),
                t('pricingPage.whyCommission.point3', 'Cash at Pickup orders carry 0% commission.'),
              ].map((point) => (
                <Stack key={point} direction="row" spacing={1} alignItems="center">
                  <CheckCircleOutline sx={{ fontSize: 18, color: 'success.main' }} />
                  <Typography variant="body2">{point}</Typography>
                </Stack>
              ))}
            </Stack>
          </Paper>
        </Container>
      </Box>

      <RelatedPagesSection
        breadcrumbs={[
          { label: t('nav.home', 'Home'), to: '/' },
          { label: t('nav.pricing', 'Pricing') },
        ]}
        links={[
          {
            to: '/for-business',
            title: t('nav.forBusiness', 'For Business'),
            description: t('seo.relatedPages.forBusinessDesc', 'See storefront tools, AI product listings, and merchant onboarding.'),
          },
          {
            to: '/vs/facebook-marketplace',
            title: t('vs.fb.shortTitle', 'Rendasua vs Facebook Marketplace'),
            description: t('seo.relatedPages.vsFbDesc', 'Compare verified storefronts, payments, and tracked delivery.'),
          },
          {
            to: '/vs/coinafrique',
            title: t('vs.coinafrique.shortTitle', 'Rendasua vs CoinAfrique'),
            description: t('seo.relatedPages.vsCaDesc', 'Compare commission-only sales against free classifieds and paid boosts.'),
          },
          {
            to: '/faq',
            title: t('footer.faq', 'FAQ'),
            description: t('seo.relatedPages.faqDesc', 'Read answers on payouts, refunds, and supported markets.'),
          },
        ]}
      />
    </Box>
  );
};

export default PricingPage;
