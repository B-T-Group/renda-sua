import CampaignOutlined from '@mui/icons-material/CampaignOutlined';
import { ArrowBack as ArrowBackIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Stack,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useBusinessCatalogScope } from '../../hooks/useBusinessCatalogScope';
import {
  selectBusinessLocation,
  UpdateBusinessLocationData,
  useBusinessLocations,
} from '../../hooks/useBusinessLocations';
import { useBusinessFocus } from '../../hooks/useBusinessFocus';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useLocationAggregates } from '../../hooks/useLocationAggregates';
import {
  ordersPathForLocation,
  previewStorePathForLocation,
} from '../../utils/businessLocationStats';
import LocationStatsPanel from '../business/location-stats/LocationStatsPanel';
import BasicsSection from '../business/location-settings/BasicsSection';
import ForAllLocationsPanel from '../business/location-settings/ForAllLocationsPanel';
import GettingPaidSection from '../business/location-settings/GettingPaidSection';
import HowCustomersPaySection from '../business/location-settings/HowCustomersPaySection';
import LocationOrdersCard from '../business/location-settings/LocationOrdersCard';
import LocationExpectationsCard from '../business/location-settings/LocationExpectationsCard';
import MoreOptionsSection from '../business/location-settings/MoreOptionsSection';
import OpenClosedSection from '../business/location-settings/OpenClosedSection';
import OrderAlertsSection from '../business/location-settings/OrderAlertsSection';
import RestaurantSection from '../business/location-settings/RestaurantSection';
import { LocationSectionActions } from '../business/location-settings/sectionTypes';
import DedicatedAgentsSection from '../business/dedicated-agents/DedicatedAgentsSection';
import TablesSection from '../business/location-settings/TablesSection';
import SEOHead from '../seo/SEOHead';

function locationBalance(
  accounts: Array<{
    business_location_id?: string | null;
    available_balance?: number;
    currency?: string;
  }> | undefined,
  locationId: string
): { amount: number; currency: string } | null {
  const row = accounts?.find((a) => a.business_location_id === locationId);
  if (!row) return null;
  return { amount: Number(row.available_balance ?? 0), currency: row.currency || 'XAF' };
}

const BusinessLocationSettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { locationId } = useParams();
  const [searchParams] = useSearchParams();
  const { profile, accounts } = useUserProfileContext();
  const { focus } = useBusinessFocus();
  const { statsByLocation, failed: statsFailed } = useLocationAggregates(
    Boolean(profile?.business?.id)
  );
  const { isViewingOtherBusiness } = useBusinessCatalogScope();
  const { isStripeRail, loading: railLoading } = useIsStripeRail();
  const businessId = profile?.business?.id;
  const { locations, loading, updateLocation, deleteLocation } =
    useBusinessLocations(businessId);
  const location = selectBusinessLocation(locations, locationId);
  const [phoneRequest, setPhoneRequest] = useState(0);

  const update = async (id: string, data: UpdateBusinessLocationData) => {
    // auto_withdraw_commissions also gates Stripe Connect payouts. Section
    // saves (hours, name, visibility) must not turn that off.
    return updateLocation(id, data);
  };

  const removeLocation = async (id: string) => {
    await deleteLocation(id);
    navigate('/business/locations');
  };

  const actions: LocationSectionActions | null = location
    ? {
        location,
        locations,
        businessId,
        isStripeRail,
        railLoading,
        isOwnBusiness: !isViewingOtherBusiness,
        updateLocation: update,
        deleteLocation: removeLocation,
        onManageItems: () => navigate(`/business/items?location=${location.id}`),
        phoneRequest,
      }
    : null;

  if (loading && !location) {
    return (
      <Container maxWidth="md" sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Container>
    );
  }

  if (!location || !actions) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Alert severity="warning">
          {t('business.locations.settings.notFound', "We couldn't find this location.")}
        </Alert>
      </Container>
    );
  }

  const verified = location.mobile_payment_phone?.is_verified === true;
  const address = [location.address?.address_line_1, location.address?.city]
    .filter(Boolean)
    .join(', ');

  return (
    <Container
      maxWidth="md"
      sx={{ px: { xs: 2, sm: 3 }, py: { xs: 2, md: 4 }, maxWidth: 760 }}
    >
      <SEOHead
        title={location.name}
        description={t(
          'business.locations.settings.seo',
          'Location settings'
        )}
      />
      <Button
        variant="text"
        startIcon={<ArrowBackIcon />}
        onClick={() => navigate('/business/locations')}
        sx={{ mb: 2 }}
      >
        {t('business.locations.title', 'Locations')}
      </Button>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        justifyContent="space-between"
        alignItems={{ sm: 'center' }}
        sx={{ mb: 2 }}
      >
        <Stack spacing={0.5} sx={{ minWidth: 0 }}>
          <Typography variant="h5" component="h1" sx={{ overflowWrap: 'anywhere' }}>
            {location.name}
          </Typography>
          {address ? (
            <Typography variant="body2" color="text.secondary">
              {address}
            </Typography>
          ) : null}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          <Button
            variant="contained"
            data-testid="location-action-boost"
            startIcon={<CampaignOutlined />}
            onClick={() => navigate('/business/boosts/new?location=' + location.id)}
            sx={{ bgcolor: '#F5B91E', color: '#1B1300', '&:hover': { bgcolor: '#C9930A' } }}
          >
            {t('business.boosts.store.boost', 'Boost this store')}
          </Button>
          <Button variant="text" onClick={actions.onManageItems}>
            {t('business.locations.manageItems', 'Manage items')}
          </Button>
        </Stack>
      </Stack>
      <Box sx={{ mb: 2 }}>
        <LocationStatsPanel
          locationId={location.id}
          stats={statsByLocation[location.id] ?? null}
          focus={focus ?? 'sell_items'}
          currency={profile?.currency || 'XAF'}
          failed={statsFailed}
          balance={locationBalance(accounts, location.id)}
          onOrders={() => navigate(ordersPathForLocation(location.id))}
          onItems={actions.onManageItems}
          onPreview={() => navigate(previewStorePathForLocation(location.id))}
          onListings={() => navigate('/business/rentals/catalog')}
          onRequests={() => navigate('/business/rentals/requests')}
        />
      </Box>
      <Stack spacing={2}>
        <LocationExpectationsCard
          location={location}
          isStripeRail={isStripeRail}
          hasVerifiedPhone={verified}
          onAction={(action) =>
            handleExpectationAction(action, {
              onManageItems: actions.onManageItems,
              showLocation: () => update(location.id, { is_active: true }),
              askForPhone: () => setPhoneRequest((current) => current + 1),
            })
          }
        />
        <LocationOrdersCard allLocations={false} locationId={location.id} />
        <OpenClosedSection
          {...actions}
          startEditing={searchParams.get('edit') === 'hours'}
        />
        <GettingPaidSection {...actions} updateLocation={update} />
        <HowCustomersPaySection {...actions} updateLocation={update} />
        <RestaurantSection {...actions} updateLocation={update} />
        <OrderAlertsSection {...actions} updateLocation={update} />
        <TablesSection locationId={location.id} />
        <DedicatedAgentsSection locationId={location.id} />
        <BasicsSection
          {...actions}
          updateLocation={update}
          startEditing={searchParams.get('edit') === 'logo'}
        />
        <MoreOptionsSection {...actions} updateLocation={update} />
        <ForAllLocationsPanel withPause={false} />
      </Stack>
    </Container>
  );
};

function handleExpectationAction(
  action: string,
  handlers: {
    onManageItems: () => void;
    showLocation: () => Promise<unknown>;
    askForPhone: () => void;
  }
) {
  if (action === 'manageItems') handlers.onManageItems();
  if (action === 'showLocation') void handlers.showLocation();
  if (action === 'verifyPhone' || action === 'addPhone') handlers.askForPhone();
}

export default BusinessLocationSettingsPage;
