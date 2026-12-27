import { ItemAiReviewService } from './item-ai-review.service';

describe('ItemAiReviewService fast-path & cleanup resume', () => {
  const createSut = () => {
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };
    const queue = {
      enqueueItemReview: jest.fn().mockResolvedValue(true),
    };
    const model = { reviewItem: jest.fn() };
    const notifications = {
      sendSaleItemApprovedEmail: jest.fn().mockResolvedValue(undefined),
    };
    const configService = {
      get: jest.fn().mockReturnValue({ enabled: true }),
    };
    const activationValidation = {
      assertItemCanActivateAsSystem: jest.fn().mockResolvedValue(undefined),
    };
    const merchantLifecycleService = {
      recompute: jest.fn().mockResolvedValue(undefined),
    };
    const collectionAutoAssignService = {
      autoAssignCollectionsIfFit: jest.fn().mockResolvedValue(undefined),
    };
    const itemRejections = {
      noteApproved: jest.fn().mockResolvedValue(undefined),
    };
    const repComp = {
      evaluateForBusinessSafe: jest.fn().mockResolvedValue(undefined),
    };
    const attestationService = {
      evaluateFastPathForItem: jest.fn(),
      consumeAttestation: jest.fn().mockResolvedValue(true),
      listingFingerprintMatches: jest.fn().mockResolvedValue(true),
    };

    const service = new ItemAiReviewService(
      hasura as any,
      queue as any,
      model as any,
      notifications as any,
      configService as any,
      activationValidation as any,
      merchantLifecycleService as any,
      collectionAutoAssignService as any,
      itemRejections as any,
      repComp as any,
      attestationService as any
    );

    return {
      service,
      hasura,
      queue,
      notifications,
      merchantLifecycleService,
      collectionAutoAssignService,
      itemRejections,
      repComp,
      attestationService,
    };
  };

  it('approves immediately via fast path, writes item_ai_reviews audit row, and runs side effects', async () => {
    const {
      service,
      hasura,
      queue,
      notifications,
      merchantLifecycleService,
      attestationService,
    } = createSut();

    attestationService.evaluateFastPathForItem.mockResolvedValueOnce({
      eligible: true,
      attestation: {
        id: 'att-1',
        business_id: 'biz-1',
        fingerprint: 'fp-1',
        verdict: 'approve',
        reason: 'Clean photo and copy',
        alignment_score: 0.95,
        rubric: { titleOk: true },
        issues: [],
        suggestions: { proposedTitle: null, proposedDescription: null, imageActions: [] },
        prompt_version: 'item-ai-review-v4+unified-v1',
      },
      item: {
        id: 'item-1',
        name: 'Nivea Lotion',
        description: 'Moisturizing',
        price: 3000,
        currency: 'XAF',
        business_id: 'biz-1',
        moderation_status: 'pending',
        ai_review_version: 0,
        is_active: false,
        business: { user_id: 'u-1', name: 'Shop' },
        item_images: [],
      },
    });

    hasura.executeMutation
      .mockResolvedValueOnce({ insert_item_ai_reviews_one: { id: 'rev-1' } })
      .mockResolvedValueOnce({ update_item_ai_reviews_by_pk: { id: 'rev-1' } })
      .mockResolvedValueOnce({ update_items: { affected_rows: 1 } });

    const approved = await service.tryFastPathApproval('item-1');

    expect(approved).toBe(true);
    expect(queue.enqueueItemReview).not.toHaveBeenCalled();
    expect(notifications.sendSaleItemApprovedEmail).toHaveBeenCalledWith({
      itemId: 'item-1',
      itemName: 'Nivea Lotion',
      businessUserId: 'u-1',
    });
    expect(merchantLifecycleService.recompute).toHaveBeenCalledWith(
      'biz-1',
      'item_ai_approved'
    );
  });

  it('does not approve when the listing changes after attestation consume', async () => {
    const { service, hasura, queue, attestationService } = createSut();

    attestationService.evaluateFastPathForItem.mockResolvedValueOnce({
      eligible: true,
      attestation: {
        id: 'att-1',
        business_id: 'biz-1',
        fingerprint: 'fp-1',
        verdict: 'approve',
        reason: 'Clean photo and copy',
        alignment_score: 0.95,
        rubric: { titleOk: true },
        issues: [],
        suggestions: {
          proposedTitle: null,
          proposedDescription: null,
          imageActions: [],
        },
        prompt_version: 'item-ai-review-v4+unified-v1',
      },
      item: {
        id: 'item-1',
        name: 'Nivea Lotion',
        description: 'Moisturizing',
        price: 3000,
        currency: 'XAF',
        business_id: 'biz-1',
        moderation_status: 'pending',
        ai_review_version: 0,
        is_active: false,
        business: { user_id: 'u-1', name: 'Shop' },
        item_images: [],
      },
    });
    attestationService.listingFingerprintMatches.mockResolvedValueOnce(false);

    const approved = await service.tryFastPathApproval('item-1');

    expect(approved).toBe(false);
    expect(attestationService.consumeAttestation).toHaveBeenCalledWith('att-1');
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(queue.enqueueItemReview).not.toHaveBeenCalled();
  });

  it('resumeReviewAfterCleanup fast-path approves without SQS enqueue when attestation still matches', async () => {
    const { service, hasura, queue, attestationService } = createSut();

    hasura.executeQuery
      // isCleanupJobOpen -> none open
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      // loadModerationRow
      .mockResolvedValueOnce({
        items_by_pk: {
          id: 'item-1',
          moderation_status: 'ai_reviewing',
          ai_review_version: 2,
        },
      });

    attestationService.evaluateFastPathForItem.mockResolvedValueOnce({
      eligible: true,
      attestation: {
        id: 'att-1',
        business_id: 'biz-1',
        fingerprint: 'fp-1',
        verdict: 'approve',
        reason: 'Matches after cleanup',
        alignment_score: 0.94,
        rubric: {},
        issues: [],
        suggestions: { proposedTitle: null, proposedDescription: null, imageActions: [] },
        prompt_version: 'item-ai-review-v4+unified-v1',
      },
      item: {
        id: 'item-1',
        name: 'Nivea Lotion',
        description: 'Moisturizing',
        price: 3000,
        currency: 'XAF',
        business_id: 'biz-1',
        moderation_status: 'ai_reviewing',
        ai_review_version: 2,
        is_active: false,
        business: { user_id: 'u-1', name: 'Shop' },
        item_images: [],
      },
    });

    hasura.executeMutation
      .mockResolvedValueOnce({ insert_item_ai_reviews_one: { id: 'rev-1' } })
      .mockResolvedValueOnce({ update_item_ai_reviews_by_pk: { id: 'rev-1' } })
      .mockResolvedValueOnce({ update_items: { affected_rows: 1 } });

    await service.resumeReviewAfterCleanup('item-1');

    expect(queue.enqueueItemReview).not.toHaveBeenCalled();
  });

  it('resumeReviewAfterCleanup falls back to SQS enqueue when fast path is not eligible', async () => {
    const { service, hasura, queue, attestationService } = createSut();

    hasura.executeQuery
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({
        items_by_pk: {
          id: 'item-1',
          moderation_status: 'ai_reviewing',
          ai_review_version: 2,
        },
      });

    attestationService.evaluateFastPathForItem.mockResolvedValueOnce({
      eligible: false,
      reason: 'fingerprint_mismatch',
    });

    await service.resumeReviewAfterCleanup('item-1');

    expect(queue.enqueueItemReview).toHaveBeenCalledWith('item-1', 2);
  });

  it('does not approve when another writer already consumed the attestation', async () => {
    const { service, hasura, notifications, attestationService } = createSut();
    attestationService.evaluateFastPathForItem.mockResolvedValueOnce({
      eligible: true,
      attestation: {
        id: 'att-1',
        verdict: 'approve',
        reason: 'Clean photo and copy',
        alignment_score: 0.95,
        rubric: { titleOk: true },
        issues: [],
        suggestions: { proposedTitle: null, proposedDescription: null, imageActions: [] },
        prompt_version: 'item-ai-review-v4+unified-v1',
      },
      item: {
        id: 'item-1',
        name: 'Nivea Lotion',
        description: 'Moisturizing',
        price: 3000,
        currency: 'XAF',
        business_id: 'biz-1',
        moderation_status: 'pending',
        ai_review_version: 0,
        is_active: false,
        business: { user_id: 'u-1', name: 'Shop' },
        item_images: [],
      },
    });
    attestationService.consumeAttestation.mockResolvedValueOnce(false);

    await expect(service.tryFastPathApproval('item-1')).resolves.toBe(false);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(notifications.sendSaleItemApprovedEmail).not.toHaveBeenCalled();
  });

  it('does not send approval side effects when the pending-item patch loses', async () => {
    const {
      service,
      hasura,
      queue,
      notifications,
      merchantLifecycleService,
      attestationService,
    } = createSut();

    attestationService.evaluateFastPathForItem.mockResolvedValueOnce({
      eligible: true,
      attestation: {
        id: 'att-1',
        business_id: 'biz-1',
        fingerprint: 'fp-1',
        verdict: 'approve',
        reason: 'Clean photo and copy',
        alignment_score: 0.95,
        rubric: { titleOk: true },
        issues: [],
        suggestions: {
          proposedTitle: null,
          proposedDescription: null,
          imageActions: [],
        },
        prompt_version: 'item-ai-review-v4+unified-v1',
      },
      item: {
        id: 'item-1',
        name: 'Nivea Lotion',
        description: 'Moisturizing',
        price: 3000,
        currency: 'XAF',
        business_id: 'biz-1',
        moderation_status: 'pending',
        ai_review_version: 0,
        is_active: false,
        business: { user_id: 'u-1', name: 'Shop' },
        item_images: [],
      },
    });

    hasura.executeMutation
      .mockResolvedValueOnce({ insert_item_ai_reviews_one: { id: 'rev-1' } })
      .mockResolvedValueOnce({ update_item_ai_reviews_by_pk: { id: 'rev-1' } })
      .mockResolvedValueOnce({ update_items: { affected_rows: 0 } });

    await expect(service.tryFastPathApproval('item-1')).resolves.toBe(false);
    expect(attestationService.consumeAttestation).toHaveBeenCalledWith('att-1');
    expect(queue.enqueueItemReview).not.toHaveBeenCalled();
    expect(notifications.sendSaleItemApprovedEmail).not.toHaveBeenCalled();
    expect(merchantLifecycleService.recompute).not.toHaveBeenCalled();
  });
});
