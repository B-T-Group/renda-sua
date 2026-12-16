import {
  MAX_AI_GENERATION_RETRIES,
  type ClientReelFailureCategory,
} from '../reel-ai-generate/reel-ai-failure-category.util';
import type { ReelRow } from './reels.service';

/** Merchant API view: never includes raw provider error text. */
export function toMerchantReelView(row: ReelRow): ReelRow {
  const retryCount = row.generation_retry_count ?? 0;
  const failed = row.processing_status === 'failed';
  const category = failed
    ? (row.processing_error_category as ClientReelFailureCategory | null) ||
      'other'
    : null;
  return {
    ...row,
    processing_error: null,
    processing_error_category: category,
    generation_retry_count: retryCount,
    can_retry_generation:
      failed &&
      row.generation_source === 'ai' &&
      retryCount < MAX_AI_GENERATION_RETRIES,
  };
}

export function toMerchantReelViews(rows: ReelRow[]): ReelRow[] {
  return rows.map(toMerchantReelView);
}
