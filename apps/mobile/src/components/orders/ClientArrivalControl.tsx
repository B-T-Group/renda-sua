import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { useClientArrival } from '../../hooks/useClientArrival';
import {
  arrivedTimeLabel,
  canSignalArrival,
  hasArrived,
  type OrderArrivedLike,
} from '../../utils/orderArrived';
import { clientTableLabel, tableCore } from '../../utils/orderTable';

type ArrivalOrder = OrderArrivedLike & { id: string; table_label?: string | null };

type Props = {
  order: ArrivalOrder;
  /** `bar`: order details footer, with a one-line hint. `card`: compact, for Home. */
  variant?: 'bar' | 'card';
  /** Outlined button, when another primary action sits right below (e.g. Complete order). */
  secondary?: boolean;
  onPatch?: (patch: { client_arrived_at: string | null }) => void;
  onStale?: () => void;
};

/**
 * Eat-in "I'm here" for the customer: one button, then "You're checked in"
 * with a small Undo. Renders nothing when check-in does not apply.
 */
export function ClientArrivalControl({
  order,
  variant = 'bar',
  secondary = false,
  onPatch,
  onStale,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const { pending, error, arrive, undo } = useClientArrival(order, { onPatch, onStale });
  const arrived = hasArrived(order);
  if (!arrived && !canSignalArrival(order)) return null;

  const errorText = error ? (
    <Text
      testID="arrival-error"
      accessibilityRole="alert"
      variant="bodySmall"
      style={{ color: colors.error.main, marginTop: spacing.xs, textAlign: 'center' }}
    >
      {error}
    </Text>
  ) : null;

  if (!arrived) {
    return (
      <View testID="arrival-control">
        <Button
          testID="arrival-button"
          mode={secondary ? 'outlined' : 'contained'}
          icon="hand-wave-outline"
          loading={pending === 'arrive'}
          disabled={pending !== null}
          onPress={() => void arrive()}
          contentStyle={variant === 'card' ? { height: 40 } : undefined}
        >
          {t('orders.arrived.cta', 'I’m here')}
        </Button>
        {variant === 'bar' ? (
          <Text
            variant="bodySmall"
            style={{ color: colors.text.secondary, marginTop: spacing.xs, textAlign: 'center' }}
          >
            {t('orders.arrived.hint', 'Tap when you arrive. The restaurant gets a notice.')}
          </Text>
        ) : null}
        {errorText}
      </View>
    );
  }

  const locale = i18n.language?.startsWith('fr') ? 'fr-FR' : 'en-US';
  const table = clientTableLabel(order);
  const since = arrivedTimeLabel(order.client_arrived_at, locale);
  const title = table
    ? t('orders.arrived.checkedInTable', 'You’re checked in · Table {{table}}', {
        table: tableCore(table),
      })
    : t('orders.arrived.checkedIn', 'You’re checked in');
  return (
    <View testID="arrival-control">
      <View
        testID="arrival-checked-in"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          padding: spacing.sm,
          borderRadius: borderRadius.md,
          borderWidth: 1,
          borderColor: colors.success.main + '66',
          backgroundColor: colors.successTint,
        }}
      >
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: borderRadius.sm,
            backgroundColor: colors.success.main,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MaterialCommunityIcons name="check" size={22} color={'#ffffff'} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            variant="titleSmall"
            numberOfLines={2}
            style={{ color: colors.success.dark, fontWeight: '700' }}
          >
            {title}
          </Text>
          <Text variant="bodySmall" numberOfLines={2} style={{ color: colors.text.secondary }}>
            {since
              ? t('orders.arrived.since', 'The restaurant knows you’re here. Since {{time}}', {
                  time: since,
                })
              : t('orders.arrived.knows', 'The restaurant knows you’re here')}
          </Text>
        </View>
        <Button
          testID="arrival-undo"
          mode="text"
          compact
          disabled={pending !== null}
          loading={pending === 'undo'}
          onPress={() => void undo()}
          accessibilityLabel={t('orders.arrived.undoA11y', 'Undo: tell the restaurant you are not here yet')}
        >
          {t('orders.arrived.undo', 'Undo')}
        </Button>
      </View>
      {errorText}
    </View>
  );
}
