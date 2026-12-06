import {
  canRetryAiGeneration,
  canRetryMerchantReel,
  failedAiReelCopy,
  isAiGenerationRetryExhausted,
} from './merchantReelRetry';

describe('merchantReelRetry', () => {
  it('allows a failed AI reel under the retry cap', () => {
    expect(
      canRetryAiGeneration({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 1,
      })
    ).toBe(true);
    expect(
      isAiGenerationRetryExhausted({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 3,
      })
    ).toBe(true);
  });

  it('still retries uploaded reels that have source media', () => {
    expect(
      canRetryMerchantReel({
        processing_status: 'failed',
        generation_source: 'merchant',
        source_s3_key: 'source/a.mp4',
      })
    ).toBe(true);
  });

  it('uses generic and exhausted copy keys', () => {
    expect(
      failedAiReelCopy({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 0,
      }).key
    ).toContain('generateFailed');
    expect(
      failedAiReelCopy({
        processing_status: 'failed',
        generation_source: 'ai',
        generation_retry_count: 3,
      }).key
    ).toContain('retriesExhausted');
  });
});
