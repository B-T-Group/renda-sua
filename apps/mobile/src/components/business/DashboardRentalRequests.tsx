import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Snackbar, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { rentalsApi } from '../../services/rentalsApi';
import { brandFaceStyle } from '../../theme/fonts';
import { useBusinessReturnConfirmations } from '../../hooks/useBusinessReturnConfirmations';
import type { BusinessRentalRequestRow, BusinessReturnConfirmationRow } from '../../types/rentals';
import { compareSoonestRequestStart } from '../../utils/rentals/dashboardRentalRequests';
import { PagedCarousel } from '../common/PagedCarousel';
import { SkeletonBone } from '../common/SkeletonBone';
import { BusinessRentalRespondDialog } from './rentals/BusinessRentalRespondDialog';
import { isInspectionEnrolled } from '../../utils/rentals/rentalInspection';
import { DashboardRentalRequestCard } from './DashboardRentalRequestCard';
import { DashboardReturnConfirmationCard } from './DashboardReturnConfirmationCard';

type Notice = { id: string; itemName: string; renterName: string; window: 'sla' | 'start' };
type ActionItem =
  | { kind: 'return'; key: string; row: BusinessReturnConfirmationRow }
  | { kind: 'request'; key: string; request: BusinessRentalRequestRow };

/** Approved 26 Nov 2026 notice accent — softer than warning.light (the old solid amber fill). */
const AMBER_EDGE = '#E8A23A';

type Props = {
  /**
   * Rent Home block 1: always load pending requests, whatever
   * rentals_dashboard_requests_enabled says, and render as a Home block.
   */
  homeBlock?: boolean;
  /** Which cards to show: requests (Rent Home block 1), returns (block 3), or both (legacy). */
  show?: 'all' | 'requests' | 'returns';
  /** Reports the pending request count (tab badge, Both segment). */
  onRequestCount?: (count: number) => void;
  /** Home block "See all requests" target (Requests tab, or Rentals → Requests). */
  onSeeAll?: () => void;
};

