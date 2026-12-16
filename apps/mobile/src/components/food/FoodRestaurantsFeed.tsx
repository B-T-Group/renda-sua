import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import type { RestaurantDish, RestaurantRow } from '../../types/restaurants';
import { RestaurantCard } from './RestaurantCard';

export interface FoodRestaurantsFeedProps {
  restaurants: RestaurantRow[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  /** The text the shopper searched for (a dish or a restaurant). */
  search: string;
  onOpen: (restaurant: RestaurantRow) => void;
  onOpenDish: (restaurant: RestaurantRow, dish: RestaurantDish) => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

/** Food tab body: restaurants only (no dish grid). */
export function FoodRestaurantsFeed({
  restaurants,
  total,
  loading,
  loadingMore,
  error,
  hasMore,
  search,
  onOpen,
  onOpenDish,
  onLoadMore,
  onRetry,
}: FoodRestaurantsFeedProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const searching = search.trim().length >= 2;

  const title = searching
    ? t('restaurants.servingTitle', 'Restaurants for “{{q}}”', { q: search.trim() })
    : t('restaurants.nearYouTitle', 'Restaurants near you');

  if (loading && restaurants.length === 0) {
    return (
      <View style={styles.state} testID="food-restaurants-loading">
        <ActivityIndicator color={colors.primary.main} />
        <Text style={[styles.stateText, { color: colors.text.secondary }]}>
          {t('foods.restaurants.loading', 'Loading restaurants…')}
        </Text>
      </View>
    );
  }

  if (error && restaurants.length === 0) {
    return (
      <View style={styles.state}>
        <Text style={[styles.stateTitle, { color: colors.text.primary }]}>
          {t('restaurants.loadError', 'We couldn’t load restaurants.')}
        </Text>
        <Button mode="outlined" onPress={onRetry} style={{ marginTop: spacing.sm }}>
          {t('common.retry', 'Retry')}
        </Button>
      </View>
    );
  }

  if (restaurants.length === 0) {
    return (
      <View style={styles.state} testID="food-restaurants-empty">
        <Text style={[styles.stateTitle, { color: colors.text.primary }]}>
          {searching
            ? t('restaurants.noMatchTitle', 'No restaurant serves “{{q}}” yet', { q: search.trim() })
            : t('foods.empty.noDishes', 'No restaurants near you yet')}
        </Text>
        <Text style={[styles.stateText, { color: colors.text.secondary }]}>
          {searching
            ? t('restaurants.noMatchHint', 'Try another dish or restaurant name.')
            : t('foods.empty.checkBack', 'Check back soon as restaurants join the platform.')}
        </Text>
      </View>
    );
  }

  return (
    <View testID="food-restaurants-feed">
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.text.primary }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.count, { color: colors.text.secondary }]}>
          {t('foods.restaurants.count', '{{count}} restaurants', { count: total })}
        </Text>
      </View>
      <View style={{ gap: spacing.md }}>
        {restaurants.map((r) => (
          <RestaurantCard
            key={r.business_location_id}
            restaurant={r}
            onOpen={onOpen}
            onOpenDish={onOpenDish}
          />
        ))}
      </View>
      {hasMore ? (
        <Pressable
          onPress={onLoadMore}
          accessibilityRole="button"
          style={styles.more}
          testID="food-restaurants-more"
        >
          {loadingMore ? (
            <ActivityIndicator color={colors.primary.main} />
          ) : (
            <Text style={[styles.moreText, { color: colors.primary.main }]}>
              {t('restaurants.showMore', 'Show more restaurants')}
            </Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
    marginBottom: 10,
  },
  title: { fontFamily: fontFamily.displayBold, fontSize: 18, flexShrink: 1 },
  count: { fontFamily: fontFamily.regular, fontSize: 13 },
  state: { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 16, gap: 6 },
  stateTitle: { fontFamily: fontFamily.semibold, fontSize: 15, textAlign: 'center' },
  stateText: { fontFamily: fontFamily.regular, fontSize: 13, textAlign: 'center' },
  more: { alignItems: 'center', justifyContent: 'center', minHeight: 48, marginTop: 8 },
  moreText: { fontFamily: fontFamily.bold, fontSize: 14 },
});
