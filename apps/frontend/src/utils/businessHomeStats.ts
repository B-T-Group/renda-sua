import type { DashboardAggregates } from '../hooks/useDashboardAggregates';

/** Range shown by the business Home stats card. */
export type HomeStatsRange = '7d' | 'today';

/** The card opens on the last 7 days. */
export const DEFAULT_HOME_STATS_RANGE: HomeStatsRange = '7d';

/** Orders screen period that matches a Home stats range. */
export function ordersPeriodForRange(range: HomeStatsRange): '7d' | 'today' {
  return range === 'today' ? 'today' : '7d';
}

type StatsSource = Pick<
  DashboardAggregates,
  | 'salesToday'
  | 'ordersToday'
  | 'salesLast7d'
  | 'ordersLast7d'
  | 'productViewsToday'
  | 'productViews7d'
  | 'productViewsLast7d'
  | 'totalProductViews'
  | 'totalItemLikes'
  | 'itemLikesToday'
  | 'itemLikesLast7d'
> | null | undefined;

export interface HomeStatsValues {
  sales: number;
  orders: number;
  views: number;
  /** Null when the API does not send likes (older backend): the Likes tile is hidden. */
  likes: number | null;
  /** True when likes are all time because the API has no windowed likes. */
  likesAllTime: boolean;
}

const num = (v: number | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Values for the Home stats card in the selected range.
 * Older backends without the range fields fall back to what they do send:
 * 7-day views use the rolling `productViewsLast7d`, and likes use the all-time
 * total (flagged `likesAllTime` so the tile can say so). A missing 7-day sales
 * or orders figure shows 0 rather than today's number under a 7-day label.
 */
export function homeStatsForRange(
  a: StatsSource,
  range: HomeStatsRange
): HomeStatsValues {
  const likesKnown = a?.totalItemLikes != null;
  if (range === 'today') {
    const windowed = a?.itemLikesToday != null;
    return {
      sales: num(a?.salesToday),
      orders: num(a?.ordersToday),
      views: num(a?.productViewsToday ?? 0),
      likes: likesKnown ? num(windowed ? a?.itemLikesToday : a?.totalItemLikes) : null,
      likesAllTime: likesKnown && !windowed,
    };
  }
  const windowedLikes = a?.itemLikesLast7d != null;
  return {
    sales: num(a?.salesLast7d),
    orders: num(a?.ordersLast7d),
    views: num(a?.productViews7d ?? a?.productViewsLast7d ?? a?.totalProductViews),
    likes: likesKnown ? num(windowedLikes ? a?.itemLikesLast7d : a?.totalItemLikes) : null,
    likesAllTime: likesKnown && !windowedLikes,
  };
}
