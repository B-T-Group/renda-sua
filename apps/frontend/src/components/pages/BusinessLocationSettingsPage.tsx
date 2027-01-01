import { ArrowBack as ArrowBackIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useBusinessCatalogScope } from '../../hooks/useBusinessCatalogScope';
import {
  selectBusinessLocation,
  UpdateBusinessLocationData,
  useBusinessLocations,
} from '../../hooks/useBusinessLocations';
import { useBusinessFocus } from '../../hooks/useBusinessFocus';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useBusinessVerification } from '../../hooks/useBusinessVerification';
import { isCashOnlyVerificationStatus } from '../../utils/cashAtPickup';
import { useLocationAggregates } from '../../hooks/useLocationAggregates';
import { usePermissions } from '../../hooks/usePermissions';
import { DELEGATION_PERMISSIONS } from '../../types/delegation';
import {
  isLocationSettingId,
  locationOverviewPath,
  locationSettingPath,
  locationSettingTitle,
  type LocationSettingId,
} from '../../utils/locationHub';
import LocationOverview from '../business/locations/LocationOverview';
import BusinessLocationSelector from '../business/locations/BusinessLocationSelector';
import CommissionPricingModeCard from '../business/location-settings/CommissionPricingModeCard';
import { LocationEditorDirtyProvider, useLocationEditorDirty } from '../../contexts/LocationEditorDirtyContext';
import { useUnsavedLeave } from '../../hooks/useUnsavedLeave';
import { setUnsavedLeaveGuard } from '../../utils/unsavedLeaveGuard';
import LocationStatsPanel from '../business/location-stats/LocationStatsPanel';
import BasicsSection from '../business/location-settings/BasicsSection';
import GettingPaidSection from '../business/location-settings/GettingPaidSection';
import HowCustomersPaySection from '../business/location-settings/HowCustomersPaySection';
import MoreOptionsSection from '../business/location-settings/MoreOptionsSection';
import OpenClosedSection from '../business/location-settings/OpenClosedSection';
import OrderAlertsSection from '../business/location-settings/OrderAlertsSection';
import RestaurantSection from '../business/location-settings/RestaurantSection';
import { LocationSectionActions } from '../business/location-settings/sectionTypes';
import DedicatedAgentsSection from '../business/dedicated-agents/DedicatedAgentsSection';
import { TablesSectionBody } from '../business/location-settings/TablesSection';
import SEOHead from '../seo/SEOHead';
import BusinessLocationsPage from './BusinessLocationsPage';
import {
  ordersPathForLocation,
  previewStorePathForLocation,
  type LocationAggregate,
} from '../../utils/businessLocationStats';

function LocationSettingsBack({
  onClick,
  label,
}: {
  onClick: () => void;
  label: string;
}) {
  return (
    <Button variant="text" startIcon={<ArrowBackIcon />} onClick={onClick} sx={{ mb: 2 }}>
      {label}
    </Button>
  );
}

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

const BusinessLocationSettingsPage: React.FC = () => (
  <LocationEditorDirtyProvider>
    <BusinessLocationSettingsBody />
  </LocationEditorDirtyProvider>
);

