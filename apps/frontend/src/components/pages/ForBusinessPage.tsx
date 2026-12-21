import { Box } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { SEOHead } from '../seo';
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
  });

  return (
    <Box sx={{ bgcolor: 'background.default' }}>
      <SEOHead {...seoConfig} />
      <HeroSection />
      <TrustMetrics />
      <BenefitsGrid />
      <PromoteSection />
      <ComparisonTable />
      <PricingSection />
      <MerchantJourney />
      <AIWorkflow />
      <FAQ />
      <FinalCTA />
      <StickyMobileCTA />
    </Box>
  );
};

export default ForBusinessPage;
