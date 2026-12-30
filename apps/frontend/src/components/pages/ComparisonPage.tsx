import { useMarketingCta } from '../../hooks/useMarketingCta';
import { ExpandMore, VerifiedUserOutlined } from '@mui/icons-material';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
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

export type ComparisonVariant = 'facebook-marketplace' | 'coinafrique' | 'rent-vs-buy';

interface ComparisonRow {
  feature: string;
  rendasua: string;
  alternative: string;
}

interface ComparisonFaq {
  q: string;
  a: string;
}

interface ComparisonContent {
  slug: string;
  seoTitle: string;
  seoDescription: string;
  eyebrow: string;
  h1: string;
  intro: string;
  colRendasua: string;
  colAlternative: string;
  rows: ComparisonRow[];
  mathTitle: string;
  mathBody: string;
  faqs: ComparisonFaq[];
  primaryCtaLabel: string;
  primaryCtaTo: string;
}

function useComparisonContent(variant: ComparisonVariant): ComparisonContent {
  const { t } = useTranslation();

  return useMemo(() => {
    switch (variant) {
      case 'facebook-marketplace':
        return {
          slug: '/vs/facebook-marketplace',
          seoTitle: t('vs.fb.seoTitle', 'Rendasua vs Facebook Marketplace — Verified Local Delivery'),
          seoDescription: t(
            'vs.fb.seoDescription',
            'Compare Rendasua and Facebook Marketplace. Get verified storefronts, Mobile Money or card checkout, live delivery tracking, and a 3-day refund window.'
          ),
          eyebrow: t('vs.eyebrow', 'Marketplace comparison'),
          h1: t('vs.fb.h1', 'Rendasua vs Facebook Marketplace'),
          intro: t(
            'vs.fb.intro',
            'Facebook Marketplace is built for informal chats between strangers. Rendasua gives local shops a verified storefront, built-in payments, and tracked delivery to the buyer’s door.'
          ),
          colRendasua: 'Rendasua',
          colAlternative: 'Facebook Marketplace',
          rows: [
            {
              feature: t('vs.rows.verification', 'Seller verification'),
              rendasua: t('vs.fb.r1', 'Every business is verified before selling'),
              alternative: t('vs.fb.a1', 'Open profile listings with no storefront check'),
            },
            {
              feature: t('vs.rows.payments', 'Built-in payments'),
              rendasua: t('vs.fb.r2', 'Mobile Money, Stripe cards, and Cash at Pickup'),
              alternative: t('vs.fb.a2', 'Off-platform cash or manual transfers'),
            },
            {
              feature: t('vs.rows.delivery', 'Tracked delivery'),
              rendasua: t('vs.fb.r3', 'Live map tracking with ETA and in-app receipt confirmation'),
              alternative: t('vs.fb.a3', 'Buyer and seller arrange meetups manually'),
            },
            {
              feature: t('vs.rows.pricing', 'Listing cost'),
              rendasua: t('vs.fb.r4', 'Free to list; flat commission added on completed sales only'),
              alternative: t('vs.fb.a4', 'Free to post; paid Facebook ads needed for reach'),
            },
            {
              feature: t('vs.rows.rentals', 'Local rentals'),
              rendasua: t('vs.fb.r5', 'Native rental catalog for tools, gear, and equipment'),
              alternative: t('vs.fb.a5', 'No structured rental booking workflow'),
            },
          ],
          mathTitle: t('vs.fb.mathTitle', 'Commission math vs paid Facebook ads'),
          mathBody: t(
            'vs.fb.mathBody',
            'With Facebook ads, you pay upfront for clicks even when nobody buys. On Rendasua, you enter your net price and keep 100% of it. Rendasua adds 7% in Africa (12% in Canada, 5% for restaurants, 0% for Cash at Pickup) on top for the buyer.'
          ),
          faqs: [
            {
              q: t('vs.fb.faq1q', 'Can I still share my Rendasua store on WhatsApp and Facebook?'),
              a: t(
                'vs.fb.faq1a',
                'Yes. Every Rendasua business gets a clean storefront link and QR code you can share on WhatsApp Status, Facebook, or Instagram.'
              ),
            },
            {
              q: t('vs.fb.faq2q', 'What happens if an order has a problem on delivery?'),
              a: t(
                'vs.fb.faq2a',
                'Buyers confirm receipt in the app and can request a refund within 3 days of delivery. Your delivery isn’t done until you say so.'
              ),
            },
          ],
          primaryCtaLabel: t('forBusiness.plans.cta', 'Create your store for free'),
          primaryCtaTo: '/signup?intent=business_sell',
        };

      case 'coinafrique':
        return {
          slug: '/vs/coinafrique',
          seoTitle: t('vs.coinafrique.seoTitle', 'Rendasua vs CoinAfrique — Commission-Only Local Marketplace'),
          seoDescription: t(
            'vs.coinafrique.seoDescription',
            'Compare Rendasua and CoinAfrique. Skip upfront ad boosts and get verified storefronts, Mobile Money checkout, and live map delivery in one app.'
          ),
          eyebrow: t('vs.eyebrow', 'Marketplace comparison'),
          h1: t('vs.coinafrique.h1', 'Rendasua vs CoinAfrique'),
          intro: t(
            'vs.coinafrique.intro',
            'CoinAfrique is a classifieds board where buyers call sellers and pay upfront for visibility boosts. Rendasua completes the full order: checkout, Mobile Money payouts, and tracked delivery.'
          ),
          colRendasua: 'Rendasua',
          colAlternative: 'CoinAfrique',
          rows: [
            {
              feature: t('vs.rows.model', 'Business model'),
              rendasua: t('vs.ca.r1', 'Free storefront; commission only on completed sales'),
              alternative: t('vs.ca.a1', 'Free base ads; paid Top boost credits upfront'),
            },
            {
              feature: t('vs.rows.checkout', 'Online checkout'),
              rendasua: t('vs.ca.r2', 'In-app Mobile Money, card, and Cash at Pickup'),
              alternative: t('vs.ca.a2', 'Phone or WhatsApp negotiation outside the app'),
            },
            {
              feature: t('vs.rows.delivery', 'Delivery & tracking'),
              rendasua: t('vs.ca.r3', 'Local delivery agents with live map tracking'),
              alternative: t('vs.ca.a3', 'No built-in courier dispatch or live tracking'),
            },
            {
              feature: t('vs.rows.ai', 'Listing creation'),
              rendasua: t('vs.ca.r4', 'AI photo cleanup and description generator'),
              alternative: t('vs.ca.a4', 'Manual ad entry'),
            },
            {
              feature: t('vs.rows.rentals', 'Buy & rent'),
              rendasua: t('vs.ca.r5', 'Both retail items, restaurants, and local rentals'),
              alternative: t('vs.ca.a5', 'Classified ads only'),
            },
          ],
          mathTitle: t('vs.ca.mathTitle', 'Why pay per sale instead of buying boost credits?'),
          mathBody: t(
            'vs.ca.mathBody',
            'Boost credits cost money before you make a single sale. On Rendasua, listing is free and you keep 100% of your listed price. Our flat commission (7% in Africa, 12% in Canada, 5% for restaurants, 0% for Cash at Pickup) is added only when an order completes.'
          ),
          faqs: [
            {
              q: t('vs.ca.faq1q', 'Does Rendasua charge to publish a product?'),
              a: t('vs.ca.faq1a', 'No. Joining Rendasua and listing products or rentals is completely free with no monthly subscription.'),
            },
            {
              q: t('vs.ca.faq2q', 'Where is Rendasua available today?'),
              a: t(
                'vs.ca.faq2a',
                'Rendasua is live in Cameroon, Gabon, Canada, DR Congo, and Senegal, with Mobile Money in Cameroon and Gabon and Stripe cards in Canada.'
              ),
            },
          ],
          primaryCtaLabel: t('forBusiness.plans.cta', 'Create your store for free'),
          primaryCtaTo: '/signup?intent=business_sell',
        };

      case 'rent-vs-buy':
        return {
          slug: '/vs/rent-vs-buy',
          seoTitle: t('vs.rent.seoTitle', 'Rent Instead of Buying — How Rendasua Local Rentals Work'),
          seoDescription: t(
            'vs.rent.seoDescription',
            'Need a tool, camera, or event gear for a weekend? Compare renting locally on Rendasua vs buying new, with verified hosts and clear daily rates.'
          ),
          eyebrow: t('vs.rent.eyebrow', 'Local rentals guide'),
          h1: t('vs.rent.h1', 'Rent instead of buying: how Rendasua rentals work'),
          intro: t(
            'vs.rent.intro',
            'Some items are worth owning. Others sit in a closet after one weekend. Rendasua lets you rent tools, gear, and equipment from verified local hosts — or list your own barely used items to earn.'
          ),
          colRendasua: t('vs.rent.colRent', 'Rent on Rendasua'),
          colAlternative: t('vs.rent.colBuy', 'Buy new'),
          rows: [
            {
              feature: t('vs.rent.row1', 'Upfront cost'),
              rendasua: t('vs.rent.r1', 'Pay only for the days you need'),
              alternative: t('vs.rent.a1', 'Pay full retail price upfront'),
            },
            {
              feature: t('vs.rent.row2', 'Storage & maintenance'),
              rendasua: t('vs.rent.r2', 'Return after use — zero clutter'),
              alternative: t('vs.rent.a2', 'Store and maintain year-round'),
            },
            {
              feature: t('vs.rent.row3', 'Booking flow'),
              rendasua: t('vs.rent.r3', 'Browse availability, request dates, and confirm in-app'),
              alternative: t('vs.rent.a3', 'Shop around and commit permanently'),
            },
            {
              feature: t('vs.rent.row4', 'Earn from idle gear'),
              rendasua: t('vs.rent.r4', 'Individuals and shops can list rental items for free'),
              alternative: t('vs.rent.a4', 'Idle tools earn nothing at home'),
            },
          ],
          mathTitle: t('vs.rent.mathTitle', 'One marketplace for both owning and renting'),
          mathBody: t(
            'vs.rent.mathBody',
            'Search once on Rendasua to see what you can buy from local shops and what you can rent nearby. Hosts set their own daily or hourly prices and list for free.'
          ),
          faqs: [
            {
              q: t('vs.rent.faq1q', 'Can individuals list their own items for rent?'),
              a: t(
                'vs.rent.faq1a',
                'Yes. Both local businesses and individuals with tools, gear, or household equipment can list rental items on Rendasua.'
              ),
            },
            {
              q: t('vs.rent.faq2q', 'How do rental bookings work?'),
              a: t(
                'vs.rent.faq2a',
                'Choose an item, pick your dates, and send a booking request in the app. The host confirms availability and you coordinate pickup or delivery.'
              ),
            },
          ],
          primaryCtaLabel: t('home.hero.browseRentals', 'Browse Rentals'),
          primaryCtaTo: '/rentals',
        };
    }
  }, [variant, t]);
}

