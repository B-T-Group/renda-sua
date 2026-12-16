/** Longest Home waits for its secondary inputs before showing what it has. */
export const HOME_REVEAL_GRACE_MS = 4000;

/**
 * Whether Business Home still shows its loading skeleton.
 *
 * - `blocking`: the core data (aggregates) has never loaded. Always a skeleton.
 * - `pending`: secondary inputs (verification, to-do actions, AI-ready cards,
 *   the local draft, rental requests) are still unknown. Their banners would
 *   pop in after the content, so hold the skeleton until they are known, but
 *   never longer than the grace period, so one slow request cannot hide Home.
 * - `revealed`: Home has already been shown once. Later refreshes keep the
 *   content on screen; the skeleton is for the first load only.
 */
export function homeSkeletonVisible(input: {
  revealed: boolean;
  blocking: boolean;
  pending: boolean;
  expired: boolean;
}): boolean {
  if (input.revealed) return false;
  return input.blocking || (input.pending && !input.expired);
}
