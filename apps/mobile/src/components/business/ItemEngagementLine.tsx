import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { StarRatingDisplay } from '../rating/StarRatingDisplay';

export interface ItemEngagementLineProps {
  likesCount?: number | null;
  avgRating?: number | null;
  ratingCount?: number | null;
  style?: object;
  testID?: string;
}

/**
 * Business view of how shoppers react to one item: heart + like count, and the
 * star rating with its review count when the item has ratings. Renders nothing
 * when the API did not send likes (older backend).
 */
export function ItemEngagementLine({
  likesCount,
  avgRating,
  ratingCount,
  style,
  testID,
}: ItemEngagementLineProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (likesCount == null) return null;
  const likes = Math.max(0, Number(likesCount) || 0);
  const rated = typeof avgRating === 'number' && avgRating > 0 && (ratingCount ?? 0) > 0;
  const likesLabel = t('business.itemEngagement.likes', {
    count: likes,
    defaultValue: likes === 1 ? '{{count}} like' : '{{count}} likes',
  });
  return (
    <View style={[styles.row, style]} testID={testID}>
      <View style={styles.likes} accessibilityLabel={likesLabel}>
        <MaterialCommunityIcons
          name={likes > 0 ? 'heart' : 'heart-outline'}
          size={14}
          color={likes > 0 ? colors.error.main : colors.text.secondary}
        />
        <Text variant="bodySmall" style={{ color: colors.text.secondary, fontWeight: '600' }}>
          {likesLabel}
        </Text>
      </View>
      {rated ? (
        <StarRatingDisplay average={avgRating as number} count={ratingCount} size={13} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, rowGap: 2 },
  likes: { flexDirection: 'row', alignItems: 'center', gap: 3 },
});
