/**
 * Photo quality in the Recommended score. Mirrors catalog_photo_signal and k_score_legacy in SQL.
 * Only Recommended uses these weights; carousels keep CATALOG_RANKING_WEIGHTS.
 */
import { CATALOG_RANKING_WEIGHTS, scoreCatalogCandidate, type CatalogRankSignals } from './catalog-ranking.weights';

/** item_id -> 0..100 score of the item's primary photo. Absent means unscored or clean. */
export type PhotoQualityMap = Map<string, number>;

/**
 * 0..1. Full at 90 and above, a quarter at 70, nothing at 50 and below.
 * An unscored photo counts as clean, so only a measured defect costs points.
 */
export function photoQualitySignal(q: number | null | undefined): number {
  if (q == null || !Number.isFinite(q) || q >= 90) return 1;
  if (q <= 50) return 0;
  if (q <= 70) return (0.25 * (q - 50)) / 20;
  return 0.25 + (0.75 * (q - 70)) / 20;
}

/**
 * The in-memory formula has its own scale. Views and freshness shrink by the same ratios as in
 * catalog_rank_score (28 -> 24, 12 -> 8). The 8 photo points are converted with the ratio of the
 * capped terms both formulas share: (5 + 1 + 2) / (15 + 10 + 15) = 0.2.
 */
export const RECOMMENDED_WEIGHTS = {
  ...CATALOG_RANKING_WEIGHTS,
  popularity: 24 / 28,
  freshness: 8 / 12,
  photo: 1.6,
};

export function scoreRecommended(signals: CatalogRankSignals, photoQuality?: number | null): number {
  return scoreCatalogCandidate(signals, RECOMMENDED_WEIGHTS) + RECOMMENDED_WEIGHTS.photo * photoQualitySignal(photoQuality);
}
