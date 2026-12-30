import axios from 'axios';
import { ItemAiListingAttestationService } from './item-ai-listing-attestation.service';
import { computeListingAttestationFingerprint } from './item-ai-listing-attestation.util';
import * as AQ from './item-ai-listing-attestation.queries';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('ItemAiListingAttestationService', () => {
  const businessId = 'biz-1';
  const itemId = 'item-1';
  const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const baseSnapshot = {
    title: 'Nivea Body Lotion 400ml',
    description: 'Rich moisturizing body lotion for dry skin.',
    categoryName: 'Beauty',
    subCategoryName: 'Skincare',
    brandName: 'Nivea',
    isUsed: false,
    dimensions: '400ml',
    photoLineage: ['img-1:uploads/orig-1.jpg'],
  };

  const baseFingerprint = computeListingAttestationFingerprint(baseSnapshot);

  const makeAttestation = (overrides: Record<string, unknown> = {}) => ({
    id: 'att-1',
    item_id: itemId,
    business_id: businessId,
    fingerprint: baseFingerprint,
    verdict: 'approve' as const,
    reason: 'Aligned and marketplace ready',
    alignment_score: 0.96,
    rubric: { titleOk: true, descriptionOk: true, imagesOk: true, appropriate: true },
    issues: [],
    suggestions: {
      proposedTitle: null,
      proposedDescription: null,
      imageActions: [],
    },
    suggestion_decisions: {},
    confidence: {
      name: 'high',
      description: 'high',
      categoryName: 'high',
      subCategoryName: 'high',
      brandName: 'high',
      price: 'low',
    },
    vetted_snapshot: baseSnapshot,
    prompt_version: 'item-ai-review-v4+unified-v1',
    expires_at: futureIso,
    used_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  });

  const makeFastPathItem = (overrides: Record<string, unknown> = {}) => ({
    id: itemId,
    name: 'Nivea Body Lotion 400ml',
    description: 'Rich moisturizing body lotion for dry skin.',
    price: 4500,
    currency: 'XAF',
    business_id: businessId,
    moderation_status: 'pending',
    ai_review_version: 0,
    is_active: false,
    is_used: false,
    dimensions: '400ml',
    item_sub_category: {
      id: 10,
      name: 'Skincare',
      item_category: { id: 2, name: 'Beauty' },
    },
    brand: { id: 5, name: 'Nivea' },
    business: { user_id: 'user-1', name: 'Test Shop' },
    item_images: [
      {
        id: 'img-1',
        image_url: 'https://cdn.example/orig-1.jpg',
        display_order: 0,
        s3_key: 'uploads/orig-1.jpg',
        original_s3_key: null,
        content_hash: 'hash-1',
        width: 1024,
        height: 1024,
        validation_errors: [],
        validation_warnings: [],
        quality_score: 92,
        is_ai_cleaned: false,
      },
    ],
    ...overrides,
  });

  const createSut = () => {
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };
    const activationValidation = {
      assertItemCanActivateAsSystem: jest.fn().mockResolvedValue(undefined),
    };
    const imageLoader = {
      loadFromBuffer: jest.fn().mockResolvedValue({
        buffer: Buffer.from('png'),
        width: 1024,
        height: 1024,
        format: 'png',
        mimeType: 'image/png',
        clientIndex: 0,
      }),
    };
    const rekognitionModeration = {
      analyzeBatch: jest
        .fn()
        .mockResolvedValue([{ clientIndex: 0, safe: true, categories: [] }]),
    };

    mockedAxios.get.mockResolvedValue({
      status: 200,
      data: Buffer.from('fake-jpeg'),
      headers: { 'content-type': 'image/jpeg' },
    } as any);

    const service = new ItemAiListingAttestationService(
      hasura as any,
      activationValidation as any,
      imageLoader as any,
      rekognitionModeration as any
    );

    return {
      service,
      hasura,
      activationValidation,
      imageLoader,
      rekognitionModeration,
    };
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('approves fast-path when attestation matches, cleanup is closed, and server Rekognition passes', async () => {
    const { service, hasura, rekognitionModeration } = createSut();
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({ items_by_pk: makeFastPathItem() })
      .mockResolvedValueOnce({ items_by_pk: makeFastPathItem() });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res.eligible).toBe(true);
    expect(rekognitionModeration.analyzeBatch).toHaveBeenCalledTimes(1);
    expect(rekognitionModeration.analyzeBatch).toHaveBeenCalledWith(
      expect.any(Array),
      { failClosed: true }
    );
  });

  it('stays eligible after accepting AI photo cleanup on the same photo (Decision 6)', async () => {
    const { service, hasura } = createSut();
    const cleanedItem = makeFastPathItem({
      item_images: [
        {
          id: 'img-1',
          image_url: 'https://cdn.example/cleaned-1.jpg',
          display_order: 0,
          s3_key: 'cleaned/enhanced-1.jpg',
          original_s3_key: 'uploads/orig-1.jpg',
          content_hash: 'hash-1',
          width: 1024,
          height: 1024,
          validation_errors: [],
          validation_warnings: [],
          quality_score: 95,
          is_ai_cleaned: true,
        },
      ],
    });
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({ items_by_pk: cleanedItem })
      .mockResolvedValueOnce({ items_by_pk: cleanedItem });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res.eligible).toBe(true);
  });

  it('falls back to review when an AI cleanup job is still open', async () => {
    const { service, hasura } = createSut();
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({
        ai_image_cleanup_jobs: [{ id: 'job-1', status: 'ready_for_review' }],
      });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res).toEqual({ eligible: false, reason: 'cleanup_job_open' });
  });

  it('falls back to review when title was edited by hand', async () => {
    const { service, hasura } = createSut();
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({
        items_by_pk: makeFastPathItem({ name: 'Different Product Name' }),
      });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res).toEqual({ eligible: false, reason: 'fingerprint_mismatch' });
  });

  it('falls back to review when server-side Rekognition flags an image (Decision 1)', async () => {
    const { service, hasura, rekognitionModeration } = createSut();
    rekognitionModeration.analyzeBatch.mockResolvedValueOnce([
      { clientIndex: 0, safe: false, categories: ['Explicit'] },
    ]);
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({ items_by_pk: makeFastPathItem() });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res).toEqual({
      eligible: false,
      reason: 'server_rekognition_flagged',
    });
  });

  it('falls back to review when title is edited during the Rekognition window', async () => {
    const { service, hasura } = createSut();
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({ items_by_pk: makeFastPathItem() })
      .mockResolvedValueOnce({
        items_by_pk: makeFastPathItem({ name: 'Prohibited Product Name' }),
      });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res).toEqual({ eligible: false, reason: 'fingerprint_mismatch' });
  });

  it('falls back to review when Rekognition throws (fail-closed)', async () => {
    const { service, hasura, rekognitionModeration } = createSut();
    rekognitionModeration.analyzeBatch.mockRejectedValueOnce(
      new Error('ThrottlingException')
    );
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({ items_by_pk: makeFastPathItem() });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res).toEqual({
      eligible: false,
      reason: 'server_image_recheck_failed',
    });
  });

  it('falls back to review when the listing image cannot be fetched', async () => {
    const { service, hasura, rekognitionModeration } = createSut();
    mockedAxios.get.mockRejectedValueOnce(new Error('timeout of 8000ms exceeded'));
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({ items_by_pk: makeFastPathItem() });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res).toEqual({
      eligible: false,
      reason: 'server_image_recheck_failed',
    });
    expect(rekognitionModeration.analyzeBatch).not.toHaveBeenCalled();
  });

  it('falls back to review when a non-cleaned image is below 600px', async () => {
    const { service, hasura, imageLoader, rekognitionModeration } = createSut();
    imageLoader.loadFromBuffer.mockResolvedValueOnce({
      buffer: Buffer.from('png'),
      width: 599,
      height: 800,
      format: 'png',
      mimeType: 'image/png',
      clientIndex: 0,
    });
    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({ items_by_pk: makeFastPathItem() });

    const res = await service.evaluateFastPathForItem(itemId);
    expect(res).toEqual({
      eligible: false,
      reason: 'server_image_recheck_failed',
    });
    expect(rekognitionModeration.analyzeBatch).not.toHaveBeenCalled();
  });

  it('applies a server-stored title suggestion and updates the vetted fingerprint', async () => {
    const { service, hasura } = createSut();
    const att = makeAttestation({
      verdict: 'propose',
      suggestions: {
        proposedTitle: 'Nivea Body Lotion 400ml Dry Skin',
        proposedDescription: null,
        imageActions: [],
      },
    });
    const updatedAtt = makeAttestation({
      verdict: 'propose',
      suggestions: att.suggestions,
      suggestion_decisions: {
        title: {
          status: 'applied',
          value: 'Nivea Body Lotion 400ml Dry Skin',
          decidedAt: '2026-12-25T16:00:00.000Z',
        },
      },
    });

    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: { id: itemId, business_id: businessId, moderation_status: 'draft', name: 'Old', description: '' },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [att] })
      // getDraftSuggestions reload:
      .mockResolvedValueOnce({
        items_by_pk: { id: itemId, business_id: businessId, moderation_status: 'draft', name: 'Nivea Body Lotion 400ml Dry Skin', description: '' },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [updatedAtt] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] });

    hasura.executeMutation
      .mockResolvedValueOnce({ update_items: { affected_rows: 1 } })
      .mockResolvedValueOnce({ update_item_ai_listing_attestations_by_pk: { id: 'att-1' } });

    const view = await service.applyDraftSuggestion(businessId, itemId, 'title');

    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('UpdateDraftItemFields'),
      expect.objectContaining({
        changes: { name: 'Nivea Body Lotion 400ml Dry Skin' },
      })
    );
    const expectedNewFp = computeListingAttestationFingerprint({
      ...baseSnapshot,
      title: 'Nivea Body Lotion 400ml Dry Skin',
    });
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('UpdateAttestationDecisions'),
      expect.objectContaining({
        fingerprint: expectedNewFp,
      })
    );
    expect(view.suggestionDecisions.title?.status).toBe('applied');
  });

  it('dismisses a suggestion on the draft and returns ready cleaned photos', async () => {
    const { service, hasura } = createSut();
    const att = makeAttestation({
      verdict: 'propose',
      suggestions: {
        proposedTitle: 'Nivea Lotion',
        proposedDescription: null,
        imageActions: [],
      },
    });
    const dismissedAtt = makeAttestation({
      ...att,
      suggestion_decisions: {
        title: { status: 'dismissed', decidedAt: '2026-12-25T16:00:00.000Z' },
      },
    });

    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: { id: itemId, business_id: businessId, moderation_status: 'draft', name: 'Nivea', description: '' },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [att] })
      .mockResolvedValueOnce({
        items_by_pk: { id: itemId, business_id: businessId, moderation_status: 'draft', name: 'Nivea', description: '' },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [dismissedAtt] })
      .mockResolvedValueOnce({
        ai_image_cleanup_jobs: [
          {
            id: 'job-1',
            status: 'ready_for_review',
            results: [
              {
                id: 'res-1',
                business_image_id: 'img-1',
                original_image_url: 'https://cdn.example/orig.jpg',
                cleaned_image_url: 'https://cdn.example/cleaned.jpg',
                confidence_tier: 'high',
                status: 'ready',
              },
            ],
          },
        ],
      });

    hasura.executeMutation.mockResolvedValueOnce({
      update_item_ai_listing_attestations_by_pk: { id: 'att-1' },
    });

    const view = await service.dismissDraftSuggestion(businessId, itemId, {
      field: 'title',
    });
    expect(view.suggestionDecisions.title?.status).toBe('dismissed');
    expect(view.openCleanupJobStatus).toBe('ready_for_review');
    expect(view.readyCleanedPhotos).toHaveLength(1);
    expect(view.readyCleanedPhotos[0].cleanedImageUrl).toBe(
      'https://cdn.example/cleaned.jpg'
    );
  });

  it('reads ready cleaned photos through business_image_id and maps it to itemImageId (NODE-NESTJS-54)', async () => {
    const { service, hasura } = createSut();
    expect(AQ.GET_DRAFT_CLEANUP_STATE).toContain('business_image_id');
    expect(AQ.GET_DRAFT_CLEANUP_STATE).not.toMatch(/\bitem_image_id\b/);

    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: { id: itemId, business_id: businessId, moderation_status: 'draft', name: 'Nivea', description: '' },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [] })
      .mockResolvedValueOnce({
        ai_image_cleanup_jobs: [
          {
            id: 'job-1',
            status: 'ready_for_review',
            results: [
              {
                id: 'res-1',
                business_image_id: 'img-1',
                original_image_url: 'https://cdn.example/orig.jpg',
                cleaned_image_url: 'https://cdn.example/cleaned.jpg',
                confidence_tier: 'high',
                status: 'ready',
              },
            ],
          },
        ],
      });

    const view = await service.getDraftSuggestions(businessId, itemId);
    expect(view.readyCleanedPhotos).toEqual([
      {
        jobId: 'job-1',
        resultId: 'res-1',
        itemImageId: 'img-1',
        originalImageUrl: 'https://cdn.example/orig.jpg',
        cleanedImageUrl: 'https://cdn.example/cleaned.jpg',
        confidenceTier: 'high',
        status: 'ready',
      },
    ]);
  });

  it('drops the AI note on replace_required photos so clients show fixed copy', async () => {
    const { service, hasura } = createSut();
    const att = makeAttestation({
      verdict: 'propose',
      suggestions: {
        proposedTitle: null,
        proposedDescription: null,
        imageActions: [
          { imageId: 'img-1', action: 'replace_required', note: 'Better image with price and weight visible.' },
          { imageId: 'img-2', action: 'cleanup', note: 'Busy background' },
        ],
      },
    });
    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: { id: itemId, business_id: businessId, moderation_status: 'draft', name: 'LARQ Bottle', description: 'Bottle' },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [att] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] });

    const view = await service.getDraftSuggestions(businessId, itemId);
    expect(view.suggestions.imageActions).toEqual([
      { imageId: 'img-1', action: 'replace_required' },
      { imageId: 'img-2', action: 'cleanup', note: 'Busy background' },
    ]);
    // The stored attestation is not modified.
    expect(att.suggestions.imageActions[0].note).toBe('Better image with price and weight visible.');
  });

  it('returns seller photo quality for an owned draft and never leaks another business', async () => {
    const { service, hasura } = createSut();
    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: { id: itemId, business_id: businessId, moderation_status: 'draft', name: 'Nivea', description: '' },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] });
    hasura.executeMutation.mockImplementation(async (_q: string, vars: { args?: { op?: string } }) => {
      if (vars?.args?.op === 'seller_view') {
        return {
          catalog_photo_queue: [{
            result: {
              rows: [{
                id: 'img-1',
                url: 'https://cdn.example/orig-1.jpg',
                status: 'scored',
                score: 40,
                blur_variance: 20,
                brightness: 120,
                width: 900,
                height: 900,
                washed_out: false,
                ai_content_score: 30,
                ai_issues: { issues: ['screenshot'], reason: 'Add the price on the photo' },
              }],
            },
          }],
        };
      }
      return { catalog_photo_queue: [{ result: { recorded: 0 } }] };
    });

    const view = await service.getDraftSuggestions(businessId, itemId);
    expect(view.photoQuality).toEqual([
      expect.objectContaining({
        imageId: 'img-1',
        isMain: true,
        status: 'scored',
        issues: ['blurry'],
        aiIssues: ['screenshot'],
      }),
    ]);
    expect(JSON.stringify(view.photoQuality)).not.toContain('price');
    expect(JSON.stringify(view.photoQuality)).not.toContain('reason');
  });

  it('hides stored draft title/description suggestions identical to the current draft copy', async () => {
    const { service, hasura } = createSut();
    const att = makeAttestation({
      verdict: 'propose',
      suggestions: {
        proposedTitle: 'nivea  lotion ',
        proposedDescription: 'Soft skin',
        imageActions: [],
      },
    });
    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: { id: itemId, business_id: businessId, moderation_status: 'draft', name: 'Nivea Lotion', description: 'Soft skin' },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [att] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] });

    const view = await service.getDraftSuggestions(businessId, itemId);
    expect(view.suggestions.proposedTitle).toBeNull();
    expect(view.suggestions.proposedDescription).toBeNull();
  });

  async function expectHttp(
    promise: Promise<unknown>,
    status: number,
    error?: string
  ) {
    try {
      await promise;
      fail('expected HttpException');
    } catch (caught: any) {
      expect(caught.getStatus()).toBe(status);
      if (error) {
        expect(caught.getResponse()).toMatchObject({ error });
      }
    }
  }

  it('returns 404 when another business reads or applies draft suggestions', async () => {
    const { service, hasura } = createSut();
    hasura.executeQuery.mockResolvedValue({
      items_by_pk: {
        id: itemId,
        business_id: 'biz-other',
        moderation_status: 'draft',
        name: 'Nivea',
        description: '',
      },
    });

    await expectHttp(service.getDraftSuggestions(businessId, itemId), 404, 'Item not found');
    await expectHttp(
      service.applyDraftSuggestion(businessId, itemId, 'title'),
      404,
      'Item not found'
    );
    expect(
      hasura.executeMutation.mock.calls.filter(
        ([q]: [string]) => !String(q).includes('catalog_photo_queue')
      )
    ).toHaveLength(0);
  });

  it('refuses to apply or dismiss suggestions after the item leaves draft', async () => {
    const { service, hasura } = createSut();
    hasura.executeQuery.mockResolvedValue({
      items_by_pk: {
        id: itemId,
        business_id: businessId,
        moderation_status: 'pending',
        name: 'Nivea',
        description: '',
      },
    });

    await expectHttp(
      service.applyDraftSuggestion(businessId, itemId, 'title'),
      400,
      'ITEM_NOT_DRAFT'
    );
    await expectHttp(
      service.dismissDraftSuggestion(businessId, itemId, { field: 'title' }),
      400,
      'ITEM_NOT_DRAFT'
    );
    expect(
      hasura.executeMutation.mock.calls.filter(
        ([q]: [string]) => !String(q).includes('catalog_photo_queue')
      )
    ).toHaveLength(0);
  });

  it('hides expired or used attestations on read and returns 410 on apply', async () => {
    const { service, hasura } = createSut();
    const expired = makeAttestation({
      expires_at: new Date(Date.now() - 60_000).toISOString(),
      suggestions: {
        proposedTitle: 'Better title',
        proposedDescription: null,
        imageActions: [],
      },
    });
    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: {
          id: itemId,
          business_id: businessId,
          moderation_status: 'draft',
          name: 'Nivea',
          description: '',
        },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [expired] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] });

    const view = await service.getDraftSuggestions(businessId, itemId);
    expect(view.attestationId).toBeNull();
    expect(view.suggestions.proposedTitle).toBeNull();

    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: {
          id: itemId,
          business_id: businessId,
          moderation_status: 'draft',
          name: 'Nivea',
          description: '',
        },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [expired] });

    await expectHttp(
      service.applyDraftSuggestion(businessId, itemId, 'title'),
      410,
      'ATTESTATION_EXPIRED'
    );
    expect(
      hasura.executeMutation.mock.calls.filter(
        ([q]: [string]) => !String(q).includes('catalog_photo_queue')
      )
    ).toHaveLength(0);
  });

  it('does not apply a blank stored suggestion or a lost draft update', async () => {
    const { service, hasura } = createSut();
    const blank = makeAttestation({
      verdict: 'propose',
      suggestions: {
        proposedTitle: '   ',
        proposedDescription: null,
        imageActions: [],
      },
    });
    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: {
          id: itemId,
          business_id: businessId,
          moderation_status: 'draft',
          name: 'Nivea',
          description: '',
        },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [blank] });

    await expectHttp(
      service.applyDraftSuggestion(businessId, itemId, 'title'),
      400,
      'SUGGESTION_NOT_AVAILABLE'
    );

    const ready = makeAttestation({
      verdict: 'propose',
      suggestions: {
        proposedTitle: 'Better title',
        proposedDescription: null,
        imageActions: [],
      },
    });
    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: {
          id: itemId,
          business_id: businessId,
          moderation_status: 'draft',
          name: 'Nivea',
          description: '',
        },
      })
      .mockResolvedValueOnce({ item_ai_listing_attestations: [ready] });
    hasura.executeMutation.mockResolvedValueOnce({
      update_items: { affected_rows: 0 },
    });

    await expectHttp(
      service.applyDraftSuggestion(businessId, itemId, 'title'),
      409,
      'Draft item could not be updated'
    );
    expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
  });

  it('requires imageId when dismissing an image suggestion', async () => {
    const { service, hasura } = createSut();
    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: {
          id: itemId,
          business_id: businessId,
          moderation_status: 'draft',
          name: 'Nivea',
          description: '',
        },
      })
      .mockResolvedValueOnce({
        item_ai_listing_attestations: [makeAttestation()],
      });

    await expectHttp(
      service.dismissDraftSuggestion(businessId, itemId, { field: 'image' }),
      400
    );
    expect(
      hasura.executeMutation.mock.calls.filter(
        ([q]: [string]) => !String(q).includes('catalog_photo_queue')
      )
    ).toHaveLength(0);
  });

  it('fails closed on used, expired, low-confidence, and mismatched fast-path attestations', async () => {
    const { service, hasura } = createSut();

    hasura.executeQuery.mockResolvedValueOnce({
      item_ai_listing_attestations: [makeAttestation({ used_at: new Date().toISOString() })],
    });
    await expect(service.evaluateFastPathForItem(itemId)).resolves.toEqual({
      eligible: false,
      reason: 'attestation_already_used',
    });

    hasura.executeQuery.mockResolvedValueOnce({
      item_ai_listing_attestations: [
        makeAttestation({ expires_at: new Date(Date.now() - 1000).toISOString() }),
      ],
    });
    await expect(service.evaluateFastPathForItem(itemId)).resolves.toEqual({
      eligible: false,
      reason: 'attestation_expired',
    });

    hasura.executeQuery.mockResolvedValueOnce({
      item_ai_listing_attestations: [
        makeAttestation({
          confidence: {
            name: 'medium',
            description: 'high',
            categoryName: 'high',
          },
        }),
      ],
    });
    await expect(service.evaluateFastPathForItem(itemId)).resolves.toEqual({
      eligible: false,
      reason: 'low_key_field_confidence',
    });

    hasura.executeQuery
      .mockResolvedValueOnce({ item_ai_listing_attestations: [makeAttestation()] })
      .mockResolvedValueOnce({ ai_image_cleanup_jobs: [] })
      .mockResolvedValueOnce({
        items_by_pk: makeFastPathItem({ business_id: 'biz-other' }),
      });
    await expect(service.evaluateFastPathForItem(itemId)).resolves.toEqual({
      eligible: false,
      reason: 'business_mismatch',
    });
  });

  it('consumes an attestation only when the unused-row update wins', async () => {
    const { service, hasura } = createSut();
    hasura.executeMutation.mockResolvedValueOnce({
      update_item_ai_listing_attestations: { affected_rows: 0 },
    });
    await expect(service.consumeAttestation('att-1')).resolves.toBe(false);

    hasura.executeMutation.mockResolvedValueOnce({
      update_item_ai_listing_attestations: { affected_rows: 1 },
    });
    await expect(service.consumeAttestation('att-1')).resolves.toBe(true);
  });
});
