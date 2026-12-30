import { isDifferentSuggestion } from './aiSuggestionText';
import type { DraftPhotoQuality } from './photoQuality';
export type DraftSuggestionImageActionKind =
  | 'keep'
  | 'cleanup'
  | 'replace_required';

export interface DraftSuggestionImageAction {
  imageId: string;
  action: DraftSuggestionImageActionKind;
  note?: string;
}

export interface DraftSuggestionDecisionEntry {
  status: 'applied' | 'dismissed';
  value?: string | null;
  decidedAt: string;
}

export interface DraftReadyCleanedPhoto {
  jobId: string;
  resultId: string;
  itemImageId: string;
  originalImageUrl: string | null;
  cleanedImageUrl: string | null;
  confidenceTier: string | null;
  status: string;
}

export interface DraftSuggestionsView {
  itemId: string;
  attestationId: string | null;
  verdict: 'approve' | 'propose' | 'reject' | null;
  reason: string | null;
  issues: Array<{
    code?: string;
    field?: string;
    message?: string;
    severity?: string;
  }>;
  suggestions: {
    proposedTitle: string | null;
    proposedDescription: string | null;
    imageActions: DraftSuggestionImageAction[];
  };
  suggestionDecisions: Record<string, DraftSuggestionDecisionEntry>;
  confidence: Record<string, number | undefined> | null;
  expiresAt: string | null;
  readyCleanedPhotos: DraftReadyCleanedPhoto[];
  openCleanupJobStatus: string | null;
  /** Server photo-quality result per image; absent on older servers. */
  photoQuality?: DraftPhotoQuality[];
}

export interface DerivedDraftSuggestions {
  pendingTitle: string | null;
  pendingDescription: string | null;
  pendingCleanupActions: DraftSuggestionImageAction[];
  replaceRequiredActions: DraftSuggestionImageAction[];
  readyCleanedPhotos: DraftReadyCleanedPhoto[];
  openCleanupJobStatus: string | null;
  hasAnyContent: boolean;
}

export interface DraftSuggestionCurrentCopy {
  title?: string | null;
  description?: string | null;
}

export function deriveDraftSuggestionItems(
  view: DraftSuggestionsView | null | undefined,
  current?: DraftSuggestionCurrentCopy
): DerivedDraftSuggestions {
  if (!view) {
    return {
      pendingTitle: null,
      pendingDescription: null,
      pendingCleanupActions: [],
      replaceRequiredActions: [],
      readyCleanedPhotos: [],
      openCleanupJobStatus: null,
      hasAnyContent: false,
    };
  }

  const decisions = view.suggestionDecisions ?? {};
  const rawTitle = view.suggestions?.proposedTitle?.trim() || null;
  const rawDescription = view.suggestions?.proposedDescription?.trim() || null;
  // Hide a suggestion that is identical to what the draft already says
  // (older stored suggestions included), so the seller is never offered
  // a "change" that changes nothing.
  const titleDiffers =
    !current || isDifferentSuggestion(rawTitle, current.title);
  const descriptionDiffers =
    !current || isDifferentSuggestion(rawDescription, current.description);
  const pendingTitle =
    rawTitle && !decisions.title && titleDiffers ? rawTitle : null;
  const pendingDescription =
    rawDescription && !decisions.description && descriptionDiffers
      ? rawDescription
      : null;

  const readyCleanedPhotos = Array.isArray(view.readyCleanedPhotos)
    ? view.readyCleanedPhotos
    : [];
  const readyImageIds = new Set(readyCleanedPhotos.map((p) => p.itemImageId));
  const openCleanupJobStatus = view.openCleanupJobStatus?.trim() || null;

  const imageActions = Array.isArray(view.suggestions?.imageActions)
    ? view.suggestions.imageActions
    : [];

  const pendingCleanupActions: DraftSuggestionImageAction[] = [];
  const replaceRequiredActions: DraftSuggestionImageAction[] = [];

  for (const act of imageActions) {
    if (!act?.imageId) continue;
    if (act.action === 'replace_required') {
      replaceRequiredActions.push(act);
    } else if (
      act.action === 'cleanup' &&
      !decisions[`image:${act.imageId}`] &&
      !readyImageIds.has(act.imageId) &&
      !openCleanupJobStatus
    ) {
      pendingCleanupActions.push(act);
    }
  }

  const hasAnyContent = Boolean(
    pendingTitle ||
      pendingDescription ||
      pendingCleanupActions.length > 0 ||
      replaceRequiredActions.length > 0 ||
      readyCleanedPhotos.length > 0 ||
      openCleanupJobStatus
  );

  return {
    pendingTitle,
    pendingDescription,
    pendingCleanupActions,
    replaceRequiredActions,
    readyCleanedPhotos,
    openCleanupJobStatus,
    hasAnyContent,
  };
}

/** ready_for_review is an open job, but the cleanup itself has finished. */
export function isDraftCleanupRunning(
  view: DraftSuggestionsView | null | undefined
): boolean {
  const status = view?.openCleanupJobStatus?.trim();
  return status === 'queued' || status === 'processing';
}

export function isPublishApproved(moderationStatus?: string | null): boolean {
  return moderationStatus === 'approved';
}
