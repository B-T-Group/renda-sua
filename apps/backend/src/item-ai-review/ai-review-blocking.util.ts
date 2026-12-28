import {
  hasActionableImageAction,
  hasPriceConcern,
} from './strip-identical-copy-suggestions';

export interface BlockingCheckResultLike {
  decision: 'approve' | 'propose' | 'reject';
  proposedTitle?: string | null;
  proposedDescription?: string | null;
  proposedPrice?: number | null;
  issues?: ReadonlyArray<{ field?: string; code?: string; message?: string }> | null;
  imageActions?: ReadonlyArray<{ imageId?: string; action: string; note?: string }> | null;
  rubric?: Record<string, unknown> | null;
}

export interface BlockingCheckContext {
  /** Deterministic image-quality prefilter says photos are not approval-ready. */
  imageQualityBlocksApproval: boolean;
}

/**
 * Returns true when an AI review contains a blocking issue that must hold
 * approval (reject decision, policy/appropriateness failure, photo replacement
 * required, or deterministic image-quality prefilter failure).
 *
 * Purely optional suggestions (improved title, description, price hint, or
 * model-recommended photo cleanup when deterministic image checks pass) are
 * non-blocking so the listing can be approved immediately while preserving the
 * suggestions for the merchant to accept or reject.
 */
export function hasBlockingAiReviewIssues(
  result: BlockingCheckResultLike,
  ctx: BlockingCheckContext
): boolean {
  if (result.decision === 'reject') return true;
  if (ctx.imageQualityBlocksApproval) return true;
  if (result.rubric?.appropriate === false) return true;
  if ((result.imageActions ?? []).some((a) => a.action === 'replace_required')) {
    return true;
  }
  return false;
}

/**
 * True when the review carries at least one actionable suggestion the seller
 * can accept or reject (title, description, price review, or image action).
 */
export function hasActionableAiSuggestions(
  result: BlockingCheckResultLike
): boolean {
  return (
    !!result.proposedTitle?.trim() ||
    !!result.proposedDescription?.trim() ||
    hasActionableImageAction(result.imageActions) ||
    hasPriceConcern(result)
  );
}
