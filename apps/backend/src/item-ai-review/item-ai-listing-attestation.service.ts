import { loadSellerPhotoQuality, type SellerPhotoQuality } from '../image-thumbnails/photo-quality-seller';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import axios from 'axios';
import type {
  ImageItemSuggestionConfidence,
  ImageItemSuggestionResult,
  UnifiedListingImageMeta,
} from '../ai/ai.service';
import {
  assessAiReviewImageQuality,
  hasStoredValidationErrors,
} from '../common/ai-review-image-quality.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { dropIdenticalSuggestion } from './strip-identical-copy-suggestions';
import { ItemActivationValidationService } from '../image-validation/item-activation-validation.service';
import { ImageLoaderService } from '../image-validation/services/image-loader.service';
import { RekognitionModerationService } from '../image-validation/services/rekognition-moderation.service';
import * as AQ from './item-ai-listing-attestation.queries';
import {
  ATTESTATION_TTL_MS,
  AttestationSuggestions,
  AttestationVettedSnapshot,
  ListingAttestationRow,
  PhotoLineageInput,
  SuggestionDecisionsMap,
  buildSortedPhotoLineage,
  computeListingAttestationFingerprint,
  fingerprintsMatch,
  hasHighKeyFieldConfidence,
  isAttestationVerdictEligibleForFastPath,
} from './item-ai-listing-attestation.util';
import * as RQ from './item-ai-review.queries';
import type {
  AiReviewIssue,
  ItemForAiReview,
  ItemImageForReview,
} from './item-ai-review.types';

const MIN_FAST_PATH_DIMENSION_PX = 600;
const FAST_PATH_IMAGE_FETCH_TIMEOUT_MS = 10_000;
const FAST_PATH_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export interface AttestationImageRow extends PhotoLineageInput {
  item_id: string | null;
  image_url: string;
  width?: number | null;
  height?: number | null;
  quality_score?: number | null;
  validation_errors?: unknown;
  validation_warnings?: unknown;
  is_ai_cleaned?: boolean | null;
}

export interface ReadyCleanedPhotoView {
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
  issues: AiReviewIssue[];
  suggestions: AttestationSuggestions;
  suggestionDecisions: SuggestionDecisionsMap;
  confidence: Partial<ImageItemSuggestionConfidence> | null;
  expiresAt: string | null;
  readyCleanedPhotos: ReadyCleanedPhotoView[];
  openCleanupJobStatus: string | null;
  /** Server photo-quality result per image (technical issues + AI content verdict). */
  photoQuality?: SellerPhotoQuality[];
}

export interface FastPathItemRow extends ItemForAiReview {
  is_used?: boolean | null;
  dimensions?: string | null;
  item_sub_category?: {
    id: number;
    name: string;
    item_category?: { id: number; name: string } | null;
  } | null;
  brand?: { id: number; name: string } | null;
  item_images: Array<
    ItemImageForReview & {
      s3_key?: string | null;
      original_s3_key?: string | null;
      content_hash?: string | null;
    }
  >;
}

export type FastPathEvaluationResult =
  | {
      eligible: true;
      attestation: ListingAttestationRow;
      item: FastPathItemRow;
    }
  | {
      eligible: false;
      reason: string;
    };

@Injectable()
export class ItemAiListingAttestationService {
  private readonly logger = new Logger(ItemAiListingAttestationService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly activationValidation: ItemActivationValidationService,
    private readonly imageLoader: ImageLoaderService,
    private readonly rekognitionModeration: RekognitionModerationService
  ) {}

