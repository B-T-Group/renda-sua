import FavoriteIcon from '@mui/icons-material/Favorite';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import StarIcon from '@mui/icons-material/Star';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

export interface ItemEngagementLineProps {
  likesCount?: number | null;
  avgRating?: number | null;
  ratingCount?: number | null;
  testId?: string;
  sx?: object;
}

/**
 * Business view of how shoppers react to one item: heart + like count, and the
 * star rating with its review count when the item has ratings. Renders nothing
 * when the API did not send likes (older backend).
 */
export function ItemEngagementLine({ likesCount, avgRating, ratingCount, testId, sx }: ItemEngagementLineProps) {
  const { t, i18n } = useTranslation();
  if (likesCount == null) return null;
  const likes = Math.max(0, Number(likesCount) || 0);
  const rated = typeof avgRating === 'number' && avgRating > 0 && (ratingCount ?? 0) > 0;
  const likesLabel = t('business.itemEngagement.likes', {
    count: likes,
    defaultValue: likes === 1 ? '{{count}} like' : '{{count}} likes',
  });
  const Heart = likes > 0 ? FavoriteIcon : FavoriteBorderIcon;
  return (
    <Box
      data-testid={testId}
      sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1.25, rowGap: 0.25, ...sx }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4 }} aria-label={likesLabel}>
        <Heart sx={{ fontSize: 15, color: likes > 0 ? 'error.main' : 'text.secondary' }} />
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
          {likesLabel}
        </Typography>
      </Box>
      {rated ? (
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 0.4 }}
          aria-label={t('business.itemEngagement.ratingA11y', {
            rating: (avgRating as number).toFixed(1),
            count: ratingCount ?? 0,
            defaultValue: 'Rated {{rating}} out of 5, {{count}} reviews',
          })}
        >
          <StarIcon sx={{ fontSize: 16, color: 'warning.main' }} />
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
            {(avgRating as number).toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            {` (${ratingCount})`}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}

export default ItemEngagementLine;
