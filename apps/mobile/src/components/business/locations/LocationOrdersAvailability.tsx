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

/**
 * Pause or resume orders from a location. The switch is business-wide, so with
 * more than one location the card says it applies to all of them.
 */
export function LocationOrdersAvailability({ allLocations }: { allLocations: boolean }) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, shadows, swiftRadius } = useTheme();
  const [state, setState] = useState<OrdersAvailability | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await businessApi.orders.getReliability();
      setState(ordersAvailabilityState(data));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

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

  const accepting = state?.kind === 'accepting';
  const title = !state
    ? t('business.locations.orders.loading', 'Checking orders…')
    : accepting
      ? t('business.locations.orders.accepting', 'Accepting orders')
      : state.kind === 'paused_until'
        ? t('business.locations.orders.pausedUntil', 'Orders paused until {{time}}', {
            time: formatPauseEnd(state.until, i18n.language),
          })
        : t('business.locations.orders.paused', 'Orders paused');

  return (
    <View
      testID="location-orders-availability"
      style={[styles.card, shadows.sm, { backgroundColor: colors.surface, ...swiftRadius.card }]}
    >
      <View style={styles.row}>
        <MaterialCommunityIcons
          name={accepting || !state ? 'storefront-outline' : 'pause-circle-outline'}
          size={22}
          color={accepting || !state ? colors.success.dark : colors.warning.dark}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            testID="location-orders-state"
            variant="titleSmall"
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            {title}
          </Text>
          {allLocations ? (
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
        {state ? (
          accepting ? (
            <Button
              testID="location-pause"
              mode="outlined"
              compact
              disabled={busy}
              onPress={() => setDialog(true)}
            >
              {t('business.locations.orders.pause', 'Pause')}
            </Button>
          ) : (
            <Button
              testID="location-resume"
              mode="contained"
              compact
              disabled={busy}
              buttonColor={colors.primary.main}
              onPress={() => void run(() => businessApi.orders.resumeAvailability())}
            >
              {t('business.locations.orders.resume', 'Resume')}
            </Button>
          )
        ) : null}
      </View>
      <PauseOrdersDialog
        visible={dialog}
        loading={busy}
        onDismiss={() => setDialog(false)}
        onSelectDuration={(duration: PauseDuration) =>
          void run(() => businessApi.orders.pauseAvailability(duration))
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