  /**
   * Load lineage & validation metadata for the images sent to
   * POST /ai/image-item-suggestions, plus whether a cleanup job is open
   * on the linked draft item.
   */
  async loadUnifiedPassContext(
    businessId: string,
    imageIds: string[]
  ): Promise<{
    images: AttestationImageRow[];
    imageMetadata: UnifiedListingImageMeta[];
    draftItemId: string | null;
    cleanupAlreadyQueued: boolean;
  }> {
    if (!imageIds.length) {
      return {
        images: [],
        imageMetadata: [],
        draftItemId: null,
        cleanupAlreadyQueued: false,
      };
    }
    const res = await this.hasura.executeQuery<{
      item_images: AttestationImageRow[];
    }>(AQ.GET_IMAGES_FOR_ATTESTATION, { businessId, ids: imageIds });

    const byId = new Map(
      (res.item_images ?? []).map((row) => [row.id, row])
    );
    const ordered = imageIds
      .map((id) => byId.get(id))
      .filter((r): r is AttestationImageRow => !!r);

    const linkedItemIds = [
      ...new Set(
        ordered
          .map((r) => r.item_id)
          .filter((id): id is string => typeof id === 'string' && !!id)
      ),
    ];
    const draftItemId = linkedItemIds.length === 1 ? linkedItemIds[0] : null;

    let cleanupAlreadyQueued = false;
    if (draftItemId) {
      const cleanupRes = await this.hasura.executeQuery<{
        ai_image_cleanup_jobs: Array<{ id: string; status: string }>;
      }>(RQ.GET_OPEN_CLEANUP_JOB_FOR_ITEM, { itemId: draftItemId });
      cleanupAlreadyQueued = (cleanupRes.ai_image_cleanup_jobs ?? []).length > 0;
    }

    const imageMetadata: UnifiedListingImageMeta[] = ordered.map((img) => ({
      id: img.id,
      width: img.width,
      height: img.height,
      qualityScore: img.quality_score,
      validationErrors: img.validation_errors,
      validationWarnings: img.validation_warnings,
      alreadyCleaned: img.is_ai_cleaned === true,
    }));

    return {
      images: ordered,
      imageMetadata,
      draftItemId,
      cleanupAlreadyQueued,
    };
  }

  /**
   * Persist the server-side attestation after the unified listing AI call.
   * Only runs when the images belong to a single draft item and the model
   * returned a review block.
   */
  async recordAttestation(input: {
    businessId: string;
    itemId: string;
    suggestion: ImageItemSuggestionResult;
    images: AttestationImageRow[];
  }): Promise<{ attestationId: string; expiresAt: string } | null> {
    const review = input.suggestion.review;
    if (!review) return null;

    const vettedSnapshot: AttestationVettedSnapshot = {
      title: input.suggestion.name ?? null,
      description: input.suggestion.description ?? null,
      categoryName: input.suggestion.categoryName ?? null,
      subCategoryName: input.suggestion.subCategoryName ?? null,
      brandName: input.suggestion.brandName ?? null,
      isUsed: input.suggestion.isUsed ?? null,
      dimensions: input.suggestion.dimensions ?? null,
      photoLineage: buildSortedPhotoLineage(input.images),
    };
    const fingerprint = computeListingAttestationFingerprint(vettedSnapshot);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ATTESTATION_TTL_MS).toISOString();

    const suggestions: AttestationSuggestions = {
      proposedTitle: dropIdenticalSuggestion(
        review.proposedTitle,
        vettedSnapshot.title
      ),
      proposedDescription: dropIdenticalSuggestion(
        review.proposedDescription,
        vettedSnapshot.description
      ),
      imageActions: review.imageActions ?? [],
    };

    const res = await this.hasura.executeMutation<{
      insert_item_ai_listing_attestations_one: {
        id: string;
        expires_at: string;
      } | null;
    }>(AQ.UPSERT_LISTING_ATTESTATION, {
      itemId: input.itemId,
      businessId: input.businessId,
      fingerprint,
      verdict: review.decision,
      reason: review.reason || null,
      alignmentScore: review.alignmentScore ?? null,
      rubric: review.rubric ?? {},
      issues: review.issues ?? [],
      suggestions,
      confidence: input.suggestion.confidence ?? {},
      vettedSnapshot,
      promptVersion: review.promptVersion,
      expiresAt,
      now: now.toISOString(),
    });

