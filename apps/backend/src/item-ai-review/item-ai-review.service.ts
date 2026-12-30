import { recordAiPhotoQuality } from '../image-thumbnails/photo-quality-ai.util';
import { HttpException, HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { RepresentativeCompensationService } from '../representative-compensation/representative-compensation.service';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';
import {
  assessAiReviewImageQuality,
  buildQualityProposeModelResult,
  buildQualityRejectModelResult,
  clampDecisionForImageQuality,
  hasStoredValidationErrors,
} from '../common/ai-review-image-quality.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { ItemActivationValidationService } from '../image-validation/item-activation-validation.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MerchantLifecycleService } from '../merchant-lifecycle/merchant-lifecycle.service';
import { CollectionAutoAssignService } from '../collections/collection-auto-assign.service';
import { ItemAiReviewModelService } from './item-ai-review-model.service';
import { ItemAiReviewQueueService } from './item-ai-review-queue.service';
import * as Q from './item-ai-review.queries';
import { ItemRejectionsService, PreparedRejection } from '../item-appeals/item-rejections.service';
import {
  RejectionCategory,
  categoryFromAiIssues,
} from '../item-appeals/item-recovery.constants';
import { stripRedundantCleanupRecommendations } from './strip-redundant-cleanup-recommendations';
import {
  dropIdenticalSuggestion,
  resolveEmptyPropose,
  stripIdenticalCopySuggestions,
} from './strip-identical-copy-suggestions';
import {
  hasActionableAiSuggestions,
  hasBlockingAiReviewIssues,
} from './ai-review-blocking.util';
import { extractUnresolvedNonBlockingSuggestions } from './item-ai-listing-attestation.util';
import { ItemAiListingAttestationService } from './item-ai-listing-attestation.service';
import {
  AiReviewModelResult,
  ItemForAiReview,
  PROMPT_VERSION,
} from './item-ai-review.types';

@Injectable()
export class ItemAiReviewService {
  private readonly logger = new Logger(ItemAiReviewService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly queue: ItemAiReviewQueueService,
    private readonly model: ItemAiReviewModelService,
    private readonly notifications: NotificationsService,
    private readonly configService: ConfigService<Configuration>,
    private readonly activationValidation: ItemActivationValidationService,
    private readonly merchantLifecycleService: MerchantLifecycleService,
    private readonly collectionAutoAssignService: CollectionAutoAssignService,
    private readonly itemRejections: ItemRejectionsService,
    @Optional()
    private readonly representativeCompensationService?: RepresentativeCompensationService,
    @Optional()
    private readonly attestationService?: ItemAiListingAttestationService
  ) {}

  isEnabled(): boolean {
    return (
      this.configService.get('itemAiReview')?.enabled === true ||
      process.env.ITEM_AI_AUTO_REVIEW_ENABLED === 'true'
    );
  }

  async requestReview(itemId: string): Promise<void> {
    if (!this.isEnabled()) {
      this.logger.debug(`AI review disabled; skip enqueue for ${itemId}`);
      return;
    }
    const claimed = await this.claimForReview(itemId);
    if (!claimed) return;
    const enqueued = await this.queue.enqueueItemReview(itemId, claimed.version);
    if (!enqueued) {
      await this.failToPendingIfAiReviewing(
        itemId,
        'SQS enqueue failed after claim',
        ''
      );
    }
  }

  /** Move a rejected item back to pending and enqueue AI review when enabled. */
  async resubmitIfRejected(itemId: string): Promise<boolean> {
    const result = await this.hasura.executeQuery<{
      items_by_pk: {
        id: string;
        moderation_status: string;
        ai_review_version: number;
      } | null;
    }>(Q.GET_ITEM_MODERATION_STATUS, { id: itemId });
    if (result.items_by_pk?.moderation_status !== 'rejected') {
      return false;
    }
    // Implicit resubmits (CSV, image attach) never withdraw a pending appeal and
    // never resubmit not-allowed categories (prohibited/counterfeit).
    const gate = await this.itemRejections
      .assertResubmitAllowed(itemId, { confirmWithdrawAppeal: false })
      .catch(() => null);
    if (!gate || !gate.resubmit) {
      return false;
    }
    const reset = await this.hasura.executeMutation<{
      update_items_by_pk: { id: string } | null;
    }>(Q.RESET_ITEM_PENDING, { id: itemId });
    if (!reset.update_items_by_pk) {
      throw new HttpException(
        'Failed to resubmit item for review',
        HttpStatus.BAD_REQUEST
      );
    }
    await this.itemRejections.noteResubmitted(itemId, gate, null);
    void this.requestReview(itemId);
    return true;
  }

