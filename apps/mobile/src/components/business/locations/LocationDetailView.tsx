import React from 'react';
import { Pressable, ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { NoticeBanner } from '../../common/NoticeBanner';
import { StatusPill } from '../../common/StatusPill';
import { StatCell, StatTile } from './locationStatParts';
import { LocationOrdersAvailability } from './LocationOrdersAvailability';
import { formatBusinessLocationAddress } from '../../../utils/businessLocationDisplay';
import { formatOperatingHoursSummary } from '../../../utils/operatingHours';
import { earnMoney } from '../../../utils/agentHomeMode';
import { rentsItems, sellsItems } from '../../../types/businessFocus';
import {
  emptyLocationAggregate,
  type LocationOverview,
} from '../../../utils/businessLocationStats';
import { spacing } from '../../../theme/spacing';
import { useLocationTablesEntry } from '../../../hooks/business/useLocationTablesEntry';

export type LocationDetailActions = {
  onOrders: () => void;
  onItems: () => void;
  onPreview: () => void;
  onSettings: () => void;
  onHours: () => void;
  /** Logo lives in the location form. */
  onLogo: () => void;
  onListings: () => void;
  onRequests: () => void;
  /** Location → Tables (cooked-food locations only). */
  onTables?: () => void;
  /** Only on the one-location tab: a way to add a second location. */
  onAddAnother?: () => void;
  /** Boost ads for this store (paid Facebook ad). */
  onBoost?: () => void;
};

type Props = {
  overview: LocationOverview;
  focus: unknown;
  currency: string;
  actions: LocationDetailActions;
  statsFailed?: boolean;
  /** One-location tab: explain why there is no list. */
  single?: boolean;
  bottomPadding: number;
  refreshControl?: React.ReactElement<RefreshControlProps>;
};

/** One location: today, last 30 days, what needs you, balance, and shortcuts. */
export function LocationDetailView({
  overview,
  focus,
  currency,
  actions,
  statsFailed = false,
  single = false,
  bottomPadding,
  refreshControl,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, shadows, swiftRadius } = useTheme();
  const { location, account } = overview;
  const tablesEntry = useLocationTablesEntry(actions.onTables ? location.id : null);
  const stats = overview.stats ?? emptyLocationAggregate(location.id);
  const sells = sellsItems(focus);
  const rents = rentsItems(focus);
  const money = (n: number) => earnMoney(n, currency, i18n.language);
  const address = formatBusinessLocationAddress(location.address);
  const open = location.is_active;
  const card = [
    styles.card,
    shadows.sm,
    { backgroundColor: colors.surface, ...swiftRadius.card },
  ];
  const hours = formatOperatingHoursSummary(location.operating_hours, t);

  return (
    <ScrollView
      testID="location-detail"
      contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
      refreshControl={refreshControl}
    >
      {single ? (
        <View style={[styles.single, { backgroundColor: colors.primaryTint, ...swiftRadius.card }]}>
          <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
            {t('business.locations.overview.onlyTitle', 'This is your only location')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t(
              'business.locations.overview.onlyBody',
              'Its numbers are here. Add another location if you have a second shop.'
            )}
          </Text>
          {actions.onAddAnother ? (
            <Pressable
              testID="location-add-another"
              accessibilityRole="button"
              onPress={actions.onAddAnother}
              hitSlop={8}
            >
              <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
                {t('business.locations.overview.addAnother', 'Add another location')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {statsFailed ? (
        <NoticeBanner
          tone="warning"
          message={t(
            'business.locations.overview.statsFailed',
            'Numbers are unavailable right now. Pull down to try again.'
          )}
        />
      ) : null}

      <View style={card}>
        <View style={styles.nameRow}>
          <Text variant="titleLarge" style={{ color: colors.text.primary, flexShrink: 1 }}>
            {location.name}
          </Text>
          {location.is_primary ? (
            <StatusPill
              compact
              label={t('business.locations.primary', 'Primary')}
              backgroundColor={colors.primaryTint}
              textColor={colors.primary.main}
            />
          ) : null}
        </View>
        <View style={styles.nameRow}>
          <StatusPill
            compact
            label={
              open
                ? t('business.locations.card.open', 'Open for customers')
                : t('business.locations.card.hidden', 'Hidden from customers')
            }
            backgroundColor={open ? colors.successTint : colors.primaryTint}
            textColor={open ? colors.success.dark : colors.text.secondary}
          />
        </View>
        {address ? (
          <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
            {address}
          </Text>
        ) : null}
        <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
          {hours}
        </Text>
        <View style={styles.links}>
          <Pressable
            testID="location-settings"
            accessibilityRole="button"
            onPress={actions.onSettings}
            hitSlop={8}
            style={styles.link}
          >
            <MaterialCommunityIcons name="cog-outline" size={18} color={colors.primary.main} />
            <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '600' }}>
              {t('business.locations.overview.settings', 'Settings')}
            </Text>
          </Pressable>
          <Pressable
            testID="location-hours"
            accessibilityRole="button"
            onPress={actions.onHours}
            hitSlop={8}
            style={styles.link}
          >
            <MaterialCommunityIcons name="clock-outline" size={18} color={colors.primary.main} />
            <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '600' }}>
              {t('business.locations.hours.setNow', 'Set hours')}
            </Text>
          </Pressable>
          <Pressable
            testID="location-logo"
            accessibilityRole="button"
            onPress={actions.onLogo}
            hitSlop={8}
            style={styles.link}
          >
            <MaterialCommunityIcons name="image-outline" size={18} color={colors.primary.main} />
            <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '600' }}>
              {location.logo_url
                ? t('business.locations.overview.changeLogo', 'Change logo')
                : t('business.locations.overview.addLogo', 'Add logo')}
            </Text>
          </Pressable>
          {tablesEntry.show && actions.onTables ? (
            <Pressable
              testID="location-tables"
              accessibilityRole="button"
              onPress={actions.onTables}
              hitSlop={8}
              style={[
                styles.link,
                {
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 999,
                  backgroundColor: colors.accent.tint,
                },
              ]}
            >
              <MaterialCommunityIcons name="table-furniture" size={18} color={colors.accent.text} />
              <Text variant="labelLarge" style={{ color: colors.accent.text, fontWeight: '700' }}>
                {tablesEntry.count
                  ? t('business.tables.entryCount', 'Tables · {{count}}', { count: tablesEntry.count })
                  : tablesEntry.count === 0
                    ? t('business.tables.entryAdd', 'Add tables')
                    : t('business.tables.title', 'Tables')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <LocationOrdersAvailability
        allLocations={false}
        locationId={location.id}
        locationName={location.name}
      />

      {sells ? (
        <>
          <View style={card}>
            <Text variant="labelLarge" style={[styles.blockTitle, { color: colors.text.secondary }]}>
              {t('business.locations.overview.today', 'Today')}
            </Text>
            <View style={styles.row}>
              <StatCell
                testID="detail-sales-today"
                label={t('business.locations.overview.sales', 'Sales')}
                value={money(stats.salesTodayAmount)}
                color={colors.cta.main}
                flex={1.6}
              />
              <StatCell
                label={t('business.locations.overview.orders', 'Orders')}
                value={String(stats.salesTodayCount)}
              />
              <StatCell
                label={t('business.locations.overview.views7d', 'Views, 7 days')}
                value={String(stats.views7d)}
                flex={1.2}
                last
              />
            </View>
          </View>
          <View style={card}>
            <Text variant="labelLarge" style={[styles.blockTitle, { color: colors.text.secondary }]}>
              {t('business.locations.overview.last30', 'Last 30 days')}
            </Text>
            <View style={styles.row}>
              <StatCell
                testID="detail-sales-30d"
                label={t('business.locations.overview.sales', 'Sales')}
                value={money(stats.sales30dAmount)}
                color={colors.cta.main}
                flex={1.6}
              />
              <StatCell
                label={t('business.locations.overview.orders', 'Orders')}
                value={String(stats.sales30dCount)}
              />
              <StatCell
                label={t('business.locations.overview.items', 'Items')}
                value={String(stats.itemCount)}
                last
              />
            </View>
          </View>
          <View style={styles.tiles}>
            <StatTile
              testID="detail-open-orders"
              label={t('business.locations.overview.openOrders', 'Open orders')}
              value={String(stats.openOrderCount)}
              color={stats.openOrderCount > 0 ? colors.primary.main : undefined}
            />
            <StatTile
              testID="detail-low-stock"
              label={t('business.locations.overview.lowStock', 'Low stock')}
              value={String(stats.lowStockCount)}
              color={stats.lowStockCount > 0 ? colors.error.main : undefined}
            />
          </View>
        </>
      ) : null}

      {rents ? (
        <View style={styles.tiles}>
          <StatTile
            testID="detail-rental-listings"
            label={t('business.locations.overview.rentals', 'Rentals')}
            value={String(stats.rentalListingCount)}
          />
          <StatTile
            testID="detail-pending-requests"
            label={t('business.locations.overview.pendingRequests', 'Requests')}
            value={String(stats.pendingRentalRequestCount)}
            color={stats.pendingRentalRequestCount > 0 ? colors.warning.dark : undefined}
          />
          <StatTile
            testID="detail-active-rentals"
            label={t('business.locations.overview.activeRentals', 'Active rentals')}
            value={String(stats.activeRentalCount)}
          />
        </View>
      ) : null}

      {account ? (
        <View style={[card, styles.balance]}>
          <MaterialCommunityIcons name="wallet-outline" size={22} color={colors.primary.main} />
          <View style={{ flex: 1 }}>
            <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
              {t('business.locations.overview.balance', 'Location balance')}
            </Text>
            <Text
              testID="detail-balance"
              variant="titleMedium"
              style={{ color: colors.text.primary, fontWeight: '700' }}
            >
              {earnMoney(account.available_balance, account.currency, i18n.language)}
            </Text>
          </View>
          <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
            {t('business.locations.overview.available', 'Available')}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {sells ? (
          <Button
            testID="location-action-orders"
            mode="contained"
            onPress={actions.onOrders}
            buttonColor={colors.primary.main}
          >
            {stats.openOrderCount > 0
              ? t('business.locations.overview.handleOrders', 'Handle orders ({{count}})', {
                  count: stats.openOrderCount,
                })
              : t('business.locations.overview.viewOrders', 'View orders')}
          </Button>
        ) : null}
        {rents ? (
          <Button
            testID="location-action-requests"
            mode={sells ? 'outlined' : 'contained'}
            onPress={actions.onRequests}
            buttonColor={sells ? undefined : colors.primary.main}
          >
            {stats.pendingRentalRequestCount > 0
              ? t('business.locations.overview.reviewRequests', 'Review requests ({{count}})', {
                  count: stats.pendingRentalRequestCount,
                })
              : t('business.locations.overview.viewRequests', 'View requests')}
          </Button>
        ) : null}
        <View style={styles.actionRow}>
          {sells ? (
            <Button
              testID="location-action-items"
              mode="outlined"
              style={styles.half}
              onPress={actions.onItems}
            >
              {t('business.locations.overview.viewItems', 'View items')}
            </Button>
          ) : null}
          {rents ? (
            <Button
              testID="location-action-listings"
              mode="outlined"
              style={styles.half}
              onPress={actions.onListings}
            >
              {t('business.locations.overview.viewListings', 'View listings')}
            </Button>
          ) : null}
          {sells && actions.onBoost ? (
            <Button
              testID="location-action-boost"
              mode="contained"
              icon="bullhorn-outline"
              style={styles.half}
              buttonColor={colors.accent.main}
              textColor={colors.accent.ink}
              onPress={actions.onBoost}
            >
              {t('business.boosts.store.boost', 'Boost this store')}
            </Button>
          ) : null}
          {sells ? (
            <Button
              testID="location-action-preview"
              mode="outlined"
              style={styles.half}
              onPress={actions.onPreview}
            >
              {t('stores.previewCtaButton', 'Preview store')}
            </Button>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.sm, gap: spacing.xs },
  card: { padding: spacing.sm, gap: spacing.xxs },
  single: { padding: spacing.sm, gap: spacing.xxs },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xs, marginTop: spacing.xs },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  blockTitle: { fontWeight: '600', marginBottom: spacing.xxs },
  row: { flexDirection: 'row' },
  tiles: { flexDirection: 'row', gap: spacing.xs },
  balance: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  actions: { gap: spacing.xs, marginTop: spacing.xs },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  half: { flexGrow: 1, flexBasis: '45%' },
});
