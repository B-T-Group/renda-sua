import {
  AccessTime,
  AccountBalanceWalletOutlined,
  LocationOnOutlined,
  NotificationsOutlined,
  PaymentsOutlined,
  RestaurantOutlined,
  StorefrontOutlined,
  TableRestaurantOutlined,
  VisibilityOutlined,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Divider,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { BusinessLocation } from '../../../hooks/useBusinessLocations';
import { useLocationAvailability } from '../../../hooks/useLocationAvailability';
import { useLocationTables } from '../../../hooks/useLocationTables';
import { earnMoney } from '../../../utils/agentHomeMode';
import { rentsItems, sellsItems } from '../../../utils/businessFocus';
import {
  emptyLocationAggregate,
  ordersPathForLocation,
  previewStorePathForLocation,
  type LocationAggregate,
} from '../../../utils/businessLocationStats';
import {
  locationSettingPath,
  shortLocationAddress,
  todayHoursLabel,
} from '../../../utils/locationHub';
import LocationOrdersCard from '../location-settings/LocationOrdersCard';
import { LocationNegotiationCard } from '../location-settings/LocationNegotiationCard';
import LocationSettingRow from './LocationSettingRow';
import { BoostStoreButton } from '../boosts/BoostUnavailable';

export default function LocationOverview({
  location,
  stats,
  statsFailed,
  onRetryStats,
  focus,
  currency,
  isStripeRail,
  cashOnlyMarket = false,
  canDedicatedAgents,
  isOwnBusiness,
}: {
  location: BusinessLocation;
  stats: LocationAggregate | null;
  statsFailed: boolean;
  onRetryStats: () => void;
  focus: unknown;
  currency: string;
  isStripeRail: boolean;
  cashOnlyMarket?: boolean;
  canDedicatedAgents: boolean;
  isOwnBusiness: boolean;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const availability = useLocationAvailability(location.id);
  const tables = useLocationTables(location.id, true);
  const sells = sellsItems(focus);
  const rents = rentsItems(focus);
  const [mode, setMode] = useState<'sales' | 'rentals'>(sells ? 'sales' : 'rentals');
  const numbers = stats ?? emptyLocationAggregate(location.id);
  const missing = statsFailed || !stats;
  const money = (n: number) => (missing ? '—' : earnMoney(n, currency, i18n.language));
  const count = (n: number) => (missing ? '—' : String(n));
  const address = shortLocationAddress(location.address);
  const visible = location.is_active;
  const openNow = availability.data?.effective_accepting !== false;
  const businessPaused = availability.data?.business_accepting_orders === false;
  const needsHours =
    location.is_restaurant === true && location.hours_confirmed === false;
  const needsPhone =
    !isStripeRail && location.mobile_payment_phone?.is_verified !== true;
  const showSales = sells && (!rents || mode === 'sales');
  const showRentals = rents && (!sells || mode === 'rentals');

  const go = (section: Parameters<typeof locationSettingPath>[1]) =>
    navigate(locationSettingPath(location.id, section));

  return (
    <Stack spacing={2} data-testid="location-overview">
      <Stack spacing={0.5}>
        <Typography variant="h5" component="h1">
          {location.name}
        </Typography>
        {address ? (
          <Typography variant="body2" color="text.secondary">
            {address}
          </Typography>
        ) : null}
        <Typography variant="body2">
          {visible
            ? t('business.locations.hub.visible', 'Visible')
            : t('business.locations.hub.hidden', 'Hidden')}
          {' · '}
          {openNow
            ? t('business.locations.hub.openNow', 'Open now')
            : t('business.locations.hub.notOpenNow', 'Not open now')}
        </Typography>
        {businessPaused ? (
          <Typography variant="body2" color="warning.dark">
            {t(
              'business.locations.hub.businessPaused',
              'Orders are paused for all your locations. Resume that pause first.'
            )}
          </Typography>
        ) : null}
      </Stack>
      {needsHours ? (
        <Button variant="contained" onClick={() => go('hours')}>
          {t('business.locations.hub.confirmHours', 'Confirm opening hours')}
        </Button>
      ) : needsPhone ? (
        <Button variant="contained" onClick={() => go('payments')}>
          {t('business.locations.hub.verifyPayout', 'Verify payout number')}
        </Button>
      ) : null}
      <LocationOrdersCard allLocations={false} locationId={location.id} />
      <LocationNegotiationCard
        locationId={location.id}
        isRestaurant={Boolean(location.is_restaurant)}
        initialEnabled={Boolean((location as { negotiation_enabled?: boolean }).negotiation_enabled)}
      />
      {sells && rents ? (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={mode}
          onChange={(_, next) => next && setMode(next)}
        >
          <ToggleButton value="sales">
            {t('business.locations.hub.sales', 'Sales')}
          </ToggleButton>
          <ToggleButton value="rentals">
            {t('business.locations.hub.rentals', 'Rentals')}
          </ToggleButton>
        </ToggleButtonGroup>
      ) : null}
      {statsFailed ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={onRetryStats}>
              {t('common.retry', 'Retry')}
            </Button>
          }
        >
          {t(
            'business.locations.overview.statsFailed',
            'Numbers are unavailable right now. Reload the page to try again.'
          )}
        </Alert>
      ) : null}
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack direction="row" spacing={2} justifyContent="space-between">
          {showSales ? (
            <>
              <Stat label={t('business.locations.hub.salesToday', 'Sales today')} value={money(numbers.salesTodayAmount)} />
              <Stat label={t('business.locations.hub.ordersToday', 'Orders today')} value={count(numbers.salesTodayCount)} />
              <Stat label={t('business.locations.overview.openOrders', 'Open orders')} value={count(numbers.openOrderCount)} />
            </>
          ) : null}
          {showRentals ? (
            <>
              <Stat label={t('business.locations.hub.listings', 'Listings')} value={count(numbers.rentalListingCount)} />
              <Stat label={t('business.locations.hub.pendingRequests', 'Pending requests')} value={count(numbers.pendingRentalRequestCount)} />
              <Stat label={t('business.locations.hub.activeRentals', 'Active rentals')} value={count(numbers.activeRentalCount)} />
            </>
          ) : null}
        </Stack>
        <Button size="small" onClick={() => go('stats')} sx={{ mt: 1 }}>
          {t('business.locations.hub.moreStats', 'View more stats')}
        </Button>
      </Paper>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {sells ? (
          <Button size="small" onClick={() => navigate(ordersPathForLocation(location.id))}>
            {t('business.locations.hub.ordersHere', 'Orders at this location')}
          </Button>
        ) : null}
        <Button size="small" onClick={() => navigate(`/business/items?location=${location.id}`)}>
          {t('business.locations.manageItems', 'Manage items')}
        </Button>
        {rents ? (
          <Button size="small" onClick={() => navigate('/business/rentals/catalog')}>
            {t('business.locations.hub.rentalCatalog', 'Rental catalog')}
          </Button>
        ) : null}
        <Button size="small" onClick={() => navigate(previewStorePathForLocation(location.id))}>
          {t('business.locations.overview.preview', 'Preview')}
        </Button>
        <BoostStoreButton locationId={location.id} />
      </Stack>
      <Group title={t('business.locations.hub.daily', 'Daily operations')}>
        <LocationSettingRow
          testId="setting-hours"
          icon={<AccessTime />}
          title={t('business.locations.openClosed.hoursTitle', 'Opening hours')}
          summary={todayHoursLabel(location.operating_hours, t)}
          warning={
            needsHours
              ? t('business.locations.hub.hoursUnconfirmed', 'Hours not confirmed yet')
              : undefined
          }
          onClick={() => go('hours')}
        />
        <LocationSettingRow
          testId="setting-visibility"
          icon={<VisibilityOutlined />}
          title={t('business.locations.hub.visibility', 'Store visibility')}
          summary={
            visible
              ? t('business.locations.hub.visibleHelp', 'Customers can find this location')
              : t('business.locations.hub.hiddenHelp', 'Customers cannot see this location')
          }
          onClick={() => go('visibility')}
        />
        <LocationSettingRow
          testId="setting-alerts"
          icon={<NotificationsOutlined />}
          title={t('business.locations.hub.alerts', 'Order alerts')}
          summary={
            location.order_alert_phone ||
            t('business.locations.alerts.empty', 'Not set — alerts go to you only.')
          }
          onClick={() => go('alerts')}
        />
        {canDedicatedAgents ? (
          <LocationSettingRow
            testId="setting-agents"
            icon={<StorefrontOutlined />}
            title={t('business.locations.hub.dedicatedAgents', 'Dedicated agents')}
            summary={t('business.locations.hub.dedicatedAgentsHelp', 'Pickup agents for this location')}
            onClick={() => go('dedicated-agents')}
          />
        ) : null}
      </Group>
      <Group title={t('business.locations.hub.details', 'Location details')}>
        <LocationSettingRow
          testId="setting-address"
          icon={<LocationOnOutlined />}
          title={t('business.locations.address', 'Address')}
          summary={address || t('business.locations.hub.noAddress', 'No address yet')}
          onClick={() => go('address')}
        />
        <LocationSettingRow
          testId="setting-identity"
          icon={<StorefrontOutlined />}
          title={t('business.locations.hub.identity', 'Name & logo')}
          summary={location.name}
          onClick={() => go('identity')}
        />
        {isOwnBusiness ? (
          <LocationSettingRow
            testId="setting-restaurant"
            icon={<RestaurantOutlined />}
            title={t('business.locations.hub.restaurant', 'Restaurant & cuisine')}
            summary={
              location.is_restaurant
                ? location.cuisine_label || t('business.locations.hub.restaurantOn', 'Listed as a restaurant')
                : t('business.locations.hub.restaurantOff', 'Not a restaurant')
            }
            onClick={() => go('restaurant')}
          />
        ) : null}
        {!tables.error ? (
          <LocationSettingRow
            testId="setting-tables"
            icon={<TableRestaurantOutlined />}
            title={t('business.locations.hub.tables', 'Tables')}
            summary={t('business.locations.hub.tablesHelp', 'Eat-in tables for this location')}
            onClick={() => go('tables')}
          />
        ) : null}
      </Group>
      <Group title={t('business.locations.hub.payments', 'Payments')}>
        <LocationSettingRow
          testId="setting-payments"
          icon={<AccountBalanceWalletOutlined />}
          title={t('business.locations.gettingPaid.title', 'Getting paid')}
          summary={
            cashOnlyMarket
              ? t('business.cashAtPickup.cashOnlyBannerTitle', 'Cash at Pickup active · Mobile Money coming soon')
              : isStripeRail
                ? t('business.locations.hub.stripePayout', 'Card payouts for this location')
                : location.mobile_payment_phone?.phone_e164 ||
                  t('business.locations.gettingPaid.noNumber', 'No number yet')
          }
          warning={
            !cashOnlyMarket && needsPhone
              ? t('business.locations.hub.payoutUnverified', 'Payout number not verified')
              : undefined
          }
          onClick={() => go('payments')}
        />
        <LocationSettingRow
          testId="setting-customer-pay"
          icon={<PaymentsOutlined />}
          title={t('business.locations.payAfter.section', 'How customers pay')}
          summary={
            cashOnlyMarket
              ? t('business.locations.cashAtPickup.lockedSummary', 'Cash at Pickup active (0% commission)')
              : isStripeRail
                ? location.allow_cash_at_pickup === false
                  ? t('business.locations.cashAtPickup.offSummary', 'Online payment only')
                  : t('business.locations.cashAtPickup.onSummary', 'Online payment & Cash at Pickup')
                : location.pay_at_confirm
                  ? t('business.locations.hub.payAfterOn', 'Customers pay after you confirm')
                  : location.allow_cash_at_pickup === false
                    ? t('business.locations.hub.payAtOrder', 'Customers pay when they order')
                    : t(
                        'business.locations.cashAtPickup.mobileMoneyOnSummary',
                        'Mobile Money payment & Cash at Pickup'
                      )
          }
          onClick={() => go('customer-pay')}
        />
      </Group>
      <Group title={t('business.locations.hub.manage', 'Manage location')}>
        <LocationSettingRow
          testId="setting-manage"
          icon={<StorefrontOutlined />}
          title={t('business.locations.hub.manage', 'Manage location')}
          summary={
            location.is_primary
              ? t('business.locations.more.mainCurrent', "This is your main location. It can't be deleted.")
              : t('business.locations.hub.manageHelp', 'Main location, transfer, or delete')
          }
          onClick={() => go('manage')}
        />
      </Group>
    </Stack>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ minWidth: 0, flex: 1 }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="h6">{value}</Typography>
    </Box>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Paper variant="outlined">
      <Typography variant="subtitle2" sx={{ px: 2, pt: 1.5, fontWeight: 700 }}>
        {title}
      </Typography>
      <Divider sx={{ mt: 1 }} />
      {children}
    </Paper>
  );
}