  /**
   * After AI image cleanup finishes (applied, cancelled, or failed), resume
   * moderation if the item was waiting on cleaned photos.
   * Does not auto-resubmit already-rejected items (admin or AI) — only
   * deferred `ai_reviewing` / still-`pending` queues.
   */
  /**
   * Attempt instant fast-path approval for an item published with a valid
   * unified listing AI attestation. Returns true if approved immediately,
   * or false to fall back to the standard post-save SQS review pipeline.
   */
  async tryFastPathApproval(itemId: string): Promise<boolean> {
    if (!this.isEnabled() || !this.attestationService) {
      return false;
    }
    try {
      const evaluation =
        await this.attestationService.evaluateFastPathForItem(itemId);
      if (!evaluation.eligible) {
        this.logger.debug(
          `Fast-path skipped for ${itemId}: ${evaluation.reason}`
        );
        return false;
      }

      const consumed = await this.attestationService.consumeAttestation(
        evaluation.attestation.id
      );
      if (!consumed) {
        return false;
      }

      const stillMatches =
        await this.attestationService.listingFingerprintMatches(
          itemId,
          evaluation.attestation.fingerprint,
          evaluation.attestation.business_id
        );
      if (!stillMatches) {
        this.logger.warn(
          `Fast-path skipped for ${itemId}: listing changed after attestation consume`
        );
        return false;
      }

      const { item, attestation } = evaluation;
      const reviewId = await this.createRunningReview(
        item,
        attestation.prompt_version
      );
      const unresolved = extractUnresolvedNonBlockingSuggestions(
        attestation.suggestions,
        attestation.suggestion_decisions
      );
      const proposedTitle = dropIdenticalSuggestion(
        unresolved.proposedTitle,
        item.name
      );
      const proposedDescription = dropIdenticalSuggestion(
        unresolved.proposedDescription,
        item.description
      );
      const modelResult: AiReviewModelResult = {
        decision: 'approve',
        reason:
          attestation.reason || 'Approved via unified listing AI attestation',
        issues: attestation.issues ?? [],
        proposedTitle,
        proposedDescription,
        imageActions: unresolved.imageActions,
        alignmentScore: attestation.alignment_score ?? undefined,
        rubric: attestation.rubric ?? undefined,
      };
      const suggestionResolution = hasActionableAiSuggestions(modelResult)
        ? 'pending'
        : null;
      await this.completeReview(
        reviewId,
        'approved',
        modelResult,
        {
          provider: 'unified_listing_fast_path',
          attestationId: attestation.id,
          verdict: attestation.verdict,
        },
        suggestionResolution
      );

      const now = new Date().toISOString();
      const patchRes = await this.hasura.executeMutation<{
        update_items: { affected_rows: number };
      }>(Q.APPLY_FAST_PATH_APPROVAL_IF_PENDING_OR_REVIEWING, {
        id: item.id,
        moderatedAt: now,
        source: 'ai',
        aiReviewedAt: now,
      });
      if ((patchRes.update_items?.affected_rows ?? 0) < 1) {
        this.logger.warn(
          `Skipped fast-path approve for ${item.id}; item left pending/ai_reviewing`
        );
        return false;
      }

      await this.runApproveSideEffects(item);
      return true;
    } catch (error: unknown) {
      this.logger.warn(
        `Fast-path approval error for ${itemId}, falling back to review: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return false;
    }
  }


  async resumeReviewAfterCleanup(itemId: string): Promise<void> {
    if (!this.isEnabled()) return;
    if (await this.isCleanupJobOpen(itemId)) {
      this.logger.debug(
        `Cleanup still open for item ${itemId}; skip AI review resume`
      );
      return;
    }
    const row = await this.loadModerationRow(itemId);
    if (!row) return;
    if (
      row.moderation_status === 'ai_reviewing' ||
      row.moderation_status === 'pending'
    ) {
      const fastApproved = await this.tryFastPathApproval(itemId);
      if (fastApproved) return;
    }
    if (row.moderation_status === 'ai_reviewing') {
      await this.enqueueExistingReview(itemId, row.ai_review_version);
      return;
    }
    if (row.moderation_status === 'pending') {
      void this.requestReview(itemId);
    }
  }

  async runReview(
    itemId: string,
    expectedVersion?: number
  ): Promise<{
    success: boolean;
    skipped?: boolean;
    error?: string;
  }> {
    if (!this.isEnabled()) return { success: true, skipped: true };
    try {
      const outcome = await this.executeReview(itemId, expectedVersion);
      this.throwIfCleanupStillRunning(outcome);
      return { success: true, skipped: outcome !== 'done' };
    } catch (error: any) {
      if (this.isCleanupRetry(error)) throw error;
      if (this.isStaleOrConflict(error)) {
        this.logger.warn(
          `AI review skipped for ${itemId}: ${error?.message ?? error}`
        );
        return { success: true, skipped: true };
      }
      this.logger.error(
        `AI review failed for ${itemId}: ${error?.message ?? error}`,
        error?.stack
      );
      const itemName: string = error?.__itemName ?? '';
      await this.failToPendingIfAiReviewing(
        itemId,
        error?.message ?? 'AI review failed',
        itemName
      );
      return { success: false, error: error?.message ?? String(error) };
    }
  }

  /** SQS must retry while cleanup is still queued or processing. */
  private throwIfCleanupStillRunning(
    outcome: 'done' | 'deferred' | 'retry_later'
  ): void {
    if (outcome !== 'retry_later') return;
    throw new HttpException(
      'AI review waiting on image cleanup',
      HttpStatus.SERVICE_UNAVAILABLE
    );
  }

  private isCleanupRetry(error: unknown): boolean {
    return (
      error instanceof HttpException &&
      error.getStatus() === HttpStatus.SERVICE_UNAVAILABLE
    );
  }

  private isStaleOrConflict(error: unknown): boolean {
    if (error instanceof HttpException) {
      const status = error.getStatus();
      return status === HttpStatus.CONFLICT || status === HttpStatus.NOT_FOUND;
    }
    return false;
  }

  private async claimForReview(
    itemId: string
  ): Promise<{ version: number } | null> {
    const result = await this.hasura.executeMutation<{
      update_items: {
        returning: Array<{ id: string; ai_review_version: number }>;
      };
    }>(Q.SET_ITEM_AI_REVIEWING, { id: itemId });
    const row = result.update_items?.returning?.[0];
    if (!row) {
      this.logger.warn(`Could not claim item ${itemId} for AI review`);
      return null;
    }
    return { version: row.ai_review_version };
  }

  /** @returns review outcome for the SQS worker */
  private async executeReview(
    itemId: string,
    expectedVersion?: number
  ): Promise<'done' | 'deferred' | 'retry_later'> {
    const item = await this.loadItem(itemId);
    try {
      this.assertReviewable(item, expectedVersion);
      const cleanupStatus = await this.getOpenCleanupJobStatus(item.id);
      if (cleanupStatus === 'queued' || cleanupStatus === 'processing') {
        this.logger.warn(
          `AI review deferred for item ${itemId}; cleanup still ${cleanupStatus}`
        );
        return 'retry_later';
      }
      if (cleanupStatus === 'ready_for_review') {
        this.logger.log(
          `Deferring AI review for item ${itemId}; cleanup awaiting merchant review`
        );
        return 'deferred';
      }
      await this.runReviewPipeline(item);
      return 'done';
    } catch (err: any) {
      // Attach item name so callers can include it in failure notifications
      if (err && typeof err === 'object') {
        err.__itemName = item.name;
      }
      throw err;
    }
  }

  private async runReviewPipeline(item: ItemForAiReview): Promise<void> {
    const images = item.item_images ?? [];
    const qualityAssessment = assessAiReviewImageQuality(images);
    if (qualityAssessment.mustReject) {
      await this.rejectWithQuality(item, images, qualityAssessment);
      return;
    }
    if (this.hasBlockingImageErrors(item)) {
      await this.applyRejectDecision(
        item,
        await this.createRunningReview(item),
        this.hardBlockResult(item),
        { provider: 'prefilter', model: 'validation_errors' }
      );
      return;
    }
    await this.runModelReview(item, images, qualityAssessment);
  }

  private async rejectWithQuality(
    item: ItemForAiReview,
    images: ItemForAiReview['item_images'],
    qualityAssessment: ReturnType<typeof assessAiReviewImageQuality>
  ): Promise<void> {
    await this.applyRejectDecision(
      item,
      await this.createRunningReview(item),
      buildQualityRejectModelResult(images, qualityAssessment),
      { provider: 'prefilter', model: 'image_quality' }
    );
  }

  private async runModelReview(
    item: ItemForAiReview,
    images: ItemForAiReview['item_images'],
    qualityAssessment: ReturnType<typeof assessAiReviewImageQuality>
  ): Promise<void> {
    const reviewId = await this.createRunningReview(item);
    const { result, modelMeta } = await this.model.reviewItem(item, {
      cleanupAlreadyQueued: false,
    });
    const guarded = this.applyImageQualityGuard(
      result,
      qualityAssessment,
      images
    );
    const dedupedCleanup = stripRedundantCleanupRecommendations(guarded, {
      cleanupJobOpen: false,
      cleanedImageIds: new Set(
        images.filter((img) => !!img.is_ai_cleaned).map((img) => img.id)
      ),
    });
    // Never store a "suggested" title/description identical to the current copy.
    const strippedCopy = stripIdenticalCopySuggestions(dedupedCleanup, {
      title: item.name,
      description: item.description,
    });
    const imageQualityBlocksApproval =
      qualityAssessment.mustReject || qualityAssessment.mustNotApprove;
    const finalResult = resolveEmptyPropose(strippedCopy.result, {
      imageQualityBlocksApproval,
      strippedTitle: strippedCopy.strippedTitle,
      strippedDescription: strippedCopy.strippedDescription,
    });
    await this.applyDecision(item, reviewId, finalResult, modelMeta, {
      imageQualityBlocksApproval,
    });
  }

  private async loadModerationRow(
    itemId: string
  ): Promise<{
    id: string;
    moderation_status: string;
    ai_review_version: number;
  } | null> {
    const result = await this.hasura.executeQuery<{
      items_by_pk: {
        id: string;
        moderation_status: string;
        ai_review_version: number;
      } | null;
    }>(Q.GET_ITEM_MODERATION_STATUS, { id: itemId });
    return result.items_by_pk;
  }

  private async enqueueExistingReview(
    itemId: string,
    reviewVersion: number
  ): Promise<void> {
    const enqueued = await this.queue.enqueueItemReview(itemId, reviewVersion);
    if (!enqueued) {
      await this.failToPendingIfAiReviewing(
        itemId,
        'SQS enqueue failed after cleanup resume',
        ''
      );
      return;
    }
    // Restart the stuck-sweeper clock so a long cleanup wait is not treated
    // as a stalled AI claim once review is re-enqueued.
    await this.hasura.executeMutation(Q.TOUCH_ITEM_UPDATED_AT, {
      id: itemId,
      updatedAt: new Date().toISOString(),
    });
  }

  private assertReviewable(
    item: ItemForAiReview,
    expectedVersion?: number
  ): void {
    if (item.moderation_status !== 'ai_reviewing') {
      throw new HttpException(
        `Item not in ai_reviewing (status=${item.moderation_status})`,
        HttpStatus.CONFLICT
      );
    }
    if (expectedVersion != null && item.ai_review_version !== expectedVersion) {
      throw new HttpException('Stale AI review version', HttpStatus.CONFLICT);
    }
  }

  private applyImageQualityGuard(
    result: AiReviewModelResult,
    assessment: ReturnType<typeof assessAiReviewImageQuality>,
    images: ItemForAiReview['item_images']
  ): AiReviewModelResult {
    const clamped = clampDecisionForImageQuality(result, assessment);
    if (clamped.decision === result.decision) {
      return result;
    }
    const qualityResult = assessment.mustReject
      ? buildQualityRejectModelResult(images, assessment)
      : buildQualityProposeModelResult(images, assessment);
    return {
      ...qualityResult,
      ...clamped,
      reason: qualityResult.reason,
      issues: [...qualityResult.issues, ...result.issues],
      proposedTitle: result.proposedTitle,
      proposedDescription: result.proposedDescription,
      proposedPrice: result.proposedPrice ?? null,
    };
  }

  private async isCleanupJobOpen(itemId: string): Promise<boolean> {
    return (await this.getOpenCleanupJobStatus(itemId)) != null;
  }

  private async getOpenCleanupJobStatus(
    itemId: string
  ): Promise<string | null> {
    const open = await this.hasura.executeQuery<{
      ai_image_cleanup_jobs: { id: string; status: string }[];
    }>(Q.GET_OPEN_CLEANUP_JOB_FOR_ITEM, { itemId });
    return open.ai_image_cleanup_jobs?.[0]?.status ?? null;
  }

  private hasBlockingImageErrors(item: ItemForAiReview): boolean {
    return hasStoredValidationErrors(item.item_images ?? []);
  }

  private hardBlockResult(item: ItemForAiReview): AiReviewModelResult {
    return {
      decision: 'reject',
      reason:
        'One or more images failed quality/safety validation. Please upload different images.',
      issues: [
        {
          field: 'images',
          code: 'VALIDATION_ERRORS',
          message: 'Image validation errors present',
        },
      ],
      proposedTitle: null,
      proposedDescription: null,
      imageActions: (item.item_images ?? []).map((img) => ({
        imageId: img.id,
        action: 'replace_required' as const,
        note: 'Failed validation',
      })),
    };
  }

  private async loadItem(itemId: string): Promise<ItemForAiReview> {
    const r = await this.hasura.executeQuery<{
      items_by_pk: ItemForAiReview | null;
    }>(Q.ITEM_FOR_AI_REVIEW, { id: itemId });
    const row = r.items_by_pk;
    if (!row) {
      throw new HttpException('Item not found', HttpStatus.NOT_FOUND);
    }
    return row;
  }

  private async createRunningReview(
    item: ItemForAiReview,
    promptVersion: string = PROMPT_VERSION
  ): Promise<string> {
    const snapshot = {
      title: item.name,
      description: item.description,
      price: item.price,
      currency: item.currency,
      images: (item.item_images ?? []).map((i) => ({
        id: i.id,
        image_url: i.image_url,
        width: i.width,
        height: i.height,
        validation_errors: i.validation_errors,
        validation_warnings: i.validation_warnings,
        quality_score: i.quality_score,
      })),
    };
    const r = await this.hasura.executeMutation<{
      insert_item_ai_reviews_one: { id: string } | null;
    }>(Q.INSERT_AI_REVIEW_RUNNING, {
      itemId: item.id,
      reviewVersion: item.ai_review_version,
      promptVersion,
      inputSnapshot: snapshot,
    });
    const id = r.insert_item_ai_reviews_one?.id;
    if (!id) throw new Error('Failed to create AI review row');
    return id;
  }

  private async applyDecision(
    item: ItemForAiReview,
    reviewId: string,
    result: AiReviewModelResult,
    modelMeta: Record<string, unknown>,
    ctx: { imageQualityBlocksApproval: boolean } = {
      imageQualityBlocksApproval: false,
    }
  ): Promise<void> {
    // Fold the AI photo content verdict into the Recommended photo score (no extra model call).
    if (result.photoQuality?.length) {
      await recordAiPhotoQuality(
        (q, v) => this.hasura.executeMutation(q, v),
        result.photoQuality,
        new Map((item.item_images ?? []).map((img) => [img.id, img.image_url]))
      );
    }
    if (result.decision === 'approve') {
      await this.applyApproveDecision(item, reviewId, result, modelMeta);
      return;
    }
    if (result.decision === 'propose') {
      if (hasBlockingAiReviewIssues(result, ctx)) {
        await this.applyProposeDecision(item, reviewId, result, modelMeta);
        return;
      }
      await this.applyApproveWithSuggestionsDecision(
        item,
        reviewId,
        result,
        modelMeta
      );
      return;
    }
    await this.applyRejectDecision(item, reviewId, result, modelMeta);
  }

  private async applyApproveDecision(
    item: ItemForAiReview,
    reviewId: string,
    result: AiReviewModelResult,
    modelMeta: Record<string, unknown>
  ): Promise<void> {
    await this.activationValidation.assertItemCanActivateAsSystem(item.id);
    await this.completeReview(reviewId, 'approved', result, modelMeta);
    const applied = await this.patchItemStatusIfAiReviewing(
      item.id,
      'approved',
      true,
      'ai'
    );
    if (!applied) {
      this.logger.warn(
        `Skipped AI approve for ${item.id}; item left ai_reviewing`
      );
      return;
    }
    await this.runApproveSideEffects(item);
  }

  private async runApproveSideEffects(item: ItemForAiReview): Promise<void> {
    void this.itemRejections.noteApproved(item.id, 'ai');
    await this.notifications.sendSaleItemApprovedEmail({
      itemId: item.id,
      itemName: item.name,
      businessUserId: item.business.user_id,
    });
    await this.merchantLifecycleService.recompute(
      item.business_id,
      'item_ai_approved'
    );
    void this.collectionAutoAssignService.autoAssignCollectionsIfFit(item.id);
    void this.representativeCompensationService?.evaluateForBusinessSafe(
      item.business_id
    );
  }

  private async applyApproveWithSuggestionsDecision(
    item: ItemForAiReview,
    reviewId: string,
    result: AiReviewModelResult,
    modelMeta: Record<string, unknown>
  ): Promise<void> {
    try {
      await this.activationValidation.assertItemCanActivateAsSystem(item.id);
    } catch {
      await this.applyProposeDecision(item, reviewId, result, modelMeta);
      return;
    }
    const suggestionResolution = hasActionableAiSuggestions(result)
      ? 'pending'
      : null;
    await this.completeReview(
      reviewId,
      'approved',
      result,
      modelMeta,
      suggestionResolution
    );
    const applied = await this.patchItemStatusIfAiReviewing(
      item.id,
      'approved',
      true,
      'ai'
    );
    if (!applied) {
      this.logger.warn(
        `Skipped AI approve-with-suggestions for ${item.id}; item left ai_reviewing`
      );
      return;
    }
    await this.runApproveSideEffects(item);
    if (suggestionResolution === 'pending') {
      const summary = this.buildProposalSummary(result);
      await this.insertOwnerMessage(
        item.business.user_id,
        item.id,
        `Your product is approved and live. AI also has optional suggestions you can accept or dismiss. ${summary || result.reason}`
      );
    }
  }

  private async applyProposeDecision(
    item: ItemForAiReview,
    reviewId: string,
    result: AiReviewModelResult,
    modelMeta: Record<string, unknown>
  ): Promise<void> {
    await this.completeReview(
      reviewId,
      'proposal',
      result,
      modelMeta,
      'pending'
    );
    const applied = await this.patchItemStatusIfAiReviewing(
      item.id,
      'proposal_pending',
      false,
      'ai'
    );
    if (!applied) {
      this.logger.warn(
        `Skipped AI proposal for ${item.id}; item left ai_reviewing`
      );
      return;
    }
    await this.notifyProposal(item, result);
  }

  private async applyRejectDecision(
    item: ItemForAiReview,
    reviewId: string,
    result: AiReviewModelResult,
    modelMeta: Record<string, unknown>
  ): Promise<void> {
    await this.completeReview(reviewId, 'rejected', result, modelMeta);
    const category = categoryFromAiIssues(result.issues);
    const reason = result.reason;
    const record = { itemId: item.id, category, reason, reviewerId: null, source: 'ai' as const };
    const prepared = await this.itemRejections.prepareRejection(record);
    const applied = await this.rejectIfAiReviewing(item.id, category, prepared);
    if (!applied) {
      this.logger.warn(
        `Skipped AI reject for ${item.id}; item left ai_reviewing`
      );
      return;
    }
    this.itemRejections.noteRejected(record, prepared.rejectionId);
    await this.insertOwnerMessage(item.business.user_id, item.id, reason);
    await this.notifications.sendSaleItemRejectedEmail({
      itemId: item.id,
      itemName: item.name,
      businessUserId: item.business.user_id,
      rejectionReason: reason,
    });
  }

  private async completeReview(
    reviewId: string,
    status: 'approved' | 'proposal' | 'rejected' | 'failed',
    result: AiReviewModelResult,
    modelMeta: Record<string, unknown>,
    suggestionResolution: 'pending' | null = null
  ): Promise<void> {
    const rejectionFields = [
      ...new Set(result.issues.map((i) => i.field).filter(Boolean)),
    ];
    await this.hasura.executeMutation(Q.COMPLETE_AI_REVIEW, {
      id: reviewId,
      status,
      decisionReason: result.reason,
      alignmentScore: result.alignmentScore ?? null,
      rubric: result.rubric ?? null,
      rawModelResponse: result,
      proposedTitle: result.proposedTitle,
      proposedDescription: result.proposedDescription,
      rejectionFields,
      modelMeta,
      completedAt: new Date().toISOString(),
      suggestionResolution,
    });
  }

  /**
   * Reject + rejection record + audit in one transaction, guarded on ai_reviewing.
   * Lost race (someone else decided first): the DB guard rolls the mutation back;
   * we report "not applied". Any other failure is rethrown so SQS retries.
   */
  private async rejectIfAiReviewing(
    itemId: string,
    category: RejectionCategory,
    prepared: PreparedRejection
  ): Promise<boolean> {
    try {
      const result = await this.hasura.executeMutation<{
        update_items: { affected_rows: number };
      }>(Q.REJECT_ITEM_IF_AI_REVIEWING_WITH_RECORD, {
        id: itemId,
        rejectionCategory: category,
        moderatedAt: new Date().toISOString(),
        ...prepared.variables,
      });
      return (result.update_items?.affected_rows ?? 0) > 0;
    } catch (error) {
      const current = await this.loadModerationRow(itemId).catch(() => null);
      if (current && current.moderation_status !== 'ai_reviewing') {
        return false;
      }
      throw error;
    }
  }

  private async patchItemStatusIfAiReviewing(
    itemId: string,
    status: string,
    isActive: boolean,
    source: string,
    rejectionCategory: RejectionCategory | null = null
  ): Promise<boolean> {
    const now = new Date().toISOString();
    const result = await this.hasura.executeMutation<{
      update_items: { affected_rows: number };
    }>(Q.APPLY_ITEM_MODERATION_IF_AI_REVIEWING, {
      id: itemId,
      status,
      isActive,
      moderatedAt: now,
      source,
      aiReviewedAt: now,
      rejectionCategory,
    });
    return (result.update_items?.affected_rows ?? 0) > 0;
  }

  private async failToPendingIfAiReviewing(
    itemId: string,
    reason: string,
    itemName: string
  ): Promise<void> {
    try {
      const result = await this.hasura.executeMutation<{
        update_items: { affected_rows: number };
      }>(Q.RESET_ITEM_PENDING_IF_AI_REVIEWING, { id: itemId });
      const rows = result.update_items?.affected_rows ?? 0;
      if (rows > 0) {
        this.logger.warn(
          `AI review failed; item ${itemId} back to pending: ${reason}`
        );
        await this.notifications.notifySuperusersItemAiReviewFailed({
          itemId,
          itemName: itemName || itemId,
          reason,
        });
      } else {
        this.logger.warn(
          `AI review failed for ${itemId} but status was no longer ai_reviewing; left unchanged (${reason})`
        );
      }
    } catch (error: any) {
      this.logger.error(
        `Failed to reset item ${itemId} after AI error: ${error?.message}`
      );
    }
  }

  private async insertOwnerMessage(
    userId: string,
    itemId: string,
    message: string
  ): Promise<void> {
    await this.hasura.executeMutation(Q.INSERT_OWNER_MESSAGE, {
      userId,
      itemId,
      message,
    });
  }

  private buildProposalSummary(result: AiReviewModelResult): string {
    return [
      result.proposedTitle ? `Suggested title: ${result.proposedTitle}` : null,
      result.proposedDescription ? 'Suggested description updates' : null,
      // Cleanup is merchant opt-in (consumes AI tokens); the review only
      // recommends it — it never generates cleaned images itself.
      result.imageActions.some((a) => a.action === 'cleanup')
        ? 'Photo cleanup recommended — you can run AI cleanup (uses tokens)'
        : null,
    ]
      .filter(Boolean)
      .join('. ');
  }

  private async notifyProposal(
    item: ItemForAiReview,
    result: AiReviewModelResult
  ): Promise<void> {
    const summary = this.buildProposalSummary(result);
    await this.insertOwnerMessage(
      item.business.user_id,
      item.id,
      `AI suggested improvements for your product. ${summary || result.reason}`
    );
    await Promise.all([
      this.notifications.sendSaleItemAiProposalEmail({
        itemId: item.id,
        itemName: item.name,
        businessUserId: item.business.user_id,
        proposalSummary: summary || result.reason,
      }),
      this.notifications.sendSaleItemAiProposalPush({
        userId: item.business.user_id,
        itemId: item.id,
        itemName: item.name,
      }),
    ]);
  }
}
