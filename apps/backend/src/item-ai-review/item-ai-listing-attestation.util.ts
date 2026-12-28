import { createHash, timingSafeEqual } from 'crypto';
import type { ImageItemSuggestionConfidence } from '../ai/ai.service';
import type {
  AiImageAction,
  AiReviewDecision,
  AiReviewIssue,
} from './item-ai-review.types';

/** Attestations remain valid for 24 hours from the unified AI pass. */
export const ATTESTATION_TTL_MS = 24 * 60 * 60 * 1000;

export interface PhotoLineageInput {
  id: string;
  original_s3_key?: string | null;
  s3_key?: string | null;
  content_hash?: string | null;
}

export interface AttestationVettedSnapshot {
  title?: string | null;
  description?: string | null;
  categoryName?: string | null;
  subCategoryName?: string | null;
  brandName?: string | null;
  isUsed?: boolean | null;
  dimensions?: string | null;
  photoLineage: string[];
}

export interface AttestationSuggestions {
  proposedTitle: string | null;
  proposedDescription: string | null;
  imageActions: AiImageAction[];
}

export interface SuggestionDecisionEntry {
  status: 'applied' | 'dismissed';
  value?: string | null;
  decidedAt: string;
}

export type SuggestionDecisionsMap = Record<string, SuggestionDecisionEntry>;

export interface ListingAttestationRow {
  id: string;
  item_id: string;
  business_id: string;
  fingerprint: string;
  verdict: AiReviewDecision;
  reason: string | null;
  alignment_score: number | null;
  rubric: Record<string, unknown> | null;
  issues: AiReviewIssue[];
  suggestions: AttestationSuggestions;
  suggestion_decisions: SuggestionDecisionsMap;
  confidence: Partial<ImageItemSuggestionConfidence>;
  vetted_snapshot: AttestationVettedSnapshot;
  prompt_version: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Decision 2: trim, collapse internal whitespace, and ignore case so
 * trailing spaces or capitalisation tweaks still count as untouched.
 */
export function normalizeAttestationText(
  value: string | null | undefined
): string {
  if (!value) return '';
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Decision 6: fingerprint each photo by image id plus its original lineage
 * (original_s3_key -> s3_key -> content_hash), NOT the live cleaned s3_key
 * or active_version. Accepting, reverting, reapplying, or reusing a cleaned
 * photo on the same item_images row preserves the exact same lineage key,
 * while adding, removing, or replacing a photo changes it.
 */
export function photoLineageKey(img: PhotoLineageInput): string {
  const lineage =
    img.original_s3_key?.trim() ||
    img.s3_key?.trim() ||
    img.content_hash?.trim() ||
    '';
  return `${img.id}:${lineage}`;
}

export function buildSortedPhotoLineage(
  images: PhotoLineageInput[]
): string[] {
  return images.map(photoLineageKey).sort();
}

export function computeListingAttestationFingerprint(
  snapshot: AttestationVettedSnapshot
): string {
  const canonical = [
    normalizeAttestationText(snapshot.title),
    normalizeAttestationText(snapshot.description),
    normalizeAttestationText(snapshot.categoryName),
    normalizeAttestationText(snapshot.subCategoryName),
    normalizeAttestationText(snapshot.brandName),
    snapshot.isUsed === true ? 'true' : 'false',
    normalizeAttestationText(snapshot.dimensions),
    [...(snapshot.photoLineage ?? [])].sort().join(','),
  ].join('|');

  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function fingerprintsMatch(
  expectedHex: string,
  actualHex: string
): boolean {
  if (!expectedHex || !actualHex || expectedHex.length !== actualHex.length) {
    return false;
  }
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(actualHex, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function hasHighKeyFieldConfidence(
  confidence?: Partial<ImageItemSuggestionConfidence> | null
): boolean {
  if (!confidence) return false;
  return (
    confidence.name === 'high' &&
    confidence.description === 'high' &&
    confidence.categoryName === 'high'
  );
}

/**
 * Fast-path eligibility:
 * - reject -> never eligible
 * - replace_required imageAction -> never eligible (blocking photo issue)
 * - rubric.appropriate === false -> never eligible (policy/safety concern)
 * - approve -> eligible
 * - propose -> eligible even with unresolved non-blocking suggestions (title,
 *   description, or optional photo cleanup); unresolved suggestions are
 *   persisted on the approved review so the merchant can accept or reject them.
 */
export function isAttestationVerdictEligibleForFastPath(
  verdict: AiReviewDecision,
  suggestions: AttestationSuggestions | null | undefined,
  _decisions?: SuggestionDecisionsMap | null | undefined,
  rubric?: Record<string, unknown> | null | undefined
): { eligible: boolean; reason?: string } {
  if (verdict === 'reject') {
    return { eligible: false, reason: 'verdict_reject' };
  }
  if (rubric?.appropriate === false) {
    return { eligible: false, reason: 'inappropriate' };
  }
  const actions = suggestions?.imageActions ?? [];
  if (actions.some((a) => a.action === 'replace_required')) {
    return { eligible: false, reason: 'image_replace_required' };
  }
  return { eligible: true };
}

function isDecided(
  decisions: SuggestionDecisionsMap | null | undefined,
  key: string
): boolean {
  const entry = decisions?.[key];
  return !!entry && (entry.status === 'applied' || entry.status === 'dismissed');
}

/**
 * Returns only the non-blocking suggestions from an attestation that were not
 * already applied or dismissed on the draft.
 */
export function extractUnresolvedNonBlockingSuggestions(
  suggestions: AttestationSuggestions | null | undefined,
  decisions: SuggestionDecisionsMap | null | undefined
): {
  proposedTitle: string | null;
  proposedDescription: string | null;
  imageActions: AiImageAction[];
  hasPending: boolean;
} {
  const proposedTitle =
    suggestions?.proposedTitle && !isDecided(decisions, 'title')
      ? suggestions.proposedTitle
      : null;
  const proposedDescription =
    suggestions?.proposedDescription && !isDecided(decisions, 'description')
      ? suggestions.proposedDescription
      : null;
  const imageActions = (suggestions?.imageActions ?? []).filter(
    (act) =>
      act.action === 'cleanup' && !isDecided(decisions, `image:${act.imageId}`)
  );
  const hasPending =
    !!proposedTitle || !!proposedDescription || imageActions.length > 0;
  return { proposedTitle, proposedDescription, imageActions, hasPending };
}
