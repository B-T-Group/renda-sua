export const MAX_AI_GENERATION_RETRIES = 3;

export type MerchantReelRetryFields = {
  processing_status?: string | null;
  generation_source?: string | null;
  generation_retry_count?: number | null;
  can_retry_generation?: boolean | null;
  moderation_status?: string | null;
  processing_error_category?: string | null;
  source_s3_key?: string | null;
};

export function canRetryAiGeneration(reel: MerchantReelRetryFields): boolean {
  if (reel.processing_status !== 'failed') return false;
  if (reel.generation_source !== 'ai') return false;
  if (reel.moderation_status === 'rejected') return false;
  if (reel.can_retry_generation === true) return true;
  if (reel.can_retry_generation === false) return false;
  return (reel.generation_retry_count ?? 0) < MAX_AI_GENERATION_RETRIES;
}

export function canRetryMediaProcessing(
  reel: MerchantReelRetryFields
): boolean {
  if (reel.processing_status !== 'failed') return false;
  return !!reel.source_s3_key;
}

export function canRetryMerchantReel(reel: MerchantReelRetryFields): boolean {
  return canRetryAiGeneration(reel) || canRetryMediaProcessing(reel);
}

export function isAiGenerationRetryExhausted(
  reel: MerchantReelRetryFields
): boolean {
  if (reel.processing_status !== 'failed') return false;
  if (reel.generation_source !== 'ai') return false;
  if (reel.moderation_status === 'rejected') return false;
  if (canRetryAiGeneration(reel)) return false;
  if (reel.can_retry_generation === false) return true;
  return (reel.generation_retry_count ?? 0) >= MAX_AI_GENERATION_RETRIES;
}

export function failedAiReelCopy(reel: MerchantReelRetryFields): {
  key: string;
  fallback: string;
} {
  if (isAiGenerationRetryExhausted(reel)) {
    return {
      key: 'business.dashboard.reelsMine.retriesExhausted',
      fallback:
        'We couldn’t create this reel, and it can’t be retried again. You can create a new one.',
    };
  }
  if (reel.processing_error_category === 'content_rejected') {
    return {
      key: 'business.dashboard.reelsMine.generateFailedPhoto',
      fallback:
        'We couldn’t create this reel from this photo. Try a different product photo.',
    };
  }
  return {
    key: 'business.dashboard.reelsMine.generateFailed',
    fallback: 'We couldn’t create this reel. Please try again.',
  };
}
