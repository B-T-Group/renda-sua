import { Box } from '@mui/material';
import React, { lazy, Suspense, useEffect } from 'react';
import { SEOHead } from '../seo';
import { useSEO } from '../../hooks/useSEO';
import { useTranslation } from 'react-i18next';
import { APP_STORE_URL, PLAY_STORE_URL } from '../../hooks/useAppStoreLinks';
import { useHomeAnalytics } from '../../hooks/useHomeAnalytics';
import { homeFaqItems } from '../home/data/homeFaqData';
import RelatedPagesSection from '../seo/RelatedPagesSection';

const STRUCTURED_DATA_ID = 'home-software-app-schema';

function useHomeStructuredData(t: (key: string, defaultValue: string) => string) {
  useEffect(() => {
    if (document.getElementById(STRUCTURED_DATA_ID)) return;
    const script = document.createElement('script');
    script.id = STRUCTURED_DATA_ID;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify([
      {
        '@context': 'https://schema.org',
        '@type': 'MobileApplication',
        name: 'Rendasua',
        description: 'Local marketplace app for buying and renting — connecting shoppers, local businesses, and delivery agents.',
        applicationCategory: 'ShoppingApplication',
        operatingSystem: 'iOS, Android',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        installUrl: [APP_STORE_URL, PLAY_STORE_URL],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: homeFaqItems.map((item) => ({
          '@type': 'Question',
          name: t(item.questionKey, item.defaultQuestion),
          acceptedAnswer: {
            '@type': 'Answer',
            text: t(item.answerKey, item.defaultAnswer),
          },
        })),
      },
    ]);
    document.head.appendChild(script);
    return () => { const el = document.getElementById(STRUCTURED_DATA_ID); if (el) el.remove(); };
  }, [t]);
}

// Above-the-fold: import directly (ships in main chunk)
import HeroSection from '../home/HeroSection';
import TrustStripSection from '../home/TrustStripSection';

// Below-the-fold: lazy-loaded for bundle splitting
const MarketplaceOverviewSection = lazy(() => import('../home/MarketplaceOverviewSection'));
const HowItWorksStorySection = lazy(() => import('../home/HowItWorksStorySection'));
const PersonaSection = lazy(() => import('../home/PersonaSection'));
const PlatformFeaturesSection = lazy(() => import('../home/PlatformFeaturesSection'));
const BrowseProductsPreviewSection = lazy(() => import('../home/BrowseProductsPreviewSection'));
const BusinessGrowthSection = lazy(() => import('../home/BusinessGrowthSection'));
const BecomeAgentSection = lazy(() => import('../home/BecomeAgentSection'));
const CommunityStatsSection = lazy(() => import('../home/CommunityStatsSection'));
const DownloadAppSection = lazy(() => import('../home/DownloadAppSection'));
const HomeFaqSection = lazy(() => import('../home/HomeFaqSection'));

const SectionFallback: React.FC = () => (
  <Box sx={{ minHeight: 400, display: 'flex', alignItems: 'center', justifyContent: 'center' }} />
);

const HomePage: React.FC = () => {
  const { t } = useTranslation();

  useHomeStructuredData(t);
  useHomeAnalytics();

  const seoConfig = useSEO({
    title: t('home.seo.title', 'Rendasua — Local Marketplace to Buy or Rent with Tracked Delivery'),
    description: t(
      'home.seo.description',
      'Buy or rent from verified local shops and restaurants on Rendasua. Track your order on a live map and pay with Mobile Money, card, or Cash at Pickup.'
    ),
    keywords: t(
      'home.seo.keywords',
      'local delivery app, marketplace, online shopping, rentals, rent locally, delivery agent, business storefront, Rendasua app, download Rendasua'
    ),
    type: 'website',
    canonical: 'https://rendasua.com/',
  });

  return (
    <Box sx={{ bgcolor: 'background.default' }}>
      <SEOHead {...seoConfig} />

      {/* === ABOVE THE FOLD === */}
      <HeroSection />
      <TrustStripSection />

      {/* === BELOW THE FOLD — lazy-mounted === */}
      <Suspense fallback={<SectionFallback />}>
        <CommunityStatsSection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <MarketplaceOverviewSection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <HowItWorksStorySection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <PersonaSection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <PlatformFeaturesSection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <BrowseProductsPreviewSection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <BusinessGrowthSection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <BecomeAgentSection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <DownloadAppSection />
      </Suspense>

      <Suspense fallback={<SectionFallback />}>
        <HomeFaqSection />
      </Suspense>

      <RelatedPagesSection
        links={[
          {
            to: '/pricing',
            title: t('nav.pricing', 'Pricing'),
            description: t('seo.relatedPages.pricingDesc', 'Free to join, no subscription. See commission rates across Africa and Canada.'),
          },
          {
            to: '/for-business',
            title: t('nav.forBusiness', 'For Business'),
            description: t('seo.relatedPages.forBusinessDesc', 'Open a verified storefront and get discovered beyond WhatsApp.'),
          },
          {
            to: '/vs/facebook-marketplace',
            title: t('vs.fb.shortTitle', 'Rendasua vs Facebook Marketplace'),
            description: t('seo.relatedPages.vsFbDesc', 'Compare verified storefronts, payments, and live map delivery.'),
          },
          {
            to: '/vs/coinafrique',
            title: t('vs.coinafrique.shortTitle', 'Rendasua vs CoinAfrique'),
            description: t('seo.relatedPages.vsCaDesc', 'Compare commission-only sales against free classifieds and paid boosts.'),
          },
        ]}
      />
    </Box>
  );
};

export default HomePage;
