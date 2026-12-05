import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { StatusPill } from '../../common/StatusPill';
import { LocationOptionArt } from '../location-edit/LocationOptionArt';
import { LocationChips, StatCell } from './locationStatParts';
import { formatBusinessLocationAddress } from '../../../utils/businessLocationDisplay';
import { formatOperatingHoursSummary } from '../../../utils/operatingHours';
import { earnMoney } from '../../../utils/agentHomeMode';
import { rentsItems, sellsItems } from '../../../types/businessFocus';
import {
  locationChips,
  type LocationChip,
  type LocationOverview,
} from '../../../utils/businessLocationStats';
import { spacing } from '../../../theme/spacing';

type Props = {
  overview: LocationOverview;
  focus: unknown;
  currency: string;
  onPress: () => void;
};

/** i18n key and defaults for each attention badge. */
export function chipLabel(
  t: (key: string, options: Record<string, unknown>) => string,
  chip: LocationChip
): string {
  const map: Record<LocationChip['kind'], [string, string, string]> = {
    openOrders: [
      'business.locations.overview.chip.openOrders',
      '{{count}} open order',
      '{{count}} open orders',
    ],
    lowStock: [
      'business.locations.overview.chip.lowStock',
      '{{count}} low stock',
      '{{count}} low stock',
    ],
    pendingRequests: [
      'business.locations.overview.chip.pendingRequests',
      '{{count}} rental request',
      '{{count}} rental requests',
    ],
    handovers: [
      'business.locations.overview.chip.handovers',
      '{{count}} hand-over today',
      '{{count}} hand-overs today',
    ],
  };
  const [key, one, other] = map[chip.kind];
  return t(key, { count: chip.count, defaultValue: one, defaultValue_plural: other });
}

/** List card on the Locations tab: identity, 30-day numbers, and what needs you. */
export function LocationStatCard({ overview, focus, currency, onPress }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, shadows, swiftRadius } = useTheme();
  const { location, stats } = overview;
  const address = formatBusinessLocationAddress(location.address);
  const open = location.is_active;
  const sells = sellsItems(focus);
  const rents = rentsItems(focus);
  const money = (n: number) => earnMoney(n, currency, i18n.language);
  const chips = locationChips(stats, focus);
  const sales = stats ? money(stats.sales30dAmount) : '–';
  const dash = (n: number | undefined) => (stats ? String(n ?? 0) : '–');

  return (
    <Pressable
      testID={`location-card-${location.id}`}
      accessibilityRole="button"
      accessibilityLabel={location.name}
      onPress={onPress}
      style={[
        styles.card,
        shadows.sm,
        { backgroundColor: colors.surface, ...swiftRadius.card },
      ]}
    >
      <View style={styles.head}>
        <View style={[styles.mark, { backgroundColor: colors.primary.hover }]}>
          {location.logo_url ? (
            <Image source={{ uri: location.logo_url }} style={styles.logo} />
          ) : (
            <LocationOptionArt kind="store" size={36} />
          )}
        </View>
        <View style={styles.copy}>
          <View style={styles.nameRow}>
            <Text
              variant="titleMedium"
              style={{ color: colors.text.primary, flexShrink: 1 }}
              numberOfLines={1}
            >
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
          {address ? (
            <Text variant="bodySmall" style={{ color: colors.text.secondary }} numberOfLines={1}>
              {address}
            </Text>
          ) : null}
        </View>
        <MaterialCommunityIcons name="chevron-right" size={22} color={colors.text.secondary} />
      </View>
      <View style={styles.pills}>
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
        <Text variant="bodySmall" style={{ color: colors.text.secondary, flexShrink: 1 }} numberOfLines={1}>
          {formatOperatingHoursSummary(location.operating_hours, t)}
        </Text>
      </View>
      <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
        {t('business.locations.overview.last30', 'Last 30 days')}
      </Text>
      <View style={styles.statsRow}>
        {sells ? (
          <>
            <StatCell
              testID={`location-sales-${location.id}`}
              label={t('business.locations.overview.sales', 'Sales')}
              value={sales}
              color={colors.cta.main}
              flex={1.7}
            />
            <StatCell
              label={t('business.locations.overview.orders', 'Orders')}
              value={dash(stats?.sales30dCount)}
              flex={1.2}
            />
            <StatCell
              label={t('business.locations.overview.items', 'Items')}
              value={dash(stats?.itemCount)}
              last
            />
          </>
        ) : (
          <>
            <StatCell
              label={t('business.locations.overview.rentals', 'Rentals')}
              value={dash(stats?.rentalListingCount)}
            />
            <StatCell
              label={t('business.locations.overview.activeRentals', 'Active rentals')}
              value={dash(stats?.activeRentalCount)}
            />
            <StatCell
              label={t('business.locations.overview.pendingRequests', 'Requests')}
              value={dash(stats?.pendingRentalRequestCount)}
              last
            />
          </>
        )}
      </View>
      {sells && rents && stats ? (
        <Text testID={`location-rental-line-${location.id}`} variant="bodySmall" style={{ color: colors.text.secondary }}>
          {t('business.locations.overview.rentalLine', 'Rentals · {{listings}} listed · {{active}} out now', {
            listings: stats.rentalListingCount,
            active: stats.activeRentalCount,
          })}
        </Text>
      ) : null}
      <LocationChips chips={chips} label={(chip) => chipLabel(t as never, chip)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, marginBottom: spacing.md, gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  mark: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 48, height: 48, borderRadius: 14 },
  copy: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pills: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statsRow: { flexDirection: 'row', paddingVertical: spacing.xxs },
});
