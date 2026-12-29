import { useCallback, useState } from 'react';
import type { RejectionCategory } from '../types/itemRejectionRecovery';
import { extractRecoveryErrorCode } from '../utils/itemRejectionRecovery';
import { useApiClient } from './useApiClient';

export type ItemAiReviewAuditStatus =
  | 'all'
  | 'approved'
  | 'rejected'
  | 'proposal'
  | 'failed';

export interface AdminItemAiReviewRow {
  id: string;
  item_id: string;
  status: string;
  decision_reason: string | null;
  alignment_score: number | null;
  prompt_version: string;
  admin_feedback: string | null;
  admin_override_action: string | null;
  model_meta: Record<string, unknown> | null;
  created_at: string;
  completed_at: string | null;
  item?: {
    id: string;
    name: string;
    description: string | null;
    moderation_status: string;
    business: { name: string; user_id: string };
    item_images?: AdminItemAiReviewImage[];
  };
}

export interface AdminItemAiReviewImage {
  id?: string;
  image_url: string;
  display_url?: string | null;
  display_order?: number;
}

export function isItemAiReviewOverridden(
  review: Pick<AdminItemAiReviewRow, 'admin_override_action'>
): boolean {
  const action = review.admin_override_action;
  return !!action && action !== 'none';
}

/** Admin override wins over the original AI status (kept for audit). */
export function effectiveItemAiReviewStatus(
  review: Pick<AdminItemAiReviewRow, 'status' | 'admin_override_action'>
): string {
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
  image: AdminItemAiReviewImage | undefined | null
): string | null {
  if (!image) return null;
  return image.display_url?.trim() || image.image_url?.trim() || null;
}

export interface AdminItemAiReviewDetail extends AdminItemAiReviewRow {
  rubric?: Record<string, unknown> | null;
  input_snapshot?: Record<string, unknown> | null;
  raw_model_response?: Record<string, unknown> | null;
  proposed_title?: string | null;
  proposed_description?: string | null;
  rejection_fields?: string[];
  admin_feedback_notes?: string | null;
}

export interface AdminItemAiReviewsPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export function useItemAiReviews() {
  const apiClient = useApiClient();
  const [reviews, setReviews] = useState<AdminItemAiReviewRow[]>([]);
  const [pagination, setPagination] =
    useState<AdminItemAiReviewsPagination | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchReviews = useCallback(
    async (status: ItemAiReviewAuditStatus, page: number, limit: number) => {
      if (!apiClient) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          status,
          page: String(page),
          limit: String(limit),
        });
        const { data } = await apiClient.get<{
          success: boolean;
          reviews: AdminItemAiReviewRow[];
          pagination: AdminItemAiReviewsPagination;
          error?: string;
        }>(`/admin/items/ai-reviews?${params.toString()}`);
        if (!data.success) {
          throw new Error(data.error || 'Request failed');
        }
        setReviews(data.reviews ?? []);
        setPagination(data.pagination ?? null);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load');
        setReviews([]);
        setPagination(null);
      } finally {
        setLoading(false);
      }
    },
    [apiClient]
  );

  const fetchReviewDetail = useCallback(
    async (reviewId: string): Promise<AdminItemAiReviewDetail | null> => {
      if (!apiClient) return null;
      const { data } = await apiClient.get<{
        success: boolean;
        review: AdminItemAiReviewDetail;
      }>(`/admin/items/ai-reviews/${reviewId}`);
      return data.review ?? null;
    },
    [apiClient]
  );

  const submitFeedback = useCallback(
    async (
      reviewId: string,
      feedback: 'agree' | 'disagree',
      notes?: string
    ) => {
      if (!apiClient) return false;
      const { data } = await apiClient.post<{ success: boolean }>(
        `/admin/items/ai-reviews/${reviewId}/feedback`,
        { feedback, notes }
      );
      return !!data.success;
    },
    [apiClient]
  );

  const overrideReview = useCallback(
    async (
      reviewId: string,
      action: 'force_approve' | 'force_reject' | 'force_requeue',
      reason?: string,
      rejectionCategory?: RejectionCategory
    ) => {
      if (!apiClient) return { success: false as const, code: null };
      try {
        const { data } = await apiClient.post<{
          success: boolean;
          code?: string;
        }>(`/admin/items/ai-reviews/${reviewId}/override`, {
          action,
          reason,
          ...(action === 'force_reject' ? { rejectionCategory } : {}),
        });
        return {
          success: !!data.success,
          code: extractRecoveryErrorCode({ code: data.code }),
        };
      } catch (error: any) {
        return { success: false as const, code: extractRecoveryErrorCode(error) };
      }
    },
    [apiClient]
  );

  return {
    reviews,
    pagination,
    loading,
    error,
    fetchReviews,
    fetchReviewDetail,
    submitFeedback,
    overrideReview,
  };
}
