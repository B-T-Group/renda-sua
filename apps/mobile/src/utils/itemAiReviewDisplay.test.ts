import { describe, expect, it } from 'vitest';
import {
  effectiveItemAiReviewStatus,
  isAdminOverridden,
  itemAiReviewImageUrl,
} from './itemAiReviewDisplay';

describe('itemAiReviewDisplay', () => {
  it('uses the admin override as the effective status', () => {
    expect(
      effectiveItemAiReviewStatus({ status: 'proposal', admin_override_action: 'force_approve' })
    ).toBe('approved');
    expect(
      effectiveItemAiReviewStatus({ status: 'proposal', admin_override_action: 'force_reject' })
    ).toBe('rejected');
    expect(
      effectiveItemAiReviewStatus({ status: 'proposal', admin_override_action: 'force_requeue' })
    ).toBe('requeued');
  });

  it('falls back to the AI status when not overridden', () => {
    expect(
      effectiveItemAiReviewStatus({ status: 'proposal', admin_override_action: null })
    ).toBe('proposal');
    expect(
      effectiveItemAiReviewStatus({ status: 'rejected', admin_override_action: 'none' })
    ).toBe('rejected');
    expect(isAdminOverridden({ admin_override_action: 'none' })).toBe(false);
    expect(isAdminOverridden({ admin_override_action: 'force_approve' })).toBe(true);
  });

  it('prefers the generated thumbnail and handles missing images', () => {
    expect(itemAiReviewImageUrl({ image_url: 'a.jpg', display_url: 'a.webp' })).toBe('a.webp');
    expect(itemAiReviewImageUrl({ image_url: 'a.jpg', display_url: null })).toBe('a.jpg');
    expect(itemAiReviewImageUrl(undefined)).toBeNull();
  });
});
