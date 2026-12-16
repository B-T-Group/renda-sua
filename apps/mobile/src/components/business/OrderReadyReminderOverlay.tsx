import { observer } from 'mobx-react-lite';
import React from 'react';
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { AppModal } from '../common/AppModal';
import { OrderReadyReminderView } from './OrderReadyReminderView';

/**
 * App-root dialog for the scheduled-order "Is order N ready?" reminder push.
 * Opens on a foreground push and on a notification tap, over any screen.
 */
function OrderReadyReminderOverlayBase() {
  const { orderReadyReminder } = useStore();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { payload } = orderReadyReminder;

  if (!orderReadyReminder.visible || !payload) return null;

  return (
    <AppModal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => orderReadyReminder.dismiss()}
    >
      <Pressable style={styles.scrim} onPress={() => orderReadyReminder.dismiss()}>
        <Pressable
          style={[
            styles.sheet,
            shadows.md,
            {
              backgroundColor: colors.surface,
              borderRadius: borderRadius.xl,
              maxHeight: height * 0.85,
              paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.xs,
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.lg,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <OrderReadyReminderView
            payload={payload}
            uiState={orderReadyReminder.uiState}
            fetchedOrderNumber={orderReadyReminder.fetchedOrderNumber}
            error={orderReadyReminder.error}
            onYes={() => void orderReadyReminder.confirmReady()}
            onNotYet={() => orderReadyReminder.dismiss()}
            onViewOrder={() => orderReadyReminder.viewOrder()}
          />
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

export const OrderReadyReminderOverlay = observer(OrderReadyReminderOverlayBase);

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: { width: '100%' },
});
