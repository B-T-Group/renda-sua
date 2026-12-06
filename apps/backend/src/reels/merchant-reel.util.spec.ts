import { toMerchantReelView } from './merchant-reel.util';
import type { ReelRow } from './reels.service';

function reel(overrides: Partial<ReelRow> = {}): ReelRow {
  return {
    id: 'reel-1',
    business_id: 'biz-1',
    moderation_status: 'draft',
    processing_status: 'failed',
    processing_error: 'Your prepayment credits are depleted.',
    processing_error_category: 'provider_quota',
    generation_source: 'ai',
    generation_retry_count: 1,
    ...overrides,
  };
}

describe('toMerchantReelView', () => {
  it('strips raw provider errors and exposes a client category', () => {
    const view = toMerchantReelView(reel());
    expect(view.processing_error).toBeNull();
    expect(view.processing_error_category).toBe('provider_quota');
    expect(view.can_retry_generation).toBe(true);
    expect(view.generation_retry_count).toBe(1);
  });

  it('hides retry after the cap is reached', () => {
    const view = toMerchantReelView(reel({ generation_retry_count: 3 }));
    expect(view.can_retry_generation).toBe(false);
  });

  it('does not offer generation retry for uploaded reels', () => {
    const view = toMerchantReelView(
      reel({ generation_source: 'merchant', source_s3_key: 'source/a.mp4' })
    );
    expect(view.can_retry_generation).toBe(false);
  });
});