const ComparisonPage: React.FC<{ variant: ComparisonVariant }> = ({ variant }) => {
  const { t } = useTranslation();
  const content = useComparisonContent(variant);
  const marketingCta = useMarketingCta();

  const structuredData = useMemo(
    () => [
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: content.h1,
        description: content.seoDescription,
        author: { '@type': 'Organization', name: 'Rendasua', url: 'https://rendasua.com' },
        publisher: { '@type': 'Organization', name: 'Rendasua', url: 'https://rendasua.com' },
        datePublished: '2026-12-27',
        dateModified: '2026-12-27',
        mainEntityOfPage: `https://rendasua.com${content.slug}`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: content.faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://rendasua.com/' },
          { '@type': 'ListItem', position: 2, name: content.h1, item: `https://rendasua.com${content.slug}` },
        ],
      },
    ],
    [content]
  );

  const seoConfig = useSEO({
    title: content.seoTitle,
    description: content.seoDescription,
    type: 'article',
    canonical: `https://rendasua.com${content.slug}`,
    structuredData,
  });

  return (
    <Box sx={{ bgcolor: 'background.default' }}>
      <SEOHead {...seoConfig} />

      <Box sx={{ py: { xs: 6, md: 8 }, bgcolor: 'background.paper', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Container maxWidth="md">
          <Typography variant="overline" color="primary.main" fontWeight={700} sx={{ letterSpacing: '0.1em' }}>
            {content.eyebrow}
          </Typography>
          <Typography component="h1" sx={{ fontSize: { xs: '2rem', md: '2.75rem' }, fontWeight: 800, lineHeight: 1.15, mt: 1, mb: 2 }}>
            {content.h1}
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ fontSize: '1.05rem', mb: 3 }}>
            {content.intro}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
            <Button component={RouterLink} to={marketingCta.business && content.primaryCtaTo.startsWith('/signup') ? marketingCta.business.to : content.primaryCtaTo} variant="contained" size="large" sx={{ fontWeight: 700 }}>
              {marketingCta.business && content.primaryCtaTo.startsWith('/signup') ? marketingCta.business.label : content.primaryCtaLabel}
            </Button>
            <Button component={RouterLink} to="/pricing" variant="outlined" size="large" sx={{ fontWeight: 600 }}>
              {t('nav.pricing', 'Pricing')}
            </Button>
          </Stack>
          <Stack direction="row" spacing={1} alignItems="center">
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

      <Container maxWidth="md" sx={{ py: { xs: 5, md: 7 } }}>
        <Typography component="h2" variant="h5" fontWeight={800} sx={{ mb: 2.5 }}>
          {t('vs.tableHeading', 'Side-by-side comparison')}
        </Typography>
        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, mb: 5 }}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>{t('vs.colFeature', 'Feature')}</TableCell>
                <TableCell sx={{ fontWeight: 700, color: 'primary.main' }}>{content.colRendasua}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{content.colAlternative}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {content.rows.map((row) => (
                <TableRow key={row.feature}>
                  <TableCell sx={{ fontWeight: 600 }}>{row.feature}</TableCell>
                  <TableCell>{row.rendasua}</TableCell>
                  <TableCell color="text.secondary">{row.alternative}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        <Paper variant="outlined" sx={{ p: { xs: 3, md: 4 }, borderRadius: 2, mb: 5 }}>
          <Typography component="h2" variant="h5" fontWeight={800} gutterBottom>
            {content.mathTitle}
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {content.mathBody}
          </Typography>
        </Paper>

        <Typography component="h2" variant="h5" fontWeight={800} sx={{ mb: 2 }}>
          {t('home.faq.title', 'Frequently asked questions')}
        </Typography>
        {content.faqs.map((faq) => (
          <Accordion key={faq.q} elevation={0} sx={{ border: '1px solid', borderColor: 'divider', mb: 1.5, borderRadius: '10px !important', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMore />}>
              <Typography component="h3" variant="subtitle1" fontWeight={600}>
                {faq.q}
              </Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Typography variant="body2" color="text.secondary">
                {faq.a}
              </Typography>
            </AccordionDetails>
          </Accordion>
        ))}
      </Container>

      <RelatedPagesSection
        breadcrumbs={[
          { label: t('nav.home', 'Home'), to: '/' },
          { label: content.h1 },
        ]}
        links={[
          {
            to: '/pricing',
            title: t('nav.pricing', 'Pricing'),
            description: t('seo.relatedPages.pricingDesc', 'See Rendasua commission rates across Africa and Canada.'),
          },
          {
            to: '/for-business',
            title: t('nav.forBusiness', 'For Business'),
            description: t('seo.relatedPages.forBusinessDesc', 'Open a free verified storefront in under 5 minutes.'),
          },
          {
            to: '/items',
            title: t('footer.forClients', 'Browse Items'),
            description: t('seo.relatedPages.itemsDesc', 'Shop live products from verified local businesses.'),
          },
          {
            to: '/rentals',
            title: t('rentals.title', 'Rentals'),
            description: t('seo.relatedPages.rentalsDesc', 'Rent tools, gear, and equipment from local hosts.'),
          },
        ]}
      />
    </Box>
  );
};

export default ComparisonPage;
