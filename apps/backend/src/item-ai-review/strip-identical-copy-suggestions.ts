import type { AiReviewModelResult } from './item-ai-review.types';

/**
 * Compare copy the way the attestation fingerprint does: trim, collapse
 * internal whitespace, ignore case. A suggestion that only differs by
 * spacing or capitalisation is not a real change for the seller.
 */
export function normalizeSuggestionText(
  value: string | null | undefined
): string {
  if (!value) return '';
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** True when `proposed` is non-empty and says the same thing as `current`. */
export function isIdenticalSuggestion(
  proposed: string | null | undefined,
  current: string | null | undefined
): boolean {
  const p = normalizeSuggestionText(proposed);
  if (!p) return false;
  return p === normalizeSuggestionText(current);
}

/** Null out a proposed value that matches the current value. */
export function dropIdenticalSuggestion(
  proposed: string | null | undefined,
  current: string | null | undefined
): string | null {
  const trimmed = proposed?.trim();
  if (!trimmed) return null;
  return isIdenticalSuggestion(trimmed, current) ? null : trimmed;
}

export interface IdenticalCopyStripOutcome {
  result: AiReviewModelResult;
  strippedTitle: boolean;
  strippedDescription: boolean;
}

/**
 * The review model sometimes echoes the current title/description back as a
 * "suggestion" (e.g. when it proposes only because it guessed about image
 * resolution). Drop those no-op suggestions so the seller is never asked to
 * apply a title that is identical to the one they already have.
 */
export function stripIdenticalCopySuggestions(
  result: AiReviewModelResult,
  current: {
    title: string | null | undefined;
    description: string | null | undefined;
  }
): IdenticalCopyStripOutcome {
  const proposedTitle = dropIdenticalSuggestion(
    result.proposedTitle,
    current.title
  );
  const proposedDescription = dropIdenticalSuggestion(
    result.proposedDescription,
    current.description
  );
  return {
    result: { ...result, proposedTitle, proposedDescription },
    strippedTitle: !!result.proposedTitle?.trim() && proposedTitle === null,
    strippedDescription:
      !!result.proposedDescription?.trim() && proposedDescription === null,
  };
}

export function hasActionableImageAction(
  actions: ReadonlyArray<{ action: string }> | null | undefined
): boolean {
  return (actions ?? []).some(
    (a) => a.action === 'cleanup' || a.action === 'replace_required'
  );
}

/** Price concerns are actionable even without a suggested value. */
export function hasPriceConcern(result: {
  proposedPrice?: number | null;
  issues?: ReadonlyArray<{ field?: string }> | null;
  rubric?: Record<string, unknown> | null;
}): boolean {
  if (result.proposedPrice != null) return true;
  if ((result.issues ?? []).some((i) => i?.field === 'price')) return true;
  return result.rubric?.priceOk === false;
}

export interface EmptyProposeContext {
  /** Deterministic image-quality prefilter says the photos are not approval-ready. */
  imageQualityBlocksApproval: boolean;
  strippedTitle: boolean;
  strippedDescription: boolean;
}

/**
 * A `propose` verdict with nothing left to change (no different title, no
 * different description, no cleanup / replace action, no price concern) is an
 * empty proposal: the seller would see a review screen with no suggestion.
 * Upgrade it to `approve` when nothing blocks approval. When the deterministic
 * image-quality prefilter blocks approval, or the model flagged the listing as
 * inappropriate, keep `propose` (the seller can still publish as-is or run
 * cleanup) rather than approving past a real quality signal.
 */
export function resolveEmptyPropose(
  result: AiReviewModelResult,
  ctx: EmptyProposeContext
): AiReviewModelResult {
  if (result.decision !== 'propose') return result;
  const empty =
    !result.proposedTitle &&
    !result.proposedDescription &&
    !hasActionableImageAction(result.imageActions) &&
    !hasPriceConcern(result);
  if (!empty) return result;
  if (ctx.imageQualityBlocksApproval) return result;
  if (result.rubric?.appropriate === false) return result;
  return {
    ...result,
    decision: 'approve',
    reason:
      ctx.strippedTitle || ctx.strippedDescription
        ? 'Approved: the AI suggestions matched the current listing, so there was nothing to change.'
        : 'Approved: the AI review found nothing to change.',
  };
}
