import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import type { OrderReadyReminderPayload } from '../../notifications/interruptRegistry';
import type { OrderReadyReminderUiState } from '../../stores/OrderReadyReminderStore';
import {
  formatReminderItemLabel,
  formatReminderPickupTime,
} from '../../utils/orderReadyReminder';

interface Props {
  payload: OrderReadyReminderPayload;
  uiState: OrderReadyReminderUiState;
  /** Order number read from the server when the push did not carry one. */
  fetchedOrderNumber: string | null;
  error: string | null;
  onYes: () => void;
  onNotYet: () => void;
  onViewOrder: () => void;
}

const NOTICE_KEYS: Partial<Record<OrderReadyReminderUiState, [string, string]>> = {
  already_ready: [
    'orders.readyReminder.alreadyReady',
    'This order is already marked ready.',
  ],
  closed: ['orders.readyReminder.closed', 'This order was cancelled.'],
  not_ready_to_mark: [
    'orders.readyReminder.notReadyToMark',
    'This order can’t be marked ready right now.',
  ],
  done: ['orders.readyReminder.done', 'Order marked ready.'],
};

/** "Is order N of <item> ready?" body: order, item, time, and the Yes / Not yet answer. */
export function OrderReadyReminderView({
  payload,
  uiState,
  fetchedOrderNumber,
  error,
  onYes,
  onNotYet,
  onViewOrder,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius, typography } = useTheme();
  const orderNumber = payload.orderNumber || fetchedOrderNumber || '';
  const item = formatReminderItemLabel(payload.itemName, payload.itemCount);
  const time = formatReminderPickupTime(payload.pickupAt, i18n.language);
  const notice = NOTICE_KEYS[uiState];
  const asking = uiState === 'checking' || uiState === 'ask' || uiState === 'submitting';
  const busy = uiState === 'submitting';

  return (
    <View testID="order-ready-reminder">
      <View
        style={[
          styles.badge,
          { backgroundColor: colors.primaryTint, alignSelf: 'center' },
        ]}
      >
        <MaterialCommunityIcons
          name={uiState === 'done' ? 'check-circle-outline' : 'clipboard-check-outline'}
          size={28}
          color={colors.primary.main}
        />
      </View>
      <Text
        accessibilityRole="header"
        style={[
          typography.h4,
          { color: colors.text.primary, textAlign: 'center', marginTop: spacing.md },
        ]}
      >
        {orderNumber
          ? t('orders.readyReminder.title', 'Is order {{orderNumber}} ready?', { orderNumber })
          : t('orders.readyReminder.titleNoNumber', 'Is this order ready?')}
      </Text>

      {item || time ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.pageBackground,
              borderColor: colors.border,
              borderRadius: borderRadius.lg,
              padding: spacing.md,
              marginTop: spacing.md,
            },
          ]}
        >
          {item ? (
            <Text
              numberOfLines={2}
              style={[typography.body1, { color: colors.text.primary, fontWeight: '600' }]}
            >
              {item}
            </Text>
          ) : null}
          {time ? (
            <View style={[styles.row, { marginTop: item ? spacing.xs : 0 }]}>
              <MaterialCommunityIcons
                name="clock-outline"
                size={16}
                color={colors.text.secondary}
              />
              <Text style={[typography.body2, { color: colors.text.secondary, flexShrink: 1 }]}>
                {t('orders.readyReminder.readyBy', 'Ready by {{time}}', { time })}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {notice ? (
        <Text
          style={[
            typography.body2,
            {
              color: uiState === 'done' ? colors.primary.main : colors.text.secondary,
              textAlign: 'center',
              marginTop: spacing.md,
            },
          ]}
        >
          {t(notice[0], notice[1])}
        </Text>
      ) : null}
      {error ? (
        <Text
          accessibilityRole="alert"
          style={[
            typography.body2,
            { color: colors.error.main, textAlign: 'center', marginTop: spacing.md },
          ]}
        >
          {error}
        </Text>
      ) : null}

      <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
        {asking ? (
          <>
            <Button
              mode="contained"
              onPress={onYes}
              loading={busy}
              disabled={busy || uiState === 'checking'}
              testID="order-ready-reminder-yes"
            >
              {t('orders.readyReminder.yes', 'Yes, it’s ready')}
            </Button>
            <Button
              mode="outlined"
              onPress={onNotYet}
              disabled={busy}
              testID="order-ready-reminder-not-yet"
            >
              {t('orders.readyReminder.notYet', 'Not yet')}
            </Button>
          </>
        ) : (
          <Button mode="contained" onPress={onNotYet} testID="order-ready-reminder-close">
            {t('common.close', 'Close')}
          </Button>
        )}
        <Button
          mode="text"
          onPress={onViewOrder}
          disabled={busy}
          testID="order-ready-reminder-view"
        >
          {t('orders.readyReminder.viewOrder', 'View order')}
        </Button>
      </View>
      {uiState === 'checking' ? (
        <ActivityIndicator size="small" style={{ marginTop: spacing.sm }} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