export function DashboardRentalRequests({ homeBlock = false, show = 'all', onRequestCount, onSeeAll }: Props = {}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const { flags, loading } = useClientFlags();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const [requests, setRequests] = useState<BusinessRentalRequestRow[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [pageWidth, setPageWidth] = useState(0);
  const [target, setTarget] = useState<{ req: BusinessRentalRequestRow; mode: 'available' | 'unavailable' } | null>(null);
  const [snack, setSnack] = useState<string | null>(null);
  const wantsRequests = show !== 'returns';
  const enabled = wantsRequests && !loading && (homeBlock || flags.rentals_dashboard_requests_enabled);
  const returnsEnabled = show !== 'requests' && !loading && flags.rentals_renter_return_report_enabled === true;
  const [loaded, setLoaded] = useState(false);
  const returns = useBusinessReturnConfirmations(returnsEnabled);

  const load = useCallback(async () => {
    const data = await rentalsApi.getDashboardRequests();
    setRequests([...data.requests].sort(compareSoonestRequestStart));
    setNotices(data.expiryNotices);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void load()
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, [enabled, load]);

  useEffect(() => {
    if (enabled && loaded) onRequestCount?.(requests.length);
  }, [enabled, loaded, onRequestCount, requests.length]);

  const onSuccess = useCallback(() => {
    if (!target) return;
    const item = target.req.rental_location_listing.rental_item.name;
    setRequests((rows) => rows.filter((row) => row.id !== target.req.id));
    const key = target.mode === 'available' ? 'business.dashboard.rentalRequests.acceptedToast' : 'business.dashboard.rentalRequests.declinedToast';
    const fallback = target.mode === 'available' ? 'Request accepted for {{item}}' : 'Request declined for {{item}}';
    setSnack(t(key, fallback, { item }));
  }, [t, target]);

  const openReturnInspection = useCallback(
    (row: BusinessReturnConfirmationRow) => {
      if (isInspectionEnrolled(row)) {
        navigation.navigate('BusinessInspection', { bookingId: row.id, stage: 'return' });
        return;
      }
      navigation.navigate('SupportTickets', {
        bookingNumber: row.booking_number ?? undefined,
        rentalBookingId: row.id,
        create: true,
      });
    },
    [navigation]
  );

  const settleReturn = useCallback(
    async (row: BusinessReturnConfirmationRow) => {
      const item = row.rental_location_listing.rental_item.name;
      try {
        const overtime = await returns.confirm(row);
        setSnack(
          overtime
            ? t('business.dashboard.rentalReturns.overtimeToast', 'Return confirmed for {{item}}. The renter was asked to pay for the extra time.', { item })
            : t('business.dashboard.rentalReturns.confirmedToast', 'Return confirmed for {{item}}', { item })
        );
      } catch (e: unknown) {
        setSnack(e instanceof Error ? e.message : t('business.dashboard.rentalReturns.failed', 'Could not confirm the return'));
      }
    },
    [returns, t]
  );

  const onConfirmReturn = useCallback(
    (row: BusinessReturnConfirmationRow) => {
      if (isInspectionEnrolled(row)) {
        openReturnInspection(row);
        return;
      }
      const item = row.rental_location_listing.rental_item.name;
      Alert.alert(
        t('business.dashboard.rentalReturns.confirmTitle', 'Confirm this return?'),
        t('business.dashboard.rentalReturns.confirmBody', 'Check the item first. Confirming completes the rental for {{item}}.', { item }),
        [
          { text: t('business.dashboard.rentalReturns.cancel', 'Cancel'), style: 'cancel' },
          { text: t('business.dashboard.rentalReturns.confirm', 'Confirm return'), onPress: () => void settleReturn(row) },
        ]
      );
    },
    [openReturnInspection, settleReturn, t]
  );

  const renderCard = useCallback(
    (item: ActionItem, width: number) =>
      item.kind === 'return' ? (
        <DashboardReturnConfirmationCard
          row={item.row}
          width={width}
          busy={returns.busyId === item.row.id}
          onOpen={(row) => navigation.navigate('BusinessRentalBookingDetail', { bookingId: row.id })}
          onConfirm={onConfirmReturn}
          onProblem={openReturnInspection}
        />
      ) : (
        <DashboardRentalRequestCard
          request={item.request}
          width={width}
          onAccept={(req) => setTarget({ req, mode: 'available' })}
          onDecline={(req) => setTarget({ req, mode: 'unavailable' })}
        />
      ),
    [navigation, onConfirmReturn, openReturnInspection, returns.busyId]
  );

  const openStudio = useCallback(() => {
    navigation.navigate('BusinessRentalsStudio', { tab: requests.length > 0 ? 'requests' : 'schedule' });
  }, [navigation, requests.length]);

  const currentNotice = notices[0];

  const onDismissNotice = useCallback((id: string) => {
    setNotices((rows) => rows.filter((row) => row.id !== id));
    void rentalsApi.dismissExpiryNotice(id).catch(() => undefined);
  }, []);

  const items: ActionItem[] = [
    ...(show === 'requests' ? [] : returns.rows).map((row): ActionItem => ({ kind: 'return', key: `return-${row.id}`, row })),
    ...requests.map((request): ActionItem => ({ kind: 'request', key: `request-${request.id}`, request })),
  ];
  const hasReturns = returns.rows.length > 0;
  const snackbar = (
    <Snackbar visible={snack != null} onDismiss={() => setSnack(null)} duration={4000}>
      {snack ?? ''}
    </Snackbar>
  );
  if (homeBlock) {
    return (
      <View
        testID="home-requests-block"
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.primary.main,
          borderWidth: 2,
          ...swiftRadius.card,
          padding: spacing.md - 1,
          marginBottom: spacing.sm,
        }}
        onLayout={(event) => {
          const next = event.nativeEvent.layout.width - 2 * (spacing.md - 1) - 4;
          if (next > 0 && Math.abs(next - pageWidth) > 1) setPageWidth(next);
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: borderRadius.icon, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="calendar-check-outline" size={24} color={colors.primary.main} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
              {t('business.dashboard.rentalRequests.sectionTitle', 'Rental requests')}
            </Text>
            <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
              {requests.length > 0 ? (
                <>
                  <Text style={{ color: colors.warning.main, fontWeight: '700' }}>{requests.length}</Text>{' '}
                  {t('business.home.requests.waiting', 'waiting', { count: requests.length })}
                </>
              ) : loaded ? (
                t('business.home.requests.emptyTitle', 'No requests yet')
              ) : (
                ' '
              )}
            </Text>
          </View>
          {loaded ? (
            <Text style={{ fontSize: 36, fontWeight: '800', lineHeight: 40, color: colors.primary.main }}>{requests.length}</Text>
          ) : (
            <SkeletonBone testID="home-requests-count-loading" height={36} width={28} />
          )}
        </View>
        {currentNotice ? (
          <View style={{ marginTop: spacing.sm }}>
            <ExpiryNotice
              notice={currentNotice}
              onDismiss={() => onDismissNotice(currentNotice.id)}
              onView={() => navigation.navigate('BusinessRentalRequestDetail', { requestId: currentNotice.id })}
            />
          </View>
        ) : null}
        {requests.length > 0 && pageWidth > 0 ? (
          <View style={{ marginTop: spacing.sm }}>
            {items.length === 1 ? (
              renderCard(items[0], pageWidth)
            ) : (
              <PagedCarousel
                data={items}
                keyExtractor={(item) => item.key}
                pageWidth={pageWidth}
                autoAdvanceMs={null}
                showDots
                accessibilityLabelForIndex={(current, total) =>
                  t('business.dashboard.rentalRequests.pageA11y', 'Request {{current}} of {{total}}', { current: current + 1, total })
                }
                renderItem={({ item, width }) => renderCard(item, width)}
              />
            )}
          </View>
        ) : loaded && requests.length === 0 ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.sm }}>
            {t('business.home.requests.emptyBody', 'You answer them here once a rental is live.')}
          </Text>
        ) : null}
        <Text
          testID="home-requests-see-all"
          onPress={onSeeAll ?? openStudio}
          style={{ color: colors.primary.main, fontWeight: '700', textAlign: 'center', marginTop: spacing.sm, paddingVertical: 6 }}
        >
          {t('business.home.requests.seeAll', 'See all requests')}
        </Text>
        <BusinessRentalRespondDialog
          visible={target != null}
          mode={target?.mode ?? null}
          request={target?.req ?? null}
          onDismiss={() => setTarget(null)}
          onSuccess={onSuccess}
        />
        {snackbar}
      </View>
    );
  }

  if (items.length === 0 && notices.length === 0) return snack != null ? snackbar : null;

  return (
    <View
      style={{ marginBottom: spacing.md }}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        if (next > 0 && Math.abs(next - pageWidth) > 1) setPageWidth(next);
      }}
      accessibilityLabel={
        hasReturns
          ? t('business.dashboard.rentalReturns.sectionA11y', 'Rental actions, {{count}}', { count: items.length })
          : t('business.dashboard.rentalRequests.sectionA11y', 'Rental requests, {{count}}', { count: requests.length })
      }
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm }}>
        <Text variant="labelLarge">
          {hasReturns
            ? t('business.dashboard.rentalReturns.sectionTitle', 'Rental actions')
            : t('business.dashboard.rentalRequests.sectionTitle', 'Rental requests')}
          {items.length > 0 ? ` ${items.length}` : ''}
        </Text>
        <Text onPress={openStudio} style={{ color: colors.primary.main }}>
          {t('business.dashboard.rentalRequests.seeAll', 'See all')}
        </Text>
      </View>
      {currentNotice ? (
        <ExpiryNotice
          notice={currentNotice}
          onDismiss={() => onDismissNotice(currentNotice.id)}
          onView={() => navigation.navigate('BusinessRentalRequestDetail', { requestId: currentNotice.id })}
        />
      ) : null}
      {items.length > 0 ? (
        pageWidth > 0 ? (
          items.length === 1 ? (
            renderCard(items[0], pageWidth)
          ) : (
            <PagedCarousel
              data={items}
              keyExtractor={(item) => item.key}
              pageWidth={pageWidth}
              autoAdvanceMs={null}
              showDots
              accessibilityLabelForIndex={(current, total) =>
                hasReturns
                  ? t('business.dashboard.rentalReturns.pageA11y', 'Item {{current}} of {{total}}', { current: current + 1, total })
                  : t('business.dashboard.rentalRequests.pageA11y', 'Request {{current}} of {{total}}', { current: current + 1, total })
              }
              renderItem={({ item, width }) => renderCard(item, width)}
            />
          )
        ) : (
          <View style={{ minHeight: 180 }} />
        )
      ) : null}
      <BusinessRentalRespondDialog
        visible={target != null}
        mode={target?.mode ?? null}
        request={target?.req ?? null}
        onDismiss={() => setTarget(null)}
        onSuccess={onSuccess}
      />
      {snackbar}
    </View>
  );
}

