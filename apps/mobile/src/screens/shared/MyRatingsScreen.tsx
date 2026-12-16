import { useCallback } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { useMyReceivedRatings } from '../../hooks/useMyReceivedRatings';
import { StarRatingDisplay } from '../../components/rating/StarRatingDisplay';
import { navigateToOrderFromPush } from '../../navigation/rootNavigationRef';
import type { ReceivedRatingApi } from '../../types/ratingsApi';
import type { PersonaSlug } from '../../types/persona';

function RatingRow({
  item,
  persona,
  locale,
}: {
  item: ReceivedRatingApi;
  persona: PersonaSlug;
  locale: string;
}) {
  const { t } = useTranslation();
  const { colors, typography, spacing, borderRadius } = useTheme();
  const orderLabel = item.order_number
    ? t('rating.orderRef', 'Order #{{orderNumber}}', {
        orderNumber: item.order_number,
      })
    : item.order_id
      ? t('rating.viewOrder', 'View order')
      : null;
  const canOpen = Boolean(item.order_id);

  return (
    <Pressable
      disabled={!canOpen}
      onPress={() => {
        if (item.order_id) navigateToOrderFromPush(item.order_id, persona);
      }}
      style={[
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderRadius: borderRadius.md,
          padding: spacing.md,
          marginBottom: spacing.sm,
        },
      ]}
    >
      <View style={styles.rowHeader}>
        <StarRatingDisplay average={item.rating} size={14} />
        <Text style={[typography.caption, { color: colors.text.secondary }]}>
          {new Date(item.created_at).toLocaleDateString(locale)}
        </Text>
      </View>
      {item.comment?.trim() ? (
        <Text
          style={[
            typography.body2,
            { color: colors.text.primary, marginTop: spacing.xs },
          ]}
        >
          {item.comment.trim()}
        </Text>
      ) : (
        <Text
          style={[
            typography.caption,
            { color: colors.text.secondary, marginTop: spacing.xs },
          ]}
        >
          {t('rating.noComment', 'No written note')}
        </Text>
      )}
      {orderLabel ? (
        <Text
          style={[
            typography.caption,
            {
              color: canOpen ? colors.primary.main : colors.text.secondary,
              marginTop: spacing.sm,
              fontWeight: '600',
            },
          ]}
        >
          {orderLabel}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function MyRatingsScreen() {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing } = useTheme();
  const { persona } = useStore();
  const active = persona.activePersona as PersonaSlug;
  const ratingsPersona =
    active === 'agent' || active === 'client' || active === 'business'
      ? active
      : null;
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const {
    ratings,
    loading,
    loadingMore,
    hasMore,
    error,
    refresh,
    loadMore,
  } = useMyReceivedRatings(ratingsPersona);

  const renderItem = useCallback(
    ({ item }: { item: ReceivedRatingApi }) => (
      <RatingRow item={item} persona={active} locale={locale} />
    ),
    [active, locale]
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.pageBackground }]}>
      <FlatList
        data={ratings}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.xl,
          flexGrow: 1,
        }}
        refreshControl={
          <RefreshControl
            refreshing={loading && ratings.length > 0}
            onRefresh={() => void refresh()}
            tintColor={colors.primary.main}
          />
        }
        ListHeaderComponent={
          <Text
            style={[
              typography.body2,
              { color: colors.text.secondary, marginBottom: spacing.md },
            ]}
          >
            {t(
              'rating.myRatingsSubtitle',
              'Ratings and notes you received, with the linked order.'
            )}
          </Text>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: spacing.xl }} />
          ) : (
            <Text
              style={[
                typography.body2,
                { color: colors.text.secondary, marginTop: spacing.lg },
              ]}
            >
              {error ?? t('rating.noRatingsYet', 'No ratings yet.')}
            </Text>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator style={{ marginVertical: spacing.md }} />
          ) : hasMore ? (
            <Pressable onPress={() => void loadMore()} style={{ padding: spacing.md }}>
              <Text style={{ color: colors.primary.main, textAlign: 'center' }}>
                {t('rating.loadMoreReviews', 'Load more reviews')}
              </Text>
            </Pressable>
          ) : null
        }
        renderItem={renderItem}
        onEndReached={() => {
          if (hasMore) void loadMore();
        }}
        onEndReachedThreshold={0.4}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  row: { borderWidth: 1 },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
