import type { AdminItemAiReviewRow } from '../types/adminItems';

export type ItemAiReviewImage = {
  id?: string;
  image_url: string;
  display_url?: string | null;
  display_order?: number;
};

export type EffectiveItemAiReviewStatus =
  | 'approved'
  | 'rejected'
  | 'proposal'
  | 'failed'
  | 'requeued'
  | string;

export function isAdminOverridden(
  review: Pick<AdminItemAiReviewRow, 'admin_override_action'>
): boolean {
  const action = review.admin_override_action;
  return !!action && action !== 'none';
}

/** Admin override wins over the original AI status (kept for audit). */
export function effectiveItemAiReviewStatus(
  review: Pick<AdminItemAiReviewRow, 'status' | 'admin_override_action'>
): EffectiveItemAiReviewStatus {
  switch (review.admin_override_action) {
    case 'force_approve':
      return 'approved';
    case 'force_reject':
      return 'rejected';
    case 'force_requeue':
      return 'requeued';
    default:
      return review.status;
  }
}

export function itemAiReviewImageUrl(
  image: ItemAiReviewImage | undefined | null
): string | null {
  if (!image) return null;
  return image.display_url?.trim() || image.image_url?.trim() || null;
}