const BusinessLocationSettingsBody: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { locationId, section: sectionParam } = useParams();
  const routerLocation = useLocation();
  const [searchParams] = useSearchParams();
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up('md'));
  const { profile, accounts } = useUserProfileContext();
  const { focus } = useBusinessFocus();
  const { isViewingOtherBusiness } = useBusinessCatalogScope();
  const { isStripeRail, loading: railLoading } = useIsStripeRail();
  const { can } = usePermissions();
  const businessId = profile?.business?.id;
  const { status: verificationStatus } = useBusinessVerification(Boolean(businessId));
  const cashOnlyMarket = isCashOnlyVerificationStatus(verificationStatus);
  const dedicatedPath = routerLocation.pathname.includes('/dedicated-agents');
  const section: LocationSettingId | undefined = dedicatedPath
    ? 'dedicated-agents'
    : isLocationSettingId(sectionParam)
      ? sectionParam
      : undefined;
  const { statsByLocation, failed: statsFailed, refresh: refreshStats } =
    useLocationAggregates(Boolean(businessId) && (!section || section === 'stats'));
  const { locations, loading, updateLocation, deleteLocation } =
    useBusinessLocations(businessId);
  const location = selectBusinessLocation(locations, locationId);
  const { dirty, setDirty } = useLocationEditorDirty();
  const confirmLeave = useUnsavedLeave(dirty);
  useEffect(() => {
    setUnsavedLeaveGuard(confirmLeave);
    return () => setUnsavedLeaveGuard(null);
  }, [confirmLeave]);

  useEffect(() => {
    if (!locationId) return;
    if (searchParams.get('edit') === 'hours') {
      navigate(locationSettingPath(locationId, 'hours'), { replace: true });
    } else if (searchParams.get('edit') === 'logo') {
      navigate(locationSettingPath(locationId, 'identity'), { replace: true });
    } else if (routerLocation.hash === '#tables') {
      navigate(locationSettingPath(locationId, 'tables'), { replace: true });
    }
  }, [locationId, searchParams, navigate, routerLocation.hash]);

  const update = async (id: string, data: UpdateBusinessLocationData) => {
    return updateLocation(id, data);
  };

  const removeLocation = async (id: string) => {
    await deleteLocation(id);
    navigate('/business/locations');
  };

  const backToOverview = () => {
    if (!confirmLeave()) return;
    if (!locationId) return;
    if (searchParams.get('from') === 'location-settings') {
      navigate(
        '/business/location-settings?location=' + encodeURIComponent(locationId)
      );
    } else navigate(locationOverviewPath(locationId));
  };

  const actions: LocationSectionActions | null = location
    ? {
        location,
        locations,
        businessId,
        isStripeRail,
        cashOnlyMarket,
        railLoading,
        isOwnBusiness: !isViewingOtherBusiness,
        updateLocation: update,
        deleteLocation: removeLocation,
        onManageItems: () => navigate(`/business/items?location=${location.id}`),
        phoneRequest: 0,
      }
    : null;

  const goBackFromMissing = () => {
    if (section && locationId) navigate(locationOverviewPath(locationId));
    else navigate('/business/locations');
  };

  if (loading && !location) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <LocationSettingsBack onClick={goBackFromMissing} label={t('common.back', 'Back')} />
        <Box sx={{ py: 4, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      </Container>
    );
  }

  if (!location || !actions) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <LocationSettingsBack onClick={goBackFromMissing} label={t('common.back', 'Back')} />
        <Alert severity="warning">
          {t('business.locations.settings.notFound', "We couldn't find this location.")}
        </Alert>
      </Container>
    );
  }

  const editor = section
    ? renderEditor(section, actions, {
        t,
        backToOverview,
        stats: statsByLocation[location.id] ?? null,
        statsFailed,
        focus,
        currency: profile?.currency || 'XAF',
        accounts,
        refreshStats,
      })
    : (
      <LocationOverview
        location={location}
        stats={statsByLocation[location.id] ?? null}
        statsFailed={statsFailed}
        onRetryStats={() => void refreshStats()}
        focus={focus ?? 'sell_items'}
        currency={profile?.currency || 'XAF'}
        isStripeRail={isStripeRail}
        cashOnlyMarket={cashOnlyMarket}
        canDedicatedAgents={can(DELEGATION_PERMISSIONS.DEDICATED_AGENTS_MANAGE) || !isViewingOtherBusiness}
        isOwnBusiness={!isViewingOtherBusiness}
      />
    );

  const main = (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <SEOHead
        title={location.name}
        description={t('business.locations.settings.seo', 'Location settings')}
      />
      <LocationSettingsBack
        onClick={() => {
          if (section) backToOverview();
          else if (confirmLeave()) navigate('/business/locations');
        }}
        label={t('common.back', 'Back')}
      />
      <Typography variant="h5" sx={{ mb: 0.5 }}>
        {location.name}
      </Typography>
      <Box sx={{ mt: 1.5 }}>
        <BusinessLocationSelector
          locations={locations}
          value={location.id}
          onChange={(id) => {
            if (!confirmLeave()) return;
            setDirty(false);
            const target = locations.find((l) => l.id === id);
            let next: LocationSettingId | undefined = section;
            if (target && !target.is_restaurant && section === 'tables')
              next = 'restaurant';
            if (target && next === 'restaurant' && isViewingOtherBusiness)
              next = undefined;
            const search = routerLocation.search;
            if (next === 'dedicated-agents' && dedicatedPath) {
              navigate(locationSettingPath(id, 'dedicated-agents', search));
            } else {
              navigate(
                next
                  ? locationSettingPath(id, next, search)
                  : locationOverviewPath(id, search)
              );
            }
          }}
        />
      </Box>
      {section ? (
        <Typography variant="subtitle1" color="text.secondary" sx={{ mb: 2 }}>
          {locationSettingTitle(section, t)}
        </Typography>
      ) : (
        <Box sx={{ mb: 2 }} />
      )}
      <React.Fragment key={location.id + ':' + (section ?? 'overview')}>
        {editor}
      </React.Fragment>
    </Box>
  );

  if (wide) {
    return (
      <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 }, py: { xs: 2, md: 4 } }}>
        <Stack direction="row" spacing={3} alignItems="flex-start">
          <Box sx={{ width: 320, flexShrink: 0 }}>
            <BusinessLocationsPage embedded />
          </Box>
          {main}
        </Stack>
      </Container>
    );
  }

  return (
    <Container maxWidth="md" sx={{ px: { xs: 2, sm: 3 }, py: { xs: 2, md: 4 }, maxWidth: 760 }}>
      {main}
    </Container>
  );
};