    const row = res.insert_item_ai_listing_attestations_one;
    if (!row) return null;
    return { attestationId: row.id, expiresAt: row.expires_at };
  }

  /**
   * Read pre-publish AI suggestions and any ready cleaned photos for a draft item.
   */
  async getDraftSuggestions(
    businessId: string,
    itemId: string
  ): Promise<DraftSuggestionsView> {
    const item = await this.assertOwnedDraftItem(businessId, itemId, false);
    const [att, cleanup, photoQuality] = await Promise.all([
      this.loadAttestationByItemId(item.id),
      this.loadDraftCleanupState(item.id),
      loadSellerPhotoQuality((q, v) => this.hasura.executeMutation(q, v), item.id),
    ]);

    const activeAtt =
      att &&
      att.business_id === businessId &&
      !att.used_at &&
      Date.parse(att.expires_at) > Date.now()
        ? att
        : null;

    return {
      itemId: item.id,
      attestationId: activeAtt?.id ?? null,
      verdict: activeAtt?.verdict ?? null,
      reason: activeAtt?.reason ?? null,
      issues: activeAtt?.issues ?? [],
      suggestions: activeAtt
        ? dropIdenticalCopyFromSuggestions(activeAtt.suggestions, item)
        : {
            proposedTitle: null,
            proposedDescription: null,
            imageActions: [],
          },
      suggestionDecisions: activeAtt?.suggestion_decisions ?? {},
      confidence: activeAtt?.confidence ?? null,
      expiresAt: activeAtt?.expires_at ?? null,
      readyCleanedPhotos: cleanup.readyCleanedPhotos,
      openCleanupJobStatus: cleanup.openJobStatus,
      photoQuality,
    };
  }

  /**
   * Apply a server-stored title or description suggestion to a draft item
   * and update the attestation fingerprint so the applied value stays vetted.
   */
  async applyDraftSuggestion(
    businessId: string,
    itemId: string,
    field: 'title' | 'description'
  ): Promise<DraftSuggestionsView> {
    await this.assertOwnedDraftItem(businessId, itemId, true);
    const att = await this.requireActiveAttestation(businessId, itemId);

    const suggestedValue =
      field === 'title'
        ? att.suggestions?.proposedTitle
        : att.suggestions?.proposedDescription;
    if (!suggestedValue?.trim()) {
      throw new HttpException(
        {
          success: false,
          error: 'SUGGESTION_NOT_AVAILABLE',
          message: `No suggested ${field} is available on this draft`,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const changes =
      field === 'title'
        ? { name: suggestedValue.trim() }
        : { description: suggestedValue.trim() };

    const upd = await this.hasura.executeMutation<{
      update_items: { affected_rows: number };
    }>(AQ.UPDATE_DRAFT_ITEM_FIELDS, {
      itemId,
      businessId,
      changes,
    });
    if (!upd.update_items || upd.update_items.affected_rows < 1) {
      throw new HttpException(
        { success: false, error: 'Draft item could not be updated' },
        HttpStatus.CONFLICT
      );
    }

    const now = new Date().toISOString();
    const updatedSnapshot: AttestationVettedSnapshot = {
      ...att.vetted_snapshot,
      ...(field === 'title'
        ? { title: suggestedValue.trim() }
        : { description: suggestedValue.trim() }),
    };
    const updatedFingerprint =
      computeListingAttestationFingerprint(updatedSnapshot);
    const updatedDecisions: SuggestionDecisionsMap = {
      ...(att.suggestion_decisions ?? {}),
      [field]: {
        status: 'applied',
        value: suggestedValue.trim(),
        decidedAt: now,
      },
    };

    await this.hasura.executeMutation(AQ.UPDATE_ATTESTATION_DECISIONS, {
      id: att.id,
      fingerprint: updatedFingerprint,
      vettedSnapshot: updatedSnapshot,
      suggestionDecisions: updatedDecisions,
      now,
    });

    return this.getDraftSuggestions(businessId, itemId);
  }

  /**
   * Dismiss a suggestion on a draft item. Per Decision 5, dismissed suggestions
   * remain eligible for fast-path approval at publish if deterministic checks pass.
   */
  async dismissDraftSuggestion(
    businessId: string,
    itemId: string,
    input: { field: 'title' | 'description' | 'image'; imageId?: string }
  ): Promise<DraftSuggestionsView> {
    await this.assertOwnedDraftItem(businessId, itemId, true);
    const att = await this.requireActiveAttestation(businessId, itemId);

    const key =
      input.field === 'image' ? `image:${input.imageId ?? ''}` : input.field;
    if (input.field === 'image' && !input.imageId) {
      throw new HttpException(
        { success: false, error: 'imageId is required when dismissing an image suggestion' },
        HttpStatus.BAD_REQUEST
      );
    }

    const now = new Date().toISOString();
    const updatedDecisions: SuggestionDecisionsMap = {
      ...(att.suggestion_decisions ?? {}),
      [key]: {
        status: 'dismissed',
        decidedAt: now,
      },
    };

    await this.hasura.executeMutation(AQ.UPDATE_ATTESTATION_DECISIONS, {
      id: att.id,
      fingerprint: att.fingerprint,
      vettedSnapshot: att.vetted_snapshot,
      suggestionDecisions: updatedDecisions,
      now,
    });

    return this.getDraftSuggestions(businessId, itemId);
  }

  /**
   * Evaluate whether a published item qualifies for instant fast-path approval
   * without a second LLM call. Fails closed to post-save review on any mismatch,
   * open cleanup job, low confidence, or failed server-side image re-check.
   */
  async evaluateFastPathForItem(
    itemId: string
  ): Promise<FastPathEvaluationResult> {
    const att = await this.loadAttestationByItemId(itemId);
    if (!att) {
      return { eligible: false, reason: 'no_attestation' };
    }
    if (att.used_at) {
      return { eligible: false, reason: 'attestation_already_used' };
    }
    if (Date.parse(att.expires_at) <= Date.now()) {
      return { eligible: false, reason: 'attestation_expired' };
    }

    const verdictCheck = isAttestationVerdictEligibleForFastPath(
      att.verdict,
      att.suggestions,
      att.suggestion_decisions,
      att.rubric
    );
    if (
      !verdictCheck.eligible &&
      !verdictCheck.reason?.startsWith('unresolved_suggestion:')
    ) {
      return {
        eligible: false,
        reason: verdictCheck.reason ?? 'verdict_not_eligible',
      };
    }

    if (!hasHighKeyFieldConfidence(att.confidence)) {
      return { eligible: false, reason: 'low_key_field_confidence' };
    }

    const cleanupRes = await this.hasura.executeQuery<{
      ai_image_cleanup_jobs: Array<{ id: string; status: string }>;
    }>(RQ.GET_OPEN_CLEANUP_JOB_FOR_ITEM, { itemId });
    if ((cleanupRes.ai_image_cleanup_jobs ?? []).length > 0) {
      return { eligible: false, reason: 'cleanup_job_open' };
    }

    const item = await this.loadFastPathItem(itemId);
    if (!item) {
      return { eligible: false, reason: 'item_not_found' };
    }
    if (item.business_id !== att.business_id) {
      return { eligible: false, reason: 'business_mismatch' };
    }

    // A stored suggestion identical to the current copy is not actionable, so
    // it must not block fast-path approval as an "unresolved" suggestion.
    if (
      verdictCheck.reason?.startsWith('unresolved_suggestion:') &&
      isAttestationVerdictEligibleForFastPath(
        att.verdict,
        dropIdenticalCopyFromSuggestions(att.suggestions, item),
        att.suggestion_decisions
      ).eligible
    ) {
      verdictCheck.eligible = true;
    }
    if (!verdictCheck.eligible) {
      return {
        eligible: false,
        reason: verdictCheck.reason ?? 'verdict_not_eligible',
      };
    }

    const images = item.item_images ?? [];
    if (images.length < 1) {
      return { eligible: false, reason: 'no_images' };
    }

    if (!this.itemMatchesFingerprint(item, att.fingerprint)) {
      return { eligible: false, reason: 'fingerprint_mismatch' };
    }

    if (hasStoredValidationErrors(images)) {
      return { eligible: false, reason: 'stored_validation_errors' };
    }
    const qualityAssessment = assessAiReviewImageQuality(images);
    if (qualityAssessment.mustReject || qualityAssessment.mustNotApprove) {
      return { eligible: false, reason: 'image_quality_prefilter_failed' };
    }

    try {
      await this.activationValidation.assertItemCanActivateAsSystem(item.id);
    } catch {
      return { eligible: false, reason: 'activation_validation_failed' };
    }

    // Decision 1: server-side Rekognition + decoded-dimension re-check on the fast path
    const recheck = await this.recheckImagesOnServer(images);
    if (!recheck.ok) {
      return { eligible: false, reason: recheck.reason };
    }

    // Recheck after the slow image fetch so a parallel edit cannot ride the
    // fingerprint that was captured before Rekognition started.
    const latest = await this.loadFastPathItem(itemId);
    if (!latest || latest.business_id !== att.business_id) {
      return { eligible: false, reason: 'item_not_found' };
    }
    if (!this.itemMatchesFingerprint(latest, att.fingerprint)) {
      return { eligible: false, reason: 'fingerprint_mismatch' };
    }

    return { eligible: true, attestation: att, item: latest };
  }

  /**
   * True when the live listing still matches the attestation fingerprint.
   * Used after consume so a TOCTOU edit cannot be approved.
   */
  async listingFingerprintMatches(
    itemId: string,
    expectedFingerprint: string,
    businessId: string
  ): Promise<boolean> {
    const item = await this.loadFastPathItem(itemId);
    return (
      !!item &&
      item.business_id === businessId &&
      this.itemMatchesFingerprint(item, expectedFingerprint)
    );
  }

  /** Atomically mark the attestation consumed so it can only fast-path once. */
  async consumeAttestation(attestationId: string): Promise<boolean> {
    const res = await this.hasura.executeMutation<{
      update_item_ai_listing_attestations: { affected_rows: number };
    }>(AQ.CONSUME_ATTESTATION_IF_UNUSED, {
      id: attestationId,
      now: new Date().toISOString(),
    });
    return (res.update_item_ai_listing_attestations?.affected_rows ?? 0) > 0;
  }

  private async recheckImagesOnServer(
    images: FastPathItemRow['item_images']
  ): Promise<{ ok: true } | { ok: false; reason: string }> {
    try {
      const loaded = await Promise.all(
        images.map(async (img, index) => {
          const response = await axios.get<ArrayBuffer>(img.image_url, {
            responseType: 'arraybuffer',
            timeout: FAST_PATH_IMAGE_FETCH_TIMEOUT_MS,
            maxContentLength: FAST_PATH_IMAGE_MAX_BYTES,
            maxBodyLength: FAST_PATH_IMAGE_MAX_BYTES,
            validateStatus: (s) => s === 200,
          });
          const mime =
            response.headers?.['content-type']?.split(';')[0]?.trim() ||
            'image/jpeg';
          const validated = await this.imageLoader.loadFromBuffer(
            Buffer.from(response.data),
            mime,
            undefined,
            index
          );
          if (
            img.is_ai_cleaned !== true &&
            (validated.width < MIN_FAST_PATH_DIMENSION_PX ||
              validated.height < MIN_FAST_PATH_DIMENSION_PX)
          ) {
            throw new Error(
              `Image ${img.id} below minimum dimensions (${validated.width}x${validated.height})`
            );
          }
          return validated;
        })
      );

      const moderationResults =
        await this.rekognitionModeration.analyzeBatch(loaded, {
          failClosed: true,
        });
      const unsafe = moderationResults.find((r) => !r.safe);
      if (unsafe) {
        this.logger.warn(
          `Fast-path server Rekognition flagged image index ${unsafe.clientIndex}: ${unsafe.categories.join(', ')}`
        );
        return { ok: false, reason: 'server_rekognition_flagged' };
      }

      return { ok: true };
    } catch (error: unknown) {
      this.logger.warn(
        `Fast-path server image re-check failed, falling back to review: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return { ok: false, reason: 'server_image_recheck_failed' };
    }
  }

  private async loadFastPathItem(
    itemId: string
  ): Promise<FastPathItemRow | null> {
    const itemRes = await this.hasura.executeQuery<{
      items_by_pk: FastPathItemRow | null;
    }>(AQ.GET_ITEM_FOR_FAST_PATH, { id: itemId });
    return itemRes.items_by_pk;
  }

  private itemMatchesFingerprint(
    item: FastPathItemRow,
    expectedFingerprint: string
  ): boolean {
    const snapshot: AttestationVettedSnapshot = {
      title: item.name,
      description: item.description,
      categoryName: item.item_sub_category?.item_category?.name ?? null,
      subCategoryName: item.item_sub_category?.name ?? null,
      brandName: item.brand?.name ?? null,
      isUsed: item.is_used ?? null,
      dimensions: item.dimensions ?? null,
      photoLineage: buildSortedPhotoLineage(item.item_images ?? []),
    };
    return fingerprintsMatch(
      expectedFingerprint,
      computeListingAttestationFingerprint(snapshot)
    );
  }

  private async loadAttestationByItemId(
    itemId: string
  ): Promise<ListingAttestationRow | null> {
    const res = await this.hasura.executeQuery<{
      item_ai_listing_attestations: ListingAttestationRow[];
    }>(AQ.GET_ATTESTATION_BY_ITEM_ID, { itemId });
    return res.item_ai_listing_attestations?.[0] ?? null;
  }

  private async requireActiveAttestation(
    businessId: string,
    itemId: string
  ): Promise<ListingAttestationRow> {
    const att = await this.loadAttestationByItemId(itemId);
    if (!att || att.business_id !== businessId) {
      throw new HttpException(
        {
          success: false,
          error: 'ATTESTATION_NOT_FOUND',
          message: 'No AI draft suggestions found for this item',
        },
        HttpStatus.NOT_FOUND
      );
    }
    if (att.used_at || Date.parse(att.expires_at) <= Date.now()) {
      throw new HttpException(
        {
          success: false,
          error: 'ATTESTATION_EXPIRED',
          message: 'AI draft suggestions have expired',
        },
        HttpStatus.GONE
      );
    }
    return att;
  }

  private async assertOwnedDraftItem(
    businessId: string,
    itemId: string,
    requireDraftStatus: boolean
  ): Promise<{
    id: string;
    business_id: string;
    moderation_status: string;
    name: string;
    description: string | null;
  }> {
    const res = await this.hasura.executeQuery<{
      items_by_pk: {
        id: string;
        business_id: string;
        moderation_status: string;
        name: string;
        description: string | null;
      } | null;
    }>(AQ.GET_DRAFT_ITEM_OWNERSHIP, { itemId });
    const row = res.items_by_pk;
    if (!row || row.business_id !== businessId) {
      throw new HttpException(
        { success: false, error: 'Item not found' },
        HttpStatus.NOT_FOUND
      );
    }
    if (requireDraftStatus && row.moderation_status !== 'draft') {
      throw new HttpException(
        {
          success: false,
          error: 'ITEM_NOT_DRAFT',
          message: 'Draft suggestions can only be changed while the item is a draft',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return row;
  }

  private async loadDraftCleanupState(itemId: string): Promise<{
    openJobStatus: string | null;
    readyCleanedPhotos: ReadyCleanedPhotoView[];
  }> {
    const res = await this.hasura.executeQuery<{
      ai_image_cleanup_jobs: Array<{
        id: string;
        status: string;
        results: Array<{
          id: string;
          business_image_id: string | null;
          original_image_url: string | null;
          cleaned_image_url: string | null;
          confidence_tier: string | null;
          status: string;
        }>;
      }>;
    }>(AQ.GET_DRAFT_CLEANUP_STATE, { itemId });

    const job = res.ai_image_cleanup_jobs?.[0];
    if (!job) {
      return { openJobStatus: null, readyCleanedPhotos: [] };
    }
    return {
      openJobStatus: job.status,
      readyCleanedPhotos: (job.results ?? [])
        .filter((r) => !!r.business_image_id)
        .map((r) => ({
          jobId: job.id,
          resultId: r.id,
          itemImageId: r.business_image_id as string,
          originalImageUrl: r.original_image_url,
          cleanedImageUrl: r.cleaned_image_url,
          confidenceTier: r.confidence_tier,
          status: r.status,
        })),
    };
  }
}

/**
 * Hide title/description suggestions that match the item's current copy
 * (trim, collapse whitespace, ignore case), including attestations stored
 * before identical suggestions were stripped at write time.
 */
function dropIdenticalCopyFromSuggestions(
  suggestions: AttestationSuggestions | null | undefined,
  item: { name?: string | null; description?: string | null }
): AttestationSuggestions {
  return {
    proposedTitle: dropIdenticalSuggestion(suggestions?.proposedTitle, item.name),
    proposedDescription: dropIdenticalSuggestion(
      suggestions?.proposedDescription,
      item.description
    ),
    imageActions: hideReplaceRequiredNotes(suggestions?.imageActions ?? []),
  };
}

/**
 * Sellers never see the model's free-text note on a replace_required photo.
 * Older app versions show that note as the suggestion body, and it can ask for
 * things our photo checks penalise (e.g. "price and weight visible"). Dropping
 * it makes every client fall back to its own fixed, translated copy. The
 * stored attestation keeps the original note.
 */
function hideReplaceRequiredNotes(
  actions: AttestationSuggestions['imageActions']
): AttestationSuggestions['imageActions'] {
  return (actions ?? []).map((act) => {
    if (act?.action !== 'replace_required' || act.note === undefined) return act;
    const rest = { ...act };
    delete rest.note;
    return rest;
  });
}
