import { ItemAiReviewService } from './item-ai-review.service';
import { ItemAiProposalService } from './item-ai-proposal.service';
import { RentalListingAiReviewService } from '../rental-listing-ai-review/rental-listing-ai-review.service';
import { RentalListingAiProposalService } from '../rental-listing-ai-review/rental-listing-ai-proposal.service';
import type { AiReviewModelResult, ItemForAiReview } from './item-ai-review.types';

const cleanImage = {
  id: 'img-1',
  image_url: 'https://cdn.example/img-1.jpg',
  display_order: 0,
  width: 1200,
  height: 1200,
  validation_errors: [],
  validation_warnings: [],
  quality_score: 95,
  is_ai_cleaned: false,
};

function makeItem(overrides: Partial<ItemForAiReview> = {}): ItemForAiReview {
  return {
    id: 'item-1',
    name: 'Nivea Lotion',
    description: 'Moisturizing body lotion 400ml',
    price: 3000,
    currency: 'XAF',
    business_id: 'biz-1',
    moderation_status: 'ai_reviewing',
    ai_review_version: 1,
    is_active: false,
    business: { user_id: 'u-1', name: 'Shop' },
    item_images: [cleanImage],
    ...overrides,
  };
}

function createReviewSut(modelResult: AiReviewModelResult, item = makeItem()) {
  const hasura = {
    executeQuery: jest.fn(async (q: string) => {
      if (q.includes('ItemForAiReview')) return { items_by_pk: item };
      if (q.includes('GetOpenCleanupJobForItem')) return { ai_image_cleanup_jobs: [] };
      return {};
    }),
    executeMutation: jest.fn(async (q: string) => {
      if (q.includes('InsertAiReviewRunning')) {
        return { insert_item_ai_reviews_one: { id: 'rev-1' } };
      }
      if (q.includes('ApplyItemModerationIfAiReviewing')) {
        return { update_items: { affected_rows: 1 } };
      }
      if (q.includes('RejectItemIfAiReviewingWithRecord')) {
        return { update_items: { affected_rows: 1 } };
      }
      return { update_item_ai_reviews_by_pk: { id: 'rev-1' } };
    }),
  };
  const queue = { enqueueItemReview: jest.fn().mockResolvedValue(true) };
  const model = {
    reviewItem: jest.fn().mockResolvedValue({
      result: modelResult,
      modelMeta: { provider: 'openai', model: 'gpt-4o-mini' },
    }),
  };
  const notifications = {
    sendSaleItemApprovedEmail: jest.fn().mockResolvedValue(undefined),
    sendSaleItemRejectedEmail: jest.fn().mockResolvedValue(undefined),
    sendSaleItemAiProposalEmail: jest.fn().mockResolvedValue(undefined),
    sendSaleItemAiProposalPush: jest.fn().mockResolvedValue(undefined),
    notifySuperusersItemAiReviewFailed: jest.fn().mockResolvedValue(undefined),
  };
  const configService = { get: jest.fn().mockReturnValue({ enabled: true }) };
  const activationValidation = {
    assertItemCanActivateAsSystem: jest.fn().mockResolvedValue(undefined),
  };
  const merchantLifecycleService = { recompute: jest.fn().mockResolvedValue(undefined) };
  const collectionAutoAssignService = {
    autoAssignCollectionsIfFit: jest.fn().mockResolvedValue(undefined),
  };
  const itemRejections = {
    noteApproved: jest.fn().mockResolvedValue(undefined),
    prepareRejection: jest.fn().mockResolvedValue({
      rejectionId: 'rej-1',
      variables: { rejectionRecord: {}, auditRow: {} },
    }),
    noteRejected: jest.fn(),
  };
  const repComp = { evaluateForBusinessSafe: jest.fn().mockResolvedValue(undefined) };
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
    notifications,
    activationValidation,
    merchantLifecycleService,
    attestationService,
  };
}