function renderEditor(
  section: LocationSettingId,
  actions: LocationSectionActions,
  ctx: {
    t: (key: string, fallback: string) => string;
    backToOverview: () => void;
    stats: LocationAggregate | null;
    statsFailed: boolean;
    focus: unknown;
    currency: string;
    accounts: Parameters<typeof locationBalance>[0];
    refreshStats: () => Promise<void> | void;
  }
) {
  const { location } = actions;
  if (section === 'hours') {
    return (
      <OpenClosedSection
        {...actions}
        mode="hours"
        startEditing
        onSaved={ctx.backToOverview}
      />
    );
  }
  if (section === 'visibility') {
    return <OpenClosedSection {...actions} mode="visibility" />;
  }
  if (section === 'alerts') {
    return (
      <OrderAlertsSection {...actions} startEditing onSaved={ctx.backToOverview} />
    );
  }
  if (section === 'address') {
    return (
      <BasicsSection
        {...actions}
        mode="address"
        onSaved={ctx.backToOverview}
      />
    );
  }
  if (section === 'identity') {
    return (
      <BasicsSection
        {...actions}
        mode="identity"
        startEditing
        onSaved={ctx.backToOverview}
      />
    );
  }
  if (section === 'restaurant') return <RestaurantSection {...actions} />;
  if (section === 'commission-pricing')
    return (
      <CommissionPricingModeCard
        location={location}
        isOwnBusiness={actions.isOwnBusiness}
        updateLocation={actions.updateLocation}
      />
    );
  if (section === 'tables') return <TablesEditor locationId={location.id} />;
  if (section === 'payments') {
    return (
      <Stack spacing={2}>
        <GettingPaidSection
          {...actions}
          phoneRequest={location.mobile_payment_phone?.is_verified ? 0 : 1}
        />
        <BalanceLine
          balance={locationBalance(ctx.accounts, location.id)}
          t={ctx.t}
        />
      </Stack>
    );
  }
  if (section === 'customer-pay') return <HowCustomersPaySection {...actions} />;
  if (section === 'dedicated-agents') {
    return <DedicatedAgentsSection locationId={location.id} />;
  }
  if (section === 'manage') return <MoreOptionsSection {...actions} />;
  if (section === 'stats') {
    return (
      <StatsEditor
        locationId={location.id}
        stats={ctx.stats}
        statsFailed={ctx.statsFailed}
        focus={ctx.focus}
        currency={ctx.currency}
        accounts={ctx.accounts}
        onItems={actions.onManageItems}
      />
    );
  }
  return null;
}

function StatsEditor({
  locationId,
  stats,
  statsFailed,
  focus,
  currency,
  accounts,
  onItems,
}: {
  locationId: string;
  stats: Parameters<typeof LocationStatsPanel>[0]['stats'];
  statsFailed: boolean;
  focus: unknown;
  currency: string;
  accounts: Parameters<typeof locationBalance>[0];
  onItems: () => void;
}) {
  const navigate = useNavigate();
  return (
    <LocationStatsPanel
      locationId={locationId}
      stats={stats}
      focus={focus ?? 'sell_items'}
      currency={currency}
      failed={statsFailed}
      balance={locationBalance(accounts, locationId)}
      onOrders={() => navigate(ordersPathForLocation(locationId))}
      onItems={onItems}
      onPreview={() => navigate(previewStorePathForLocation(locationId))}
      onListings={() => navigate('/business/rentals/catalog')}
      onRequests={() => navigate('/business/rentals/requests')}
    />
  );
}

function BalanceLine({
  balance,
  t,
}: {
  balance: { amount: number; currency: string } | null;
  t: (key: string, fallback: string) => string;
}) {
  if (!balance) return null;
  return (
    <Typography variant="body2" color="text.secondary">
      {t('business.locations.hub.availableBalance', 'Available balance')}: {balance.amount}{' '}
      {balance.currency}
    </Typography>
  );
}

function TablesEditor({ locationId }: { locationId: string }) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2}>
      <TablesSectionBody locationId={locationId} />
      <Typography variant="body2" color="text.secondary">
        {t(
          'business.locations.hub.tablesHint',
          'Tables are for eat-in at this location. Add cooked food items if this list is empty.'
        )}
      </Typography>
    </Stack>
  );
}

export default BusinessLocationSettingsPage;
