import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { businessApi } from '../../../services/businessApi';
import { PauseOrdersDialog, type PauseDuration } from '../../dialogs/PauseOrdersDialog';
import {
  formatPauseEnd,
  ordersAvailabilityState,
  type OrdersAvailability,
} from '../../../utils/locationOrdersAvailability';

type LocationPauseView = {
  state: OrdersAvailability;
  locationPaused: boolean;
  businessPaused: boolean;
};

/**
 * Pause or resume orders. With `locationId`, the switch is this store only.
 * Without it, the switch is business-wide.
 */
export function LocationOrdersAvailability({
  allLocations,
  locationId,
  locationName,
  canManage = true,
  compact = false,
  pauseScopeMessage,
}: {
  allLocations: boolean;
  locationId?: string;
  locationName?: string;
  canManage?: boolean;
  compact?: boolean;
  pauseScopeMessage?: string;
}) {
  const { t, i18n } = useTranslation();
  const { colors, shadows, swiftRadius } = useTheme();
  const [view, setView] = useState<LocationPauseView | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      if (locationId) {
        const data = await businessApi.orders.getLocationAvailability(locationId);
        const locationPaused = data.accepting_orders === false;
        const businessPaused = data.business_accepting_orders === false;
        setView({
          locationPaused,
          businessPaused,
          state: ordersAvailabilityState({
            accepting_orders: data.effective_accepting === false ? false : true,
            paused_until: data.paused_until ?? data.business_paused_until,
          }),
        });
      } else {
        const data = await businessApi.orders.getReliability();
        setView({
          locationPaused: data.accepting_orders === false,
          businessPaused: data.accepting_orders === false,
          state: ordersAvailabilityState(data),
        });
      }
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [locationId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const run = async (op: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await op();
      await refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      setDialog(false);
    }
  };

  const accepting = view?.state.kind === 'accepting';
  const title = !view
    ? t('business.locations.orders.loading', 'Checking orders…')
    : view.businessPaused && locationId
      ? t('orders.pause.allStoresPaused', 'All stores are paused')
      : accepting
        ? t('business.locations.orders.accepting', 'Accepting orders')
        : view.state.kind === 'paused_until'
          ? t('business.locations.orders.pausedUntil', 'Orders paused until {{time}}', {
              time: formatPauseEnd(view.state.until, i18n.language),
            })
          : t('business.locations.orders.paused', 'Orders paused');

  const pauseThis = () =>
    locationId
      ? (duration: PauseDuration) =>
          businessApi.orders.pauseLocationAvailability(locationId, duration)
      : (duration: PauseDuration) => businessApi.orders.pauseAvailability(duration);

  const resumeThis = () =>
    locationId
      ? businessApi.orders.resumeLocationAvailability(locationId)
      : businessApi.orders.resumeAvailability();

  const pauseLabel = allLocations && !locationId
    ? t('business.orders.pauseAll', 'Pause all')
    : t('orders.pause.store', 'Pause store');

  if (compact) {
    return (
      <View testID="location-orders-availability" style={styles.compact}>
        <Text
          testID="location-orders-state"
          variant="labelLarge"
          style={{ color: accepting || !view ? colors.success.dark : colors.warning.dark, fontWeight: '700' }}
        >
          {!view
            ? t('business.locations.orders.loading', 'Checking orders…')
            : accepting
              ? t('business.orders.acceptingShort', 'Accepting')
              : t('business.orders.pausedShort', 'Paused')}
        </Text>
        {view && canManage ? (
          accepting ? (
            <Button testID="location-pause" mode="text" compact disabled={busy} onPress={() => setDialog(true)}>
              {pauseLabel}
            </Button>
          ) : view.locationPaused && !view.businessPaused ? (
            <Button testID="location-resume" mode="text" compact disabled={busy} onPress={() => void run(resumeThis)}>
              {t('business.locations.orders.resume', 'Resume')}
            </Button>
          ) : null
        ) : null}
        <PauseOrdersDialog
          visible={dialog}
          loading={busy}
          scopeMessage={pauseScopeMessage}
          onDismiss={() => setDialog(false)}
          onSelectDuration={(duration: PauseDuration) => void run(() => pauseThis()(duration))}
        />
      </View>
    );
  }

  return (
    <View
      testID="location-orders-availability"
      style={[styles.card, shadows.sm, { backgroundColor: colors.surface, ...swiftRadius.card }]}
    >
      <View style={styles.row}>
        <MaterialCommunityIcons
          name={accepting || !view ? 'storefront-outline' : 'pause-circle-outline'}
          size={22}
          color={accepting || !view ? colors.success.dark : colors.warning.dark}
        />
        <View style={{ flex: 1, gap: 2 }}>
          {locationName ? (
            <Text variant="labelMedium" style={{ color: colors.text.secondary }} numberOfLines={1}>
              {locationName}
            </Text>
          ) : null}
          <Text
            testID="location-orders-state"
            variant="titleSmall"
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            {title}
          </Text>
          {allLocations && !locationId ? (
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('business.locations.orders.allLocations', 'Applies to all your locations.')}
            </Text>
          ) : null}
          {failed ? (
            <Text variant="bodySmall" style={{ color: colors.error.main }}>
              {t('business.locations.orders.failed', 'Could not update. Try again.')}
            </Text>
          ) : null}
        </View>
        {view && canManage ? (
          accepting ? (
            <Button
              testID="location-pause"
              mode="outlined"
              compact
              disabled={busy}
              onPress={() => setDialog(true)}
            >
              {t('orders.pause.store', 'Pause store')}
            </Button>
          ) : view.locationPaused && !view.businessPaused ? (
            <Button
              testID="location-resume"
              mode="contained"
              compact
              disabled={busy}
              buttonColor={colors.primary.main}
              onPress={() => void run(resumeThis)}
            >
              {t('business.locations.orders.resume', 'Resume')}
            </Button>
          ) : null
        ) : null}
      </View>
      <PauseOrdersDialog
        visible={dialog}
        loading={busy}
        scopeMessage={pauseScopeMessage}
        onDismiss={() => setDialog(false)}
        onSelectDuration={(duration: PauseDuration) => void run(() => pauseThis()(duration))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  compact: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
});
