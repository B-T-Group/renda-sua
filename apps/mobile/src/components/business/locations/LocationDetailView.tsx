import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, SegmentedButtons, Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { normalizeCommissionPricingMode } from '../../../utils/buyerPrice';
import { NoticeBanner } from '../../common/NoticeBanner';
import { StatusPill } from '../../common/StatusPill';
import { ItemHubRow } from '../item-edit/ItemHubRow';
import { LocationOrdersAvailability } from './LocationOrdersAvailability';
import { earnMoney } from '../../../utils/agentHomeMode';
import { rentsItems, sellsItems } from '../../../types/businessFocus';
import {
  emptyLocationAggregate,
  type LocationOverview,
} from '../../../utils/businessLocationStats';
import {
  shortLocationAddress,
  todayHoursLabel,
  type LocationSettingId,
} from '../../../utils/locationHub';
import { spacing } from '../../../theme/spacing';
import { useLocationTablesEntry } from '../../../hooks/business/useLocationTablesEntry';
import { useIsStripeRail } from '../../../hooks/useIsStripeRail';
import { usePermissions } from '../../../hooks/usePermissions';
import { useProfileMe } from '../../../hooks/useProfileMe';
import { DELEGATION_PERMISSIONS } from '../../../types/delegation';
import { businessApi } from '../../../services/businessApi';

export type LocationDetailActions = {
  onOrders: () => void;
  onItems: () => void;
  onPreview: () => void;
  onSettings: () => void;
  onHours: () => void;
  onLogo: () => void;
  onListings: () => void;
  onRequests: () => void;
  onTables?: () => void;
  onAddAnother?: () => void;
  onBoost?: () => void;
  onSection?: (section: LocationSettingId) => void;
  onRetryStats?: () => void;
};

type Props = {
  overview: LocationOverview;
  focus: unknown;
  currency: string;
  actions: LocationDetailActions;
  statsFailed?: boolean;
  single?: boolean;
  bottomPadding: number;
  refreshControl?: React.ReactElement<RefreshControlProps>;
};

