import { View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { StatusPill } from '../common/StatusPill';
import { arrivedTimeLabel, hasArrived, type OrderArrivedLike } from '../../utils/orderArrived';
import { clientTableLabel, tableCore } from '../../utils/orderTable';

/** Small green "Arrived · 12:52 PM" pill for order rows, or nothing. */
export function OrderArrivedBadge({ order }: { order: OrderArrivedLike }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  if (!hasArrived(order)) return null;
  const time = arrivedTimeLabel(order.client_arrived_at, i18n.language?.startsWith('fr') ? 'fr-FR' : 'en-US');
  return (
    <View testID="order-arrived-badge" style={{ maxWidth: '100%' }}>
      <StatusPill
        compact
        icon="map-marker-check-outline"
        label={
          time
            ? t('orders.arrived.badgeAt', 'Arrived · {{time}}', { time })
            : t('orders.arrived.badge', 'Arrived')
        }
        backgroundColor={colors.successTint}
        borderColor={colors.success.main + '66'}
        textColor={colors.success.dark}
      />
    </View>
  );
}

type BannerOrder = OrderArrivedLike & {
  table_label?: string | null;
  client?: { user?: { first_name?: string | null } | null } | null;
};

/** Green "Amina is here" banner at the top of the business order details. */
export function OrderArrivedBanner({ order }: { order: BannerOrder }) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  if (!hasArrived(order)) return null;
  const time = arrivedTimeLabel(order.client_arrived_at, i18n.language?.startsWith('fr') ? 'fr-FR' : 'en-US');
  const name = order.client?.user?.first_name?.trim();
  const table = clientTableLabel(order);
  const title = name
    ? t('orders.arrived.bannerName', '{{name}} is here', { name })
    : t('orders.arrived.bannerNoName', 'Your customer is here');
  const arrivedAt = time
    ? t('orders.arrived.bannerAt', 'Arrived {{time}}', { time })
    : t('orders.arrived.badge', 'Arrived');
  const detail = table
    ? t('orders.arrived.bannerAtTable', '{{arrived}} · Table {{table}}', {
        arrived: arrivedAt,
        table: tableCore(table),
      })
    : arrivedAt;
  return (
    <View
      testID="order-arrived-banner"
      accessibilityRole="summary"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        padding: spacing.sm,
        marginBottom: spacing.sm,
        borderRadius: borderRadius.md,
        borderWidth: 1,
        borderColor: colors.success.main + '66',
        backgroundColor: colors.successTint,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: borderRadius.sm,
          backgroundColor: colors.success.main,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialCommunityIcons name="hand-wave-outline" size={24} color="#ffffff" />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="titleSmall" numberOfLines={2} style={{ color: colors.success.dark, fontWeight: '700' }}>
          {title}
        </Text>
        <Text variant="bodySmall" numberOfLines={2} style={{ color: colors.text.secondary }}>
          {detail}
        </Text>
      </View>
    </View>
  );
}