describe('ItemAiReviewService non-blocking suggestions approval', () => {
  it('approves a clean listing with no pending suggestions', async () => {
    const { service, hasura, notifications } = createReviewSut({
      decision: 'approve',
      reason: 'All good',
      issues: [],
      proposedTitle: null,
      proposedDescription: null,
      imageActions: [{ imageId: 'img-1', action: 'keep' }],
      rubric: { appropriate: true, imagesOk: true },
    });

    const out = await service.runReview('item-1', 1);
    expect(out).toEqual({ success: true, skipped: false });

    const completeCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('CompleteAiReview')
    );
    expect(completeCall?.[1]).toEqual(
      expect.objectContaining({
        status: 'approved',
        suggestionResolution: null,
      })
    );
    const modCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('ApplyItemModerationIfAiReviewing')
    );
    expect(modCall?.[1]).toEqual(
      expect.objectContaining({ status: 'approved', isActive: true })
    );
    expect(notifications.sendSaleItemApprovedEmail).toHaveBeenCalledTimes(1);
  });

  it('approves immediately when there are only non-blocking suggestions and preserves them as pending', async () => {
    const { service, hasura, notifications } = createReviewSut({
      decision: 'propose',
      reason: 'Title could include size for clarity',
      issues: [{ field: 'title', code: 'CLARITY', message: 'Add volume to title' }],
      proposedTitle: 'Nivea Body Lotion 400ml',
      proposedDescription: null,
      imageActions: [{ imageId: 'img-1', action: 'keep' }],
      rubric: { appropriate: true, titleOk: false, imagesOk: true },
    });

    const out = await service.runReview('item-1', 1);
    expect(out).toEqual({ success: true, skipped: false });

    const completeCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('CompleteAiReview')
    );
    expect(completeCall?.[1]).toEqual(
      expect.objectContaining({
        status: 'approved',
        proposedTitle: 'Nivea Body Lotion 400ml',
        suggestionResolution: 'pending',
      })
    );
    const modCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('ApplyItemModerationIfAiReviewing')
    );
    expect(modCall?.[1]).toEqual(
      expect.objectContaining({ status: 'approved', isActive: true })
    );
    expect(notifications.sendSaleItemApprovedEmail).toHaveBeenCalledTimes(1);
    expect(notifications.sendSaleItemAiProposalEmail).not.toHaveBeenCalled();
  });

  it('holds in proposal_pending when imageActions contains replace_required (blocking)', async () => {
    const { service, hasura, notifications } = createReviewSut({
      decision: 'propose',
      reason: 'Main photo must be replaced',
      issues: [{ field: 'images', code: 'REPLACE', message: 'Photo unusable' }],
      proposedTitle: 'Nivea Body Lotion 400ml',
      proposedDescription: null,
      imageActions: [{ imageId: 'img-1', action: 'replace_required', note: 'too dark' }],
      rubric: { appropriate: true, imagesOk: false },
    });

    await service.runReview('item-1', 1);

    const completeCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('CompleteAiReview')
    );
    expect(completeCall?.[1]).toEqual(
      expect.objectContaining({ status: 'proposal', suggestionResolution: 'pending' })
    );
    const modCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('ApplyItemModerationIfAiReviewing')
    );
    expect(modCall?.[1]).toEqual(
      expect.objectContaining({ status: 'proposal_pending', isActive: false })
    );
    expect(notifications.sendSaleItemApprovedEmail).not.toHaveBeenCalled();
  });

  it('holds in proposal_pending when rubric.appropriate is false (blocking)', async () => {
    const { service, hasura } = createReviewSut({
      decision: 'propose',
      reason: 'Possible policy concern',
      issues: [{ field: 'description', code: 'POLICY', message: 'Check wording' }],
      proposedTitle: null,
      proposedDescription: 'Safer description',
      imageActions: [{ imageId: 'img-1', action: 'keep' }],
      rubric: { appropriate: false },
    });

    await service.runReview('item-1', 1);

    const modCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('ApplyItemModerationIfAiReviewing')
    );
    expect(modCall?.[1]).toEqual(
      expect.objectContaining({ status: 'proposal_pending', isActive: false })
    );
  });

  it('holds in proposal_pending when deterministic image quality prefilter blocks approval', async () => {
    const lowScoreItem = makeItem({
      item_images: [{ ...cleanImage, quality_score: 75 }],
    });
    const { service, hasura } = createReviewSut(
      {
        decision: 'propose',
        reason: 'Could improve title',
        issues: [],
        proposedTitle: 'Nivea Body Lotion 400ml',
        proposedDescription: null,
        imageActions: [{ imageId: 'img-1', action: 'cleanup' }],
        rubric: { appropriate: true },
      },
      lowScoreItem
    );

    await service.runReview('item-1', 1);

    const modCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('ApplyItemModerationIfAiReviewing')
    );
    expect(modCall?.[1]).toEqual(
      expect.objectContaining({ status: 'proposal_pending', isActive: false })
    );
  });

  it('rejects when model returns decision=reject', async () => {
    const { service, hasura, notifications } = createReviewSut({
      decision: 'reject',
      reason: 'Prohibited item',
      issues: [{ field: 'title', code: 'PROHIBITED', message: 'Not allowed' }],
      proposedTitle: null,
      proposedDescription: null,
      imageActions: [],
      rubric: { appropriate: false },
    });

    await service.runReview('item-1', 1);

    const completeCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('CompleteAiReview')
    );
    expect(completeCall?.[1]).toEqual(
      expect.objectContaining({ status: 'rejected', suggestionResolution: null })
    );
    expect(notifications.sendSaleItemRejectedEmail).toHaveBeenCalledTimes(1);
    expect(notifications.sendSaleItemApprovedEmail).not.toHaveBeenCalled();
  });

  it('fast-path approves with unresolved non-blocking suggestions preserved as pending', async () => {
    const { service, hasura, attestationService } = createReviewSut({
      decision: 'approve',
      reason: 'unused',
      issues: [],
      proposedTitle: null,
      proposedDescription: null,
      imageActions: [],
    });

    attestationService.evaluateFastPathForItem.mockResolvedValueOnce({
      eligible: true,
      attestation: {
        id: 'att-1',
        business_id: 'biz-1',
        fingerprint: 'fp-1',
        verdict: 'propose',
        reason: 'Optional title improvement',
        alignment_score: 0.92,
        rubric: { appropriate: true },
        issues: [],
        suggestions: {
          proposedTitle: 'Nivea Body Lotion 400ml',
          proposedDescription: 'Already applied description',
          imageActions: [],
        },
        suggestion_decisions: {
          description: { status: 'applied', decidedAt: '2026-12-28T10:00:00Z' },
        },
        prompt_version: 'item-ai-review-v5+unified-v1',
      },
      item: makeItem({ moderation_status: 'pending' }),
    });

    hasura.executeMutation
      .mockResolvedValueOnce({ insert_item_ai_reviews_one: { id: 'rev-fp' } })
      .mockResolvedValueOnce({ update_item_ai_reviews_by_pk: { id: 'rev-fp' } })
      .mockResolvedValueOnce({ update_items: { affected_rows: 1 } });

    const approved = await service.tryFastPathApproval('item-1');
    expect(approved).toBe(true);

    const completeCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('CompleteAiReview')
    );
    expect(completeCall?.[1]).toEqual(
      expect.objectContaining({
        status: 'approved',
        proposedTitle: 'Nivea Body Lotion 400ml',
        proposedDescription: null,
        suggestionResolution: 'pending',
      })
    );
  });
});

