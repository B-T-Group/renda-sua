import { useCallback, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { activeCarouselLayout, activeCarouselPageIndex } from '../../../utils/activeCarouselLayout';

export interface ActiveDeliveriesCarouselProps<T extends { id: string }> {
  orders: T[];
  /** Render one active order card at the given page width. */
  renderCard: (order: T, width: number) => ReactNode;
  onSeeAll?: () => void;
}

/**
 * Agent Home: the agent's in-progress deliveries, always first.
 * One order fills the width; several snap page by page with a peek of the next.
 */
export function ActiveDeliveriesCarousel<T extends { id: string }>({
  orders,
  renderCard,
  onSeeAll,
}: ActiveDeliveriesCarouselProps<T>) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const layout = activeCarouselLayout(windowWidth, orders.length, spacing.md);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = activeCarouselPageIndex(e.nativeEvent.contentOffset.x, layout.interval, orders.length);
      setPage((prev) => (prev === next ? prev : next));
    },
    [layout.interval, orders.length]
  );

  if (orders.length === 0) return null;
  const current = Math.min(page, orders.length - 1);

  return (
    <View style={styles.wrap} testID="home-active-carousel">
      <View style={[styles.header, { paddingHorizontal: spacing.md }]}>
        <Text variant="titleMedium" style={[styles.title, { color: colors.text.primary }]}>
          {t('agent.earnHome.home.activeOrders', 'Your active deliveries')}
        </Text>
        <View style={[styles.countBadge, { backgroundColor: colors.primaryTint, borderRadius: borderRadius.full }]}>
          <Text variant="labelSmall" style={{ color: colors.primary.main, fontWeight: '700' }} testID="home-active-count">
            {orders.length}
          </Text>
        </View>
        <View style={styles.spacer} />
        {onSeeAll && orders.length > 1 ? (
          <Pressable onPress={onSeeAll} hitSlop={8} accessibilityRole="link" testID="home-active-see-all">
            <View style={styles.seeAll}>
              <Text variant="labelMedium" style={{ color: colors.primary.main, fontWeight: '700' }}>
                {t('agent.ordersHub.seeAll', 'See all')}
              </Text>
              <MaterialCommunityIcons name="arrow-right" size={16} color={colors.primary.main} />
            </View>
          </Pressable>
        ) : null}
      </View>

      {orders.length === 1 ? (
        <View style={{ paddingHorizontal: spacing.md }}>{renderCard(orders[0], layout.cardWidth)}</View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={layout.interval}
            snapToAlignment="start"
            disableIntervalMomentum
            onScroll={onScroll}
            scrollEventThrottle={32}
            contentContainerStyle={{ paddingHorizontal: spacing.md, gap: layout.gap }}
            accessibilityLabel={t('agent.ordersHub.carouselLabel', 'Active deliveries, swipe to see more')}
          >
            {orders.map((order) => (
              <View key={order.id} style={{ width: layout.cardWidth }}>
                {renderCard(order, layout.cardWidth)}
              </View>
            ))}
          </ScrollView>
          <View style={styles.pager} testID="home-active-pager">
            {orders.map((order, i) => (
              <View
                key={order.id}
                style={[
                  styles.dot,
                  {
                    width: i === current ? 18 : 6,
                    backgroundColor: i === current ? colors.primary.main : colors.divider,
                  },
                ]}
              />
            ))}
            <Text variant="labelSmall" style={[styles.pageText, { color: colors.text.secondary }]}>
              {t('agent.ordersHub.pageOf', '{{current}} of {{total}}', {
                current: current + 1,
                total: orders.length,
              })}
            </Text>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 4, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  title: { fontWeight: '700' },
  countBadge: { paddingHorizontal: 8, paddingVertical: 2, minWidth: 24, alignItems: 'center' },
  spacer: { flex: 1 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 2 },
  dot: { height: 6, borderRadius: 3 },
  pageText: { marginLeft: 6, fontWeight: '600' },
});
