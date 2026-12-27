jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../item-ai-review/item-ai-review.service', () => ({
  ItemAiReviewService: class ItemAiReviewService {},
}));
jest.mock('../rental-listing-ai-review/rental-listing-ai-review.service', () => ({
  RentalListingAiReviewService: class RentalListingAiReviewService {},
}));
jest.mock('../ai/ai.service', () => ({
  AiService: class AiService {},
}));
jest.mock('./rembg-cleanup.service', () => ({
  RembgCleanupService: class RembgCleanupService {},
}));
jest.mock('../business-tokens/business-tokens.service', () => ({
  BusinessTokensService: class BusinessTokensService {},
}));

import { HttpStatus } from '@nestjs/common';
import { AiImageCleanupService } from './ai-image-cleanup.service';

describe('AiImageCleanupService blocks URL-imported images before reserving tokens', () => {
  function createHarness() {
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };
    const hasuraUser = {
      getUser: jest.fn().mockResolvedValue({
        id: 'user-1',
        user_type_id: 'business',
        active_persona: 'business',
        business: { id: 'biz-1' },
      }),
    };
    const tokens = {
      getBalance: jest.fn().mockResolvedValue(20),
      tryReserveTokens: jest.fn(),
      refundTokens: jest.fn(),
      recordCleanupUsage: jest.fn(),
    };
    const service = new AiImageCleanupService(
      hasura as any,
      hasuraUser as any,
      tokens as any,
      {} as any,
      {} as any,
      { registerLocalHandler: jest.fn(), enqueueJob: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { getClientFlags: jest.fn().mockResolvedValue({ ai_background_removal_enabled: true }) } as any
    );
    return { service, hasura, tokens };
  }

  it('rejects requestLibraryImageCleanup when is_url_imported is true without reserving tokens', async () => {
    const { service, hasura, tokens } = createHarness();
    hasura.executeQuery.mockResolvedValueOnce({
      item_images_by_pk: {
        id: 'img-url-1',
        business_id: 'biz-1',
        item_id: 'item-url-1',
        image_url: 'https://s3.example/img.jpg',
        is_url_imported: true,
        is_ai_cleaned: false,
        active_version: 'original',
      },
    });

    await expect(service.requestLibraryImageCleanup('img-url-1')).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: expect.objectContaining({ code: 'AI_CLEANUP_DISABLED_FOR_URL_IMPORT' }),
    });
    expect(tokens.tryReserveTokens).not.toHaveBeenCalled();
  });

  it('rejects requestCleanup when item has URL import provenance without reserving tokens', async () => {
    const { service, hasura, tokens } = createHarness();
    hasura.executeQuery
      .mockResolvedValueOnce({
        items_by_pk: { id: 'item-url-1', business_id: 'biz-1' },
        item_images: [
          {
            id: 'img-url-1',
            business_id: 'biz-1',
            item_id: 'item-url-1',
            image_url: 'https://s3.example/img.jpg',
            is_url_imported: false,
            is_ai_cleaned: false,
            active_version: 'original',
          },
        ],
      })
      .mockResolvedValueOnce({
        item_url_imports: [{ id: 'prov-1' }],
      });

    await expect(service.requestCleanup('item-url-1')).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: expect.objectContaining({ code: 'AI_CLEANUP_DISABLED_FOR_URL_IMPORT' }),
    });
    expect(tokens.tryReserveTokens).not.toHaveBeenCalled();
  });

  it('rejects requestVariantCleanup when parent item is URL-imported without reserving tokens', async () => {
    const { service, hasura, tokens } = createHarness();
    hasura.executeQuery
      .mockResolvedValueOnce({
        item_variants_by_pk: {
          id: 'var-1',
          item_id: 'item-url-1',
          item: { id: 'item-url-1', business_id: 'biz-1' },
        },
        item_variant_images: [],
      })
      .mockResolvedValueOnce({
        item_url_imports: [{ id: 'prov-1' }],
      });

    await expect(service.requestVariantCleanup('var-1')).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: expect.objectContaining({ code: 'AI_CLEANUP_DISABLED_FOR_URL_IMPORT' }),
    });
    expect(tokens.tryReserveTokens).not.toHaveBeenCalled();
  });

  it('rejects retryResult for URL-imported image BEFORE reserving tokens', async () => {
    const { service, hasura, tokens } = createHarness();
    hasura.executeQuery
      .mockResolvedValueOnce({
        ai_image_cleanup_results_by_pk: {
          id: 'res-1',
          job_id: 'job-1',
          business_image_id: 'img-url-1',
          kind: 'ai',
          status: 'failed',
          original_image_url: 'https://s3.example/img.jpg',
          job: { id: 'job-1', business_id: 'biz-1', item_id: 'item-url-1' },
        },
      })
      .mockResolvedValueOnce({
        item_images_by_pk: {
          id: 'img-url-1',
          business_id: 'biz-1',
          item_id: 'item-url-1',
          is_url_imported: true,
        },
      });

    await expect(service.retryResult('res-1')).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: expect.objectContaining({ code: 'AI_CLEANUP_DISABLED_FOR_URL_IMPORT' }),
    });
    expect(tokens.tryReserveTokens).not.toHaveBeenCalled();
  });
});
