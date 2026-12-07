import { describe, expect, it } from 'vitest';
import {
  canRetryAiGeneration,
  failedAiReelCopy,
  isAiGenerationRetryExhausted,
} from './merchantReelRetry';

describe('canRetryAiGeneration', () => {
  it('allows a failed AI reel under the retry cap', () => {
    expect(
      canRetryAiGeneration({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 1,
      })
    ).toBe(true);
  });

  it('trusts can_retry_generation from the API', () => {
    expect(
      canRetryAiGeneration({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 3,
        can_retry_generation: true,
      })
    ).toBe(true);
    expect(
      canRetryAiGeneration({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 0,
        can_retry_generation: false,
      })
    ).toBe(false);
  });

  it('hides retry after three attempts or when rejected', () => {
    expect(
      canRetryAiGeneration({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 3,
      })
    ).toBe(false);
    expect(
      canRetryAiGeneration({
        processing_status: 'failed',
        generation_source: 'ai',
        moderation_status: 'rejected',
      })
    ).toBe(false);
  });
});

describe('failedAiReelCopy', () => {
  it('uses the generic message and an exhausted message', () => {
    expect(
      failedAiReelCopy({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 1,
      }).key
    ).toBe('business.reels.mine.generateFailed');
    expect(
      failedAiReelCopy({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 3,
      }).key
    ).toBe('business.reels.mine.retriesExhausted');
  });

  it('uses photo copy for content rejected by the provider', () => {
    expect(
      failedAiReelCopy({
        processing_status: 'failed',
        generation_source: 'ai',
        processing_error_category: 'content_rejected',
      }).key
    ).toBe('business.reels.mine.generateFailedPhoto');
  });

  it('marks exhausted when retries are used up', () => {
    expect(
      isAiGenerationRetryExhausted({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 3,
      })
    ).toBe(true);
  });
});
