import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';

export interface OrderLocationHeaderProps {
  name: string;
  city: string;
  count: number;
}

/** Section header that groups an agent's orders under one business location. */
export function OrderLocationHeader({ name, city, count }: OrderLocationHeaderProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const title = name || t('agent.orders.unknownLocation', 'Unknown location');

  return (
    <View style={[styles.row, { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm }]}>
      <MaterialCommunityIcons name="storefront-outline" size={20} color={colors.primary.main} />
      <View style={styles.text}>
        <Text variant="titleSmall" numberOfLines={1} style={[styles.title, { color: colors.text.primary }]}>
          {title}
        </Text>
        {city ? (
          <Text variant="bodySmall" numberOfLines={1} style={{ color: colors.text.secondary }}>
            {city}
          </Text>
        ) : null}
      </View>
      <View style={[styles.badge, { backgroundColor: colors.primaryTint, borderRadius: borderRadius.full }]}>
        <Text
          variant="labelSmall"
          accessibilityLabel={t('agent.orders.locationOrderCount', '{{count}} orders', { count })}
          style={{ color: colors.primary.main, fontWeight: '700' }}
        >
          {count}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { flex: 1 },
  title: { fontWeight: '700' },
  badge: { paddingHorizontal: 10, paddingVertical: 2 },
});
