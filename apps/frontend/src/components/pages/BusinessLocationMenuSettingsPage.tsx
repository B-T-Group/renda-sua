import {
  ArrowBack as ArrowBackIcon,
  NotificationsNoneOutlined,
  RemoveRedEyeOutlined,
  AccessTime,
  LocalOfferOutlined,
  PlaceOutlined,
  RestaurantOutlined,
  StorefrontOutlined,
  TableRestaurantOutlined,
  AccountBalanceWalletOutlined,
  PaymentsOutlined,
  SettingsOutlined,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Divider,
  Paper,
  Typography,
} from '@mui/material';
import React, { Fragment, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useBusinessLocations } from '../../hooks/useBusinessLocations';
import { useBusinessCatalogScope } from '../../hooks/useBusinessCatalogScope';
import {
  locationSettingPath,
  locationSettingTitle,
  shortLocationAddress,
  type LocationSettingId,
} from '../../utils/locationHub';
import { formatOperatingHoursSummary } from '../../utils/operatingHours';
import { normalizeCommissionPricingMode } from '../../utils/buyerPrice';
import {
  onStoreSetupChange,
  readStoreSetupCache,
} from '../../utils/storeSetupEvents';
import { FinishStoreSetupDialog } from '../business/location-setup/FinishStoreSetupDialog';
import BusinessLocationSelector from '../business/locations/BusinessLocationSelector';
import LocationSettingRow from '../business/locations/LocationSettingRow';
import SEOHead from '../seo/SEOHead';
import { dashboardCacheKeys, readDashboardCache } from '../../utils/dashboardDataCache';

type Setting = LocationSettingId | 'commission-pricing';

const BusinessLocationMenuSettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { profile, loading: profileLoading } = useUserProfileContext();
  const { locations, loading, error, fetchLocations } = useBusinessLocations(
    profile?.business?.id
  );
  const { isViewingOtherBusiness } = useBusinessCatalogScope();
  const [, setRevision] = useState(0);
  const [setupOpen, setSetupOpen] = useState(false);
  const requested = searchParams.get('location');
  const location =
    locations.find((l) => l.id === requested) ??
    locations.find((l) => l.is_primary) ??
    locations[0];

  useEffect(
    () =>
      onStoreSetupChange(() => {
        setRevision((n) => n + 1);
        void fetchLocations(false);
      }),
    [fetchLocations]
  );

  const title = t('locationPicker.settingsTitle', 'Location settings');
  const locationsLoaded = Boolean(
    profile?.business?.id && readDashboardCache(dashboardCacheKeys.locations(profile.business.id))
  );
  const setupStatus = readStoreSetupCache();
  const setup =
    location &&
    setupStatus?.locations?.find((l) => l.locationId === location.id);
  const openSection = (section: Setting) => {
    if (!location) return;
    const search = '?from=location-settings';
    navigate(
      section === 'commission-pricing'
        ? '/business/locations/' + location.id + '/commission-pricing' + search
        : locationSettingPath(location.id, section, search)
    );
  };

  const rows: Array<{
    id: Setting;
    icon: React.ReactNode;
    title: string;
    summary: string;
    warning?: string;
  }> = [];
  const add = (
    id: LocationSettingId,
    icon: React.ReactNode,
    summary: string,
    warning?: string
  ) =>
    rows.push({
      id,
      icon,
      title: locationSettingTitle(id, t),
      summary,
      warning,
    });

  if (location) {
    add(
      'hours',
      <AccessTime />,
      location.operating_hours
        ? formatOperatingHoursSummary(location.operating_hours, (k, d) =>
            t(k, d)
          )
        : t(
            'business.locations.hub.hoursUnconfirmed',
            'Hours not confirmed yet'
          ),
      location.is_restaurant && location.hours_confirmed === false
        ? t(
            'business.locations.hub.hoursUnconfirmed',
            'Hours not confirmed yet'
          )
        : undefined
    );
    rows.push({
      id: 'commission-pricing',
      icon: <LocalOfferOutlined />,
      title: t(
        'business.locations.commissionMode.title',
        'Commission pricing model'
      ),
      summary:
        normalizeCommissionPricingMode(location.commission_pricing_mode) ===
        'included_in_price'
          ? t(
              'business.locations.commissionMode.includedTitle',
              'Included in your price'
            )
          : t(
              'business.locations.commissionMode.addedTitle',
              'Added to buyer price'
            ),
    });
    if (!isViewingOtherBusiness) {
      add(
        'restaurant',
        <RestaurantOutlined />,
        location.is_restaurant
          ? location.cuisine_label ||
              t('business.locations.hub.restaurantOn', 'Listed as a restaurant')
          : t('business.locations.hub.restaurantOff', 'Not a restaurant')
      );
    }
    add(
      'address',
      <PlaceOutlined />,
      shortLocationAddress(location.address) ||
        t('business.locations.hub.noAddress', 'No address yet')
    );
    add('identity', <StorefrontOutlined />, location.name);
    if (location.is_restaurant)
      add(
        'tables',
        <TableRestaurantOutlined />,
        t(
          'business.locations.hub.tablesHelp',
          'Eat-in tables for this location'
        )
      );
    add(
      'visibility',
      <RemoveRedEyeOutlined />,
      location.is_active
        ? t('business.locations.hub.visible', 'Visible')
        : t('business.locations.hub.hidden', 'Hidden')
    );
    add(
      'alerts',
      <NotificationsNoneOutlined />,
      location.order_alert_phone ||
        t('business.locations.alerts.empty', 'Not set — alerts go to you only.')
    );
    add(
      'payments',
      <AccountBalanceWalletOutlined />,
      location.mobile_payment_phone?.phone_e164 ||
        locationSettingTitle('payments', t)
    );
    add(
      'customer-pay',
      <PaymentsOutlined />,
      location.pay_at_confirm
        ? t(
            'business.locations.hub.payAfterOn',
            'Customers pay after you confirm'
          )
        : t(
            'business.locations.hub.payAtOrder',
            'Customers pay when they order'
          )
    );
    add(
      'manage',
      <SettingsOutlined />,
      location.is_primary
        ? t(
            'business.locations.more.mainCurrent',
            "This is your main location. It can't be deleted."
          )
        : t(
            'business.locations.hub.manageHelp',
            'Main location, transfer, or delete'
          )
    );
  }

  return (
    <Container
      maxWidth="md"
      sx={{ px: { xs: 2, sm: 3 }, py: { xs: 2, md: 4 }, maxWidth: 760 }}
    >
      <SEOHead title={title} />
      <Button
        variant="text"
        startIcon={<ArrowBackIcon />}
        onClick={() => navigate('/business/locations')}
        sx={{ mb: 2 }}
      >
        {t('business.locations.title', 'Locations')}
      </Button>
      <Typography variant="h5" component="h1" sx={{ mb: 2, fontWeight: 700 }}>
        {title}
      </Typography>
      {(loading || profileLoading || (Boolean(profile?.business?.id) && !locationsLoaded && !error)) && !location ? (
        <Box sx={{ py: 4, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : null}
      {error ? (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" onClick={() => void fetchLocations(true)}>
              {t('common.retry', 'Retry')}
            </Button>
          }
        >
          {t('locationPicker.loadError', 'Could not load locations.')}
        </Alert>
      ) : null}
      {!loading && !profileLoading && locationsLoaded && !error && !location ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t(
            'business.locations.hub.emptyLine',
            'Add a place customers can order from.'
          )}
        </Alert>
      ) : null}
      {location ? (
        <>
          <BusinessLocationSelector
            testId="settings-location-selector"
            locations={locations}
            value={location.id}
            onChange={(id) =>
              setSearchParams({ location: id }, { replace: true })
            }
          />
          {setup && !setup.completed ? (
            <Alert
              severity="info"
              sx={{ mb: 2 }}
              action={
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => setSetupOpen(true)}
                >
                  {t(
                    'locationPicker.finishSetup',
                    'Finish setting up this location'
                  )}
                </Button>
              }
            >
              {t(
                'locationPicker.finishSetupHelp',
                'Choose pricing and confirm working hours before publishing items.'
              )}
            </Alert>
          ) : null}
          <Paper
            variant="outlined"
            sx={{ borderRadius: 2, overflow: 'hidden' }}
          >
            {rows.map((row, i) => (
              <Fragment key={row.id}>
                {i > 0 ? <Divider /> : null}
                <LocationSettingRow
                  testId={'location-settings-' + row.id}
                  icon={row.icon}
                  title={row.title}
                  summary={row.summary}
                  warning={row.warning}
                  onClick={() => openSection(row.id)}
                />
              </Fragment>
            ))}
          </Paper>
        </>
      ) : null}
      {setupStatus && location ? (
        <FinishStoreSetupDialog
          open={setupOpen}
          status={setupStatus}
          initialLocationId={location.id}
          closeAfterSave
          onClose={() => setSetupOpen(false)}
          onCompleted={() => setSetupOpen(false)}
        />
      ) : null}
    </Container>
  );
};

export default BusinessLocationMenuSettingsPage;
