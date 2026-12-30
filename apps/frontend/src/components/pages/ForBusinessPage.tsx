import { Box } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { SEOHead } from '../seo';
import RelatedPagesSection from '../seo/RelatedPagesSection';
import { useSEO } from '../../hooks/useSEO';
import {
  AIWorkflow,
  BenefitsGrid,
  ComparisonTable,
  FAQ,
  FinalCTA,
  HeroSection,
  MerchantJourney,
  PricingSection,
  PromoteSection,
  StickyMobileCTA,
  TrustMetrics,
} from '../for-business';
import MerchantProductPreview from '../for-business/MerchantProductPreview';
import { useForBusinessPageView } from '../../hooks/useForBusinessTracking';

const ForBusinessPage: React.FC = () => {
  const { t } = useTranslation();
  useForBusinessPageView();

  const seoConfig = useSEO({
    title: t('forBusiness.seo.title', 'Sell on Rendasua — Open a Business Account'),
    description: t(
      'forBusiness.seo.description',
      'Sell to more local customers without a website. Storefront, payments, AI listings, and delivery — ready in under 5 minutes.'
    ),
    keywords: t(
      'forBusiness.seo.keywords',
      'sell online, business account, local storefront, inventory management, online orders, Rendasua business'
    ),
    type: 'website',
    canonical: 'https://rendasua.com/for-business',
    structuredData: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: t('forBusiness.seo.title', 'Sell on Rendasua — Open a Free Local Storefront'),
      url: 'https://rendasua.com/for-business',
    },
  });

  return (
    <Box sx={{ bgcolor: 'background.default' }}>
      <SEOHead {...seoConfig} />
      <HeroSection />
      <TrustMetrics />
      <BenefitsGrid />
      <MerchantProductPreview />
      <PromoteSection />
      <ComparisonTable />
      <PricingSection />
      <MerchantJourney />
      <AIWorkflow />
      <FAQ />
      <FinalCTA />
      {/* Related pages continue the end of the page; keep the sticky bar hidden there too. */}
      <div data-hide-for-business-sticky-cta="">
        <RelatedPagesSection
          breadcrumbs={[
            { label: t('nav.home', 'Home'), to: '/' },
            { label: t('nav.forBusiness', 'For Business') },
          ]}
          links={[
            { to: '/pricing', title: t('nav.pricing', 'Pricing'), description: t('seo.relatedPages.pricingDesc', 'Free to join, no subscription. Compare commission rates by market.') },
            { to: '/vs/facebook-marketplace', title: t('vs.fb.shortTitle', 'Rendasua vs Facebook Marketplace'), description: t('seo.relatedPages.vsFbDesc', 'Compare verified storefronts, payments, and live map delivery.') },
            { to: '/vs/coinafrique', title: t('vs.coinafrique.shortTitle', 'Rendasua vs CoinAfrique'), description: t('seo.relatedPages.vsCaDesc', 'Compare commission-only sales against free classifieds and paid boosts.') },
            { to: '/faq', title: t('footer.faq', 'FAQ'), description: t('seo.relatedPages.faqDesc', 'Read answers on payouts, refunds, and supported markets.') },
          ]}
        />
      </div>
      <StickyMobileCTA />
    </Box>
  );
};

export default ForBusinessPage;