/** Compact location overview: status, three numbers, then grouped settings. */
export function LocationDetailView({
  overview,
  focus,
  currency,
  actions,
  statsFailed = false,
  bottomPadding,
  refreshControl,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors, shadows, swiftRadius } = useTheme();
  const { location, account } = overview;
  const { isStripeRail } = useIsStripeRail();
  const { me } = useProfileMe();
  const { can } = usePermissions(me);
  const tablesEntry = useLocationTablesEntry(location.id);
  const canDedicatedAgents =
    can(DELEGATION_PERMISSIONS.DEDICATED_AGENTS_MANAGE) || Boolean(me?.business?.id);
  const isOwnBusiness = Boolean(me?.business?.id);
  const sells = sellsItems(focus);
  const rents = rentsItems(focus);
  const [mode, setMode] = useState<'sales' | 'rentals'>(sells ? 'sales' : 'rentals');
  const stats = overview.stats ?? emptyLocationAggregate(location.id);
  const missing = statsFailed || !overview.stats;
  const money = (n: number) => (missing ? '–' : earnMoney(n, currency, i18n.language));
  const count = (n: number) => (missing ? '–' : String(n));
  const address = shortLocationAddress(location.address);
  const visible = location.is_active;
  const [openNow, setOpenNow] = useState(true);
  const [businessPaused, setBusinessPaused] = useState(false);
  useEffect(() => {
    let alive = true;
    void businessApi.orders
      .getLocationAvailability(location.id)
      .then((res) => {
        if (!alive) return;
        setOpenNow(res.effective_accepting !== false);
        setBusinessPaused(res.business_accepting_orders === false);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [location.id]);
  const needsHours = location.is_restaurant === true && location.hours_confirmed === false;
  const needsPhone = !isStripeRail && location.mobile_payment_phone?.is_verified !== true;
  const showSales = sells && (!rents || mode === 'sales');
  const showRentals = rents && (!sells || mode === 'rentals');
  const openSection = (section: LocationSettingId) => {
    if (actions.onSection) actions.onSection(section);
    else if (section === 'hours') actions.onHours();
    else if (section === 'tables') actions.onTables?.();
    else actions.onSettings();
  };
  const card = [
    styles.card,
    shadows.sm,
    { backgroundColor: colors.surface, ...swiftRadius.card },
  ];

  return (
    <ScrollView
      testID="location-detail"
      contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
      refreshControl={refreshControl}
    >
      <View style={card}>
        <Text variant="titleLarge" style={{ color: colors.text.primary }}>
          {location.name}
        </Text>
        {address ? (
          <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
            {address}
          </Text>
        ) : null}
        <View style={styles.pills}>
          <StatusPill
            compact
            label={
              visible
                ? t('business.locations.hub.visible', 'Visible')
                : t('business.locations.hub.hidden', 'Hidden')
            }
            backgroundColor={visible ? colors.successTint : colors.primaryTint}
            textColor={visible ? colors.success.dark : colors.text.secondary}
          />
          <StatusPill
            compact
            label={
              openNow
                ? t('business.locations.hub.openNow', 'Open now')
                : t('business.locations.hub.notOpenNow', 'Not open now')
            }
            backgroundColor={openNow ? colors.successTint : colors.primaryTint}
            textColor={openNow ? colors.success.dark : colors.text.secondary}
          />
          {location.is_primary ? (
            <StatusPill
              compact
              label={t('business.locations.primary', 'Primary')}
              backgroundColor={colors.primaryTint}
              textColor={colors.primary.main}
            />
          ) : null}
        </View>
        {businessPaused ? (
          <Text variant="bodySmall" style={{ color: colors.warning.main }}>
            {t(
              'business.locations.hub.businessPaused',
              'Orders are paused for all your locations. Resume that pause first.'
            )}
          </Text>
        ) : null}
      </View>

      {needsHours ? (
        <Button mode="contained" onPress={() => openSection('hours')}>
          {t('business.locations.hub.confirmHours', 'Confirm opening hours')}
        </Button>
      ) : needsPhone ? (
        <Button mode="contained" onPress={() => openSection('payments')}>
          {t('business.locations.hub.verifyPayout', 'Verify payout number')}
        </Button>
      ) : null}

      <ItemHubRow
        testID="setting-commission-pricing"
        icon="tag-outline"
        title={t('business.locations.commissionMode.title', 'Commission pricing model')}
        summary={
          normalizeCommissionPricingMode(location.commission_pricing_mode) === 'included_in_price'
            ? t('business.locations.commissionMode.includedTitle', 'Included in your price')
            : t('business.locations.commissionMode.addedTitle', 'Added to buyer price')
        }
        onPress={() => openSection('commission-pricing')}
      />

      <LocationOrdersAvailability
        allLocations={false}
        locationId={location.id}
        locationName={location.name}
      />

      {sells && rents ? (
        <SegmentedButtons
          value={mode}
          onValueChange={(value) => setMode(value as 'sales' | 'rentals')}
          buttons={[
            { value: 'sales', label: t('business.locations.hub.sales', 'Sales') },
            { value: 'rentals', label: t('business.locations.hub.rentals', 'Rentals') },
          ]}
        />
      ) : null}

      {statsFailed ? (
        <View>
          <NoticeBanner
            tone="warning"
            message={t(
              'business.locations.overview.statsFailed',
              'Numbers are unavailable right now. Pull down to try again.'
            )}
          />
          {actions.onRetryStats ? (
            <Button mode="text" onPress={actions.onRetryStats}>
              {t('common.retry', 'Retry')}
            </Button>
          ) : null}
        </View>
      ) : null}

      <View style={card}>
        <View style={styles.stats}>
          {showSales ? (
            <>
              <Stat label={t('business.locations.hub.salesToday', 'Sales today')} value={money(stats.salesTodayAmount)} />
              <Stat label={t('business.locations.hub.ordersToday', 'Orders today')} value={count(stats.salesTodayCount)} />
              <Stat label={t('business.locations.overview.openOrders', 'Open orders')} value={count(stats.openOrderCount)} />
            </>
          ) : null}
          {showRentals ? (
            <>
              <Stat label={t('business.locations.hub.listings', 'Listings')} value={count(stats.rentalListingCount)} />
              <Stat label={t('business.locations.hub.pendingRequests', 'Pending requests')} value={count(stats.pendingRentalRequestCount)} />
              <Stat label={t('business.locations.hub.activeRentals', 'Active rentals')} value={count(stats.activeRentalCount)} />
            </>
          ) : null}
        </View>
        <Button mode="text" onPress={() => openSection('stats')}>
          {t('business.locations.hub.moreStats', 'View more stats')}
        </Button>
      </View>

      <View style={styles.shortcuts}>
        {sells ? (
          <Button mode="text" onPress={actions.onOrders}>
            {t('business.locations.hub.ordersHere', 'Orders at this location')}
          </Button>
        ) : null}
        <Button mode="text" onPress={actions.onItems}>
          {t('business.locations.manageItems', 'Manage items')}
        </Button>
        {rents ? (
          <Button mode="text" onPress={actions.onListings}>
            {t('business.locations.hub.rentalCatalog', 'Rental catalog')}
          </Button>
        ) : null}
        <Button mode="text" onPress={actions.onPreview}>
          {t('business.locations.overview.preview', 'Preview')}
        </Button>
        {actions.onBoost ? (
          <Button mode="text" onPress={actions.onBoost}>
            {t('business.boosts.store.boost', 'Boost this store')}
          </Button>
        ) : null}
      </View>

      <Text variant="titleSmall">{t('business.locations.hub.daily', 'Daily operations')}</Text>
      <ItemHubRow
        testID="setting-hours"
        icon="clock-outline"
        title={t('business.locations.openClosed.hoursTitle', 'Opening hours')}
        summary={todayHoursLabel(location.operating_hours, t)}
        onPress={() => openSection('hours')}
        todoLabel={needsHours ? t('business.locations.hub.hoursUnconfirmed', 'Hours not confirmed yet') : null}
      />
      <ItemHubRow
        testID="setting-visibility"
        icon="eye-outline"
        title={t('business.locations.hub.visibility', 'Store visibility')}
        summary={
          visible
            ? t('business.locations.hub.visibleHelp', 'Customers can find this location')
            : t('business.locations.hub.hiddenHelp', 'Customers cannot see this location')
        }
        onPress={() => openSection('visibility')}
      />
      <ItemHubRow
        testID="setting-alerts"
        icon="bell-outline"
        title={t('business.locations.hub.alerts', 'Order alerts')}
        summary={
          location.order_alert_phone ||
          t('business.locations.alerts.empty', 'Not set — alerts go to you only.')
        }
        onPress={() => openSection('alerts')}
      />
      {canDedicatedAgents ? (
        <ItemHubRow
          testID="setting-agents"
          icon="account-group-outline"
          title={t('business.locations.hub.dedicatedAgents', 'Dedicated agents')}
          summary={t('business.locations.hub.dedicatedAgentsHelp', 'Pickup agents for this location')}
          onPress={() => openSection('dedicated-agents')}
        />
      ) : null}

      <Text variant="titleSmall">{t('business.locations.hub.details', 'Location details')}</Text>
      <ItemHubRow
        testID="setting-address"
        icon="map-marker-outline"
        title={t('business.locations.address', 'Address')}
        summary={address || t('business.locations.hub.noAddress', 'No address yet')}
        onPress={() => openSection('address')}
      />
      <ItemHubRow
        testID="setting-identity"
        icon="storefront-outline"
        title={t('business.locations.hub.identity', 'Name & logo')}
        summary={location.name}
        onPress={() => openSection('identity')}
      />
      {isOwnBusiness ? (
        <ItemHubRow
          testID="setting-restaurant"
          icon="silverware-fork-knife"
          title={t('business.locations.hub.restaurant', 'Restaurant & cuisine')}
          summary={
            location.is_restaurant
              ? location.cuisine_label || t('business.locations.hub.restaurantOn', 'Listed as a restaurant')
              : t('business.locations.hub.restaurantOff', 'Not a restaurant')
          }
          onPress={() => openSection('restaurant')}
        />
      ) : null}
      {tablesEntry.show ? (
        <ItemHubRow
          testID="setting-tables"
          icon="table-furniture"
          title={t('business.locations.hub.tables', 'Tables')}
          summary={t('business.locations.hub.tablesHelp', 'Eat-in tables for this location')}
          onPress={() => openSection('tables')}
        />
      ) : null}

      <Text variant="titleSmall">{t('business.locations.hub.payments', 'Payments')}</Text>
      <ItemHubRow
        testID="setting-payments"
        icon="wallet-outline"
        title={t('business.locations.gettingPaid.title', 'Getting paid')}
        summary={
          isStripeRail
            ? t('business.locations.hub.stripePayout', 'Card payouts for this location')
            : account
              ? `${t('business.locations.hub.availableBalance', 'Available balance')}: ${earnMoney(account.available_balance, account.currency || currency, i18n.language)}`
              : location.mobile_payment_phone?.phone_e164 ||
                t('business.locations.gettingPaid.noNumber', 'No number yet')
        }
        onPress={() => openSection('payments')}
        todoLabel={needsPhone ? t('business.locations.hub.payoutUnverified', 'Payout number not verified') : null}
      />
      {!isStripeRail ? (
        <ItemHubRow
          testID="setting-customer-pay"
          icon="cash"
          title={t('business.locations.payAfter.section', 'How customers pay')}
          summary={
            location.pay_at_confirm
              ? t('business.locations.hub.payAfterOn', 'Customers pay after you confirm')
              : t('business.locations.hub.payAtOrder', 'Customers pay when they order')
          }
          onPress={() => openSection('customer-pay')}
        />
      ) : null}

      <Text variant="titleSmall">{t('business.locations.hub.manage', 'Manage location')}</Text>
      <ItemHubRow
        testID="setting-manage"
        icon="cog-outline"
        title={t('business.locations.hub.manage', 'Manage location')}
        summary={
          location.is_primary
            ? t('business.locations.more.mainCurrent', "This is your main location. It can't be deleted.")
            : t('business.locations.hub.manageHelp', 'Main location, transfer, or delete')
        }
        onPress={() => openSection('manage')}
      />
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stat}>
      <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
        {label}
      </Text>
      <Text variant="titleMedium" style={{ color: colors.text.primary }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md },
  card: { padding: spacing.md, gap: spacing.sm },
  pills: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1 },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap' },
});
