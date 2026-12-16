import { Box, Container } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import BusinessDashboardHubPage from '../business/BusinessDashboardHubPage';
import BusinessReferralCodeCard from '../business/BusinessReferralCodeCard';
import ReferralPayoutSnapshot from '../common/ReferralPayoutSnapshot';
import { useBusinessDashboardModules } from '../../hooks/useBusinessDashboardModules';
import { useDashboardAggregates } from '../../hooks/useDashboardAggregates';
import { usePendingFailedPickupsCount } from '../../hooks/usePendingFailedPickupsCount';

const BusinessDashboardMorePage: React.FC = () => {
  const { t } = useTranslation();
  const { profile } = useUserProfileContext();
  const {
    aggregates,
    loading,
    error: aggregatesError,
  } = useDashboardAggregates(profile?.business?.id);

  const mainInterest =
    profile?.business?.main_interest ?? 'sell_items';
  const isRentalFocused = mainInterest === 'rent_items';

  const { count: pendingFailedPickupsCount } = usePendingFailedPickupsCount();
  const {
    morePageOrderModules,
    rentalModules,
    insightModules,
    catalogMenuHubModule,
  } = useBusinessDashboardModules({
    aggregates,
    isRentalFocused,
    pendingFailedPickupsCount,
  });

  const sections = [
    {
      title: t('business.dashboard.sections.catalog', 'Catalog & locations'),
      subtitle: t('business.dashboard.moreCatalogHint', 'Image libraries and bulk media tools.'),
      modules: [catalogMenuHubModule],
    },
    {
      title: t(
        'business.dashboard.sections.ordersAndDelivery',
        'Orders & delivery'
      ),
      subtitle: t(
        'business.dashboard.moreOrdersSectionHint',
        'Additional order workflows beyond day-to-day fulfillment.'
      ),
      modules: morePageOrderModules,
    },
    {
      title: t('business.dashboard.sections.rentals', 'Rentals'),
      subtitle: t(
        'business.dashboard.sections.rentalsHint',
        'Rental catalog, client requests, and schedule.'
      ),
      modules: rentalModules,
    },
    {
      title: t(
        'business.dashboard.sections.insights',
        'Insights & records'
      ),
      subtitle: t(
        'business.dashboard.sections.insightsHint',
        'Analytics and business documents.'
      ),
      modules: insightModules,
    },
  ];

  return (
    <>
    <BusinessDashboardHubPage
      seoTitleKey="business.dashboard.morePageSeoTitle"
      seoTitleDefault="More business tools"
      seoDescriptionKey="business.dashboard.morePageSeoDescription"
      seoDescriptionDefault="Refund requests, batch orders, rentals, and analytics."
      pageTitle={t('business.dashboard.morePageTitle', 'More tools')}
      pageSubtitle={t(
        'business.dashboard.morePageSubtitle',
        'Additional workflows that are not needed on every visit.'
      )}
      sections={sections}
      isLoading={loading}
      error={aggregatesError}
    />
    {/* Money and referrals used to sit on the To-do page; they live with the other tools now. */}
    <Container maxWidth="lg" sx={{ mb: 4 }}>
      <Box sx={{ mb: 2 }} data-testid="more-wallet">
        <ReferralPayoutSnapshot source="business" walletPath="/business/accounts" />
      </Box>
      <Box sx={{ mb: 2 }} data-testid="more-referral">
        <BusinessReferralCodeCard />
      </Box>
    </Container>
    </>
  );
};

export default BusinessDashboardMorePage;
