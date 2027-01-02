jest.mock('../business-images/business-images.service', () => ({
  BusinessImagesService: class BusinessImagesService {},
}));
jest.mock('../item-ai-review/item-ai-review.service', () => ({
  ItemAiReviewService: class ItemAiReviewService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { ValidationPipe } from '@nestjs/common';
import { BusinessItemsService } from './business-items.service';
import { UpdateBusinessLocationDto } from './dto/update-business-location.dto';

describe('merchant negotiation settings persistence', () => {
  function setup(isRestaurant = false) {
    const hasuraUserService = {
      executeQuery: jest.fn(async (q: string) => {
        if (q.includes('query GetSingleItem')) {
          return {
            items_by_pk: {
              id: 'item-1',
              business_id: 'business-1',
              moderation_status: 'approved',
              item_images: [],
            },
          };
        }
        return {
          business_locations_by_pk: {
            id: 'location-1',
            business_id: 'business-1',
            is_restaurant: isRestaurant,
          },
        };
      }),
    };
    const hasuraSystemService = {
      executeQuery: jest.fn(async (q: string) => {
        if (q.includes('GetItemRatingAggregatesByIdWithNegotiation')) {
          return {
            items: [
              {
                id: 'item-1',
                negotiation_enabled: true,
                min_negotiable_price: '8000.00',
                ratings_received_aggregate: null,
              },
            ],
          };
        }
        if (q.includes('query GetBusinessLocations')) {
          return {
            business_locations: [
              { id: 'location-1', negotiation_enabled: true },
            ],
          };
        }
        return { items: [] };
      }),
      executeMutation: jest.fn(async (_q: string, vars: any) => ({
        update_business_locations_by_pk: { id: vars.id, ...vars.data },
      })),
    };
    const service: any = Object.create(BusinessItemsService.prototype);
    service.hasuraUserService = hasuraUserService;
    service.hasuraSystemService = hasuraSystemService;
    service.triggerLifecycleRecompute = jest.fn();
    service.invalidateCatalogCache = jest.fn();
    service.queueHeldPayoutRelease = jest.fn();
    return { service, hasuraUserService, hasuraSystemService };
  }

  it.each([true, false])(
    'saves location negotiation_enabled=%s',
    async (enabled) => {
      const { service, hasuraSystemService } = setup();
      const pipe = new ValidationPipe({ whitelist: true, transform: true });
      const dto = await pipe.transform(
        { negotiation_enabled: enabled },
        { type: 'body', metatype: UpdateBusinessLocationDto }
      );
      await service.updateBusinessLocation('business-1', 'location-1', dto);
      const [mutation, vars] =
        hasuraSystemService.executeMutation.mock.calls[0];
      expect(vars.data).toEqual({ negotiation_enabled: enabled });
      expect(mutation).toContain('negotiation_enabled');
    }
  );

  it('rejects enabling negotiation for a restaurant location', async () => {
    const { service, hasuraSystemService } = setup(true);
    await expect(
      service.updateBusinessLocation('business-1', 'location-1', {
        negotiation_enabled: true,
      })
    ).rejects.toThrow();
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('returns the saved location setting', async () => {
    const { service, hasuraSystemService } = setup();
    const locations = await service.getBusinessLocations('business-1');
    expect(locations[0].negotiation_enabled).toBe(true);
    expect(hasuraSystemService.executeQuery.mock.calls[0][0]).toContain(
      'negotiation_enabled'
    );
  });

  it('returns item settings and private minimum to the business item endpoint in the existing ratings query', async () => {
    const { service, hasuraUserService, hasuraSystemService } = setup();
    const item = await service.getSingleItem('business-1', 'item-1', true);
    expect(item).toMatchObject({
      negotiation_enabled: true,
      min_negotiable_price: 8000,
    });
    expect(hasuraSystemService.executeQuery).toHaveBeenCalledTimes(1);
    expect(hasuraSystemService.executeQuery.mock.calls[0]).toEqual([
      expect.stringContaining('business_id: { _eq: $businessId }'),
      { ids: ['item-1'], businessId: 'business-1' },
    ]);
    expect(hasuraUserService.executeQuery.mock.calls[0][0]).not.toContain(
      'min_negotiable_price'
    );
  });

  it('does not load the private minimum for internal item reads or another business', async () => {
    const { service, hasuraSystemService } = setup();
    const item = await service.getSingleItem('business-1', 'item-1');
    expect(item).not.toHaveProperty('min_negotiable_price');
    hasuraSystemService.executeQuery.mockClear();
    await expect(
      service.getSingleItem('business-2', 'item-1', true)
    ).rejects.toThrow();
    expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
  });
});