describe('ItemAiProposalService on already-approved items with pending suggestions', () => {
  function buildProposalSut(itemOverrides: Record<string, unknown> = {}, reviewOverrides: Record<string, unknown> = {}) {
    const mutations: Array<{ q: string; vars: any }> = [];
    const hasuraSystem = {
      executeQuery: jest.fn().mockResolvedValue({
        items_by_pk: {
          id: 'item-1',
          business_id: 'biz-1',
          moderation_status: 'approved',
          is_active: true,
          name: 'Nivea Lotion',
          description: 'Moisturizing',
          price: 3000,
          ...itemOverrides,
        },
        item_ai_reviews: [
          {
            id: 'rev-1',
            item_id: 'item-1',
            status: 'approved',
            suggestion_resolution: 'pending',
            proposed_title: 'Nivea Body Lotion 400ml',
            proposed_description: 'Deep moisturizing body lotion 400ml',
            rubric: { appropriate: true },
            raw_model_response: { issues: [] },
            ...reviewOverrides,
          },
        ],
      }),
      executeMutation: jest.fn(async (q: string, vars: any) => {
        mutations.push({ q, vars });
        return {};
      }),
    };
    const hasuraUser = {
      getUser: jest.fn().mockResolvedValue({
        id: 'u-1',
        user_type_id: 'business',
        active_persona: 'business',
        business: { id: 'biz-1' },
      }),
    };
    const reviewService = { requestReview: jest.fn().mockResolvedValue(undefined) };
    const activationValidation = {
      assertItemCanActivateAsSystem: jest.fn().mockResolvedValue(undefined),
    };
    const merchantLifecycleService = { recompute: jest.fn().mockResolvedValue(undefined) };

    const service = new ItemAiProposalService(
      hasuraSystem as any,
      hasuraUser as any,
      reviewService as any,
      activationValidation as any,
      merchantLifecycleService as any
    );

    return { service, mutations, reviewService, activationValidation };
  }

  it('returns pending suggestions for an already-approved item via getProposal', async () => {
    const { service } = buildProposalSut();
    const res = await service.getProposal('item-1');
    expect(res.proposal).toEqual(
      expect.objectContaining({
        id: 'rev-1',
        proposed_title: 'Nivea Body Lotion 400ml',
        suggestion_resolution: 'pending',
      })
    );
  });

  it('hides legacy historical proposal rows on approved items when suggestion_resolution is null', async () => {
    const { service } = buildProposalSut(
      { moderation_status: 'approved' },
      { status: 'proposal', suggestion_resolution: null }
    );
    const res = await service.getProposal('item-1');
    expect(res.proposal).toBeNull();
  });

  it('applies accepted suggestions on an already-approved item without un-approving it', async () => {
    const { service, mutations } = buildProposalSut();
    const res = await service.acceptProposal('item-1', {
      applyTitle: true,
      applyDescription: false,
    });
    expect(res).toEqual({ success: true });
    expect(mutations.some((m) => m.q.includes('UpdateItemCopy'))).toBe(true);
    expect(mutations.some((m) => m.q.includes('ApplyItemModeration'))).toBe(false);
    const resolveCall = mutations.find((m) =>
      m.q.includes('ResolveAiReviewSuggestions')
    );
    expect(resolveCall?.vars).toEqual(
      expect.objectContaining({ id: 'rev-1', resolution: 'accepted' })
    );
  });

  it('dismisses suggestions on an already-approved item without resetting to pending or re-running review', async () => {
    const { service, mutations, reviewService } = buildProposalSut();
    const res = await service.declineProposal('item-1');
    expect(res).toEqual({ success: true });
    expect(mutations.some((m) => m.q.includes('ResetItemPending'))).toBe(false);
    expect(reviewService.requestReview).not.toHaveBeenCalled();
    const resolveCall = mutations.find((m) =>
      m.q.includes('ResolveAiReviewSuggestions')
    );
    expect(resolveCall?.vars).toEqual(
      expect.objectContaining({ id: 'rev-1', resolution: 'dismissed' })
    );
  });
});