function ExpiryNotice({
  notice,
  onDismiss,
  onView,
}: {
  notice: Notice;
  onDismiss: () => void;
  onView: () => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing, typography, borderRadius, shadows, swiftRadius } = useTheme();
  const reason =
    notice.window === 'start'
      ? t(
          'business.dashboard.rentalRequests.expiredStartReason',
          "You didn't reply before the start time. The renter can send a new request."
        )
      : t(
          'business.dashboard.rentalRequests.expiredSlaReason',
          "You didn't reply within 24 hours. The renter can send a new request."
        );
  const who = [notice.itemName, notice.renterName].filter(Boolean).join(' · ');
  return (
    <View
      testID="rental-request-expiry-notice"
      accessibilityRole="summary"
      style={[
        styles.card,
        shadows.sm,
        {
          marginBottom: spacing.sm,
          padding: spacing.md,
          paddingLeft: spacing.md + 4,
          ...swiftRadius.card,
          borderColor: colors.divider,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <View style={[styles.edge, { backgroundColor: AMBER_EDGE }]} />
      <View style={styles.header}>
        <View style={[styles.clock, { backgroundColor: colors.warningTint }]}>
          <MaterialCommunityIcons name="clock-outline" size={18} color={AMBER_EDGE} />
        </View>
        <View style={styles.copy}>
          <Text style={[brandFaceStyle('700'), styles.title, { color: colors.text.primary }]}>
            {t('business.dashboard.rentalRequests.expiredTitle', 'Request expired')}
          </Text>
          {who ? (
            <Text style={[brandFaceStyle('600'), typography.bodySmall, { color: colors.text.primary, marginTop: 2 }]}>
              {who}
            </Text>
          ) : null}
          <Text style={[typography.bodySmall, { color: colors.text.secondary, marginTop: 4 }]}>{reason}</Text>
          <Pressable
            testID="rental-request-expiry-view"
            accessibilityRole="button"
            accessibilityLabel={t('business.dashboard.rentalRequests.viewRequest', 'View request')}
            onPress={onView}
            style={[styles.viewBtn, { backgroundColor: colors.primary.main, marginTop: spacing.sm }]}
          >
            <MaterialCommunityIcons name="arrow-right" size={16} color={colors.primary.contrast} />
            <Text style={[brandFaceStyle('600'), styles.viewLabel, { color: colors.primary.contrast }]}>
              {t('business.dashboard.rentalRequests.viewRequest', 'View request')}
            </Text>
          </Pressable>
        </View>
        <Pressable
          testID="rental-request-expiry-dismiss"
          accessibilityRole="button"
          accessibilityLabel={t('business.dashboard.rentalRequests.dismissNotice', 'Dismiss')}
          onPress={onDismiss}
          hitSlop={8}
          style={[styles.dismiss, { backgroundColor: colors.surfaceInput }]}
        >
          <MaterialCommunityIcons name="close" size={16} color={colors.text.secondary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  edge: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 4,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  clock: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
  },
  viewBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    minHeight: 36,
  },
  viewLabel: {
    fontSize: 14,
    lineHeight: 18,
  },
  dismiss: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