describe('RentalListingAiReviewService & RentalListingAiProposalService non-blocking parity', () => {
  it('approves rental listing with non-blocking suggestions and allows dismissing without un-approving', async () => {
    const hasura = {
      executeQuery: jest.fn(async (q: string) => {
        if (q.includes('ListingForAiReview')) {
          return {
            rental_location_listings_by_pk: {
              id: 'list-1',
              moderation_status: 'ai_reviewing',
              ai_review_version: 1,
              base_price_per_day: 25000,
              rental_item: {
                id: 'ri-1',
                name: 'Toyota Corolla',
                description: 'Clean sedan',
                business_id: 'biz-1',
                business: { user_id: 'u-1', name: 'Rentals' },
                rental_item_images: [cleanImage],
              },
            },
          };
        }
        return { ai_image_cleanup_results: [] };
      }),
      executeMutation: jest.fn(async (q: string) => {
        if (q.includes('InsertAiReviewRunning')) {
          return { insert_rental_listing_ai_reviews_one: { id: 'rrev-1' } };
        }
        if (q.includes('ApplyListingModerationIfAiReviewing')) {
          return { update_rental_location_listings: { affected_rows: 1 } };
        }
        return { update_rental_listing_ai_reviews_by_pk: { id: 'rrev-1' } };
      }),
    };
    const model = {
      reviewListing: jest.fn().mockResolvedValue({
        result: {
          decision: 'propose',
          reason: 'Add transmission type to title',
          issues: [{ field: 'title', code: 'CLARITY', message: 'Add year' }],
          proposedTitle: 'Toyota Corolla Automatic Sedan',
          proposedDescription: null,
          imageActions: [{ imageId: 'img-1', action: 'keep' }],
          rubric: { appropriate: true },
        },
        modelMeta: { provider: 'openai' },
      }),
    };
    const notifications = {
      sendRentalListingApprovedEmail: jest.fn().mockResolvedValue(undefined),
      sendRentalListingAiProposalEmail: jest.fn().mockResolvedValue(undefined),
      sendRentalListingAiProposalPush: jest.fn().mockResolvedValue(undefined),
    };
    const reviewSvc = new RentalListingAiReviewService(
      hasura as any,
      { enqueueListingReview: jest.fn() } as any,
      model as any,
      notifications as any,
      { get: jest.fn().mockReturnValue({ enabled: true }) } as any,
      { recompute: jest.fn().mockResolvedValue(undefined) } as any
    );

    const out = await reviewSvc.runReview('list-1', 1);
    expect(out).toEqual({ success: true, skipped: false });
    const completeCall = hasura.executeMutation.mock.calls.find(([q]) =>
      String(q).includes('CompleteAiReview')
    );
    expect(completeCall?.[1]).toEqual(
      expect.objectContaining({ status: 'approved', suggestionResolution: 'pending' })
    );

    // Dismissing on an already-approved rental listing keeps it approved
    const propMutations: Array<{ q: string; vars: any }> = [];
    const propSvc = new RentalListingAiProposalService(
      {
        executeQuery: jest.fn().mockResolvedValue({
          rental_location_listings_by_pk: {
            id: 'list-1',
            moderation_status: 'approved',
            rental_item: { id: 'ri-1', business_id: 'biz-1' },
          },
          rental_listing_ai_reviews: [
            {
              id: 'rrev-1',
              status: 'approved',
              suggestion_resolution: 'pending',
              proposed_title: 'Toyota Corolla Automatic Sedan',
            },
          ],
        }),
        executeMutation: jest.fn(async (q: string, vars: any) => {
          propMutations.push({ q, vars });
          return {};
        }),
      } as any,
      {
        getUser: jest.fn().mockResolvedValue({
          id: 'u-1',
          user_type_id: 'business',
          active_persona: 'business',
          business: { id: 'biz-1' },
        }),
      } as any,
      { requestReview: jest.fn() } as any,
      { recompute: jest.fn() } as any
    );

    await propSvc.declineProposal('list-1');
    expect(propMutations.some((m) => m.q.includes('ResetListingPending'))).toBe(false);
    expect(
      propMutations.find((m) => m.q.includes('ResolveRentalAiReviewSuggestions'))?.vars
    ).toEqual(expect.objectContaining({ id: 'rrev-1', resolution: 'dismissed' }));
  });
});
