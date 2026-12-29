import { HttpException } from '@nestjs/common';
import { BusinessItemsService } from './business-items.service';
import {
  ALL_PAGE_DATA_PARTS,
  parsePageDataInclude,
} from './page-data-include.util';

/** Items list + page-data: one admin-read source with Home, rejection reasons, optional parts. */
function build(rows: Array<Record<string, unknown>>) {
  const hasuraUserService = { executeQuery: jest.fn() };
  const hasuraSystemService = {
    executeQuery: jest.fn((query: string) => {
      if (query.includes('query GetItems(') || query.includes('GetItemsByModerationStatus')) {
        return Promise.resolve({ items: rows });
      }
      if (query.includes('query GetBusinessLocations')) {
        return Promise.resolve({ business_locations: [{ id: 'loc-1' }] });
      }
      if (query.includes('GetFavoriteItemIds') || query.includes('business_item_favorites')) {
        return Promise.resolve({ business_item_favorites: [{ item_id: 'a' }] });
      }
      if (query.includes('GetItemRatingAggregatesById')) {
        return Promise.resolve({
          items: rows
            .filter((r) => r.ratings_received_aggregate)
            .map((r) => ({ id: r.id, ratings_received_aggregate: r.ratings_received_aggregate })),
        });
      }
      if (query.includes('GetItemRejectionMessages')) {
        return Promise.resolve({
          user_messages: [{ entity_id: 'r1', message: 'Photo is blurry' }],
        });
      }
      if (query.includes('GetItemAiRejectionReasons')) {
        return Promise.resolve({
          item_ai_reviews: [
            { item_id: 'r1', decision_reason: 'AI: blurry' },
            { item_id: 'r2', decision_reason: 'AI: prohibited item' },
          ],
        });
      }
      return Promise.resolve({});
    }),
  };
  const nulls = Array.from({ length: 12 }, () => ({}) as any);
  const service = new BusinessItemsService(
    hasuraUserService as any,
    hasuraSystemService as any,
    ...(nulls as [any, any, any, any, any, any, any, any, any, any, any, any])
  );
  jest
    .spyOn(service, 'getAvailableItems')
    .mockResolvedValue([{ id: 'storefront-1' }] as any);
  return { service, hasuraUserService, hasuraSystemService };
}

const rows = [
  { id: 'a', name: 'Approved', moderation_status: 'approved' },
  { id: 'r1', name: 'Declined with admin note', moderation_status: 'rejected' },
  { id: 'r2', name: 'Declined by AI', moderation_status: 'rejected' },
];

describe('BusinessItemsService.getItems', () => {
  it('reads with admin rights, not the caller Hasura role', async () => {
    const { service, hasuraUserService, hasuraSystemService } = build(rows);
    await service.getItems('biz-1');
    expect(hasuraUserService.executeQuery).not.toHaveBeenCalled();
    expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('query GetItems('),
      { businessId: 'biz-1' }
    );
  });

  it('does not look up reasons unless asked', async () => {
    const { service, hasuraSystemService } = build(rows);
    const items = await service.getItems('biz-1');
    expect(items).toEqual(
      rows.map((r) => ({ ...r, likes_count: 0, avg_rating: null, rating_count: 0 }))
    );
    expect(hasuraSystemService.executeQuery).toHaveBeenCalledTimes(1);
  });

  it('adds rejection_reason to declined items only (admin message wins over AI)', async () => {
    const { service } = build(rows);
    const items = await service.getItems('biz-1', { withRejectionReasons: true });
    expect(items.find((i) => i.id === 'a')).not.toHaveProperty('rejection_reason');
    expect(items.find((i) => i.id === 'r1')?.rejection_reason).toBe('Photo is blurry');
    expect(items.find((i) => i.id === 'r2')?.rejection_reason).toBe('AI: prohibited item');
  });

  it('batches the reason lookups: two queries however many items are declined', async () => {
    const { service, hasuraSystemService } = build(rows);
    await service.getItems('biz-1', { withRejectionReasons: true });
    // list + messages + AI reviews
    expect(hasuraSystemService.executeQuery).toHaveBeenCalledTimes(3);
  });

  it('skips the reason queries when nothing is declined', async () => {
    const { service, hasuraSystemService } = build([rows[0]]);
    await service.getItems('biz-1', { withRejectionReasons: true });
    expect(hasuraSystemService.executeQuery).toHaveBeenCalledTimes(1);
  });

  it('keeps the moderation filter and null reason when none is on file', async () => {
    const { service, hasuraSystemService } = build([
      { id: 'r9', name: 'x', moderation_status: 'rejected' },
    ]);
    const items = await service.getItems('biz-1', {
      moderationStatus: 'rejected',
      withRejectionReasons: true,
    });
    expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('GetItemsByModerationStatus'),
      { businessId: 'biz-1', moderationStatus: 'rejected' }
    );
    expect(items[0].rejection_reason).toBeNull();
  });
});

describe('BusinessItemsService.getPageData include', () => {
  it('defaults to everything (web)', async () => {
    const { service } = build(rows);
    const data = await service.getPageData('biz-1');
    expect(Object.keys(data).sort()).toEqual(['available_items', 'business_locations', 'items']);
    expect(service.getAvailableItems).toHaveBeenCalledTimes(1);
  });

  it('skips the storefront-wide available_items query when not included (mobile)', async () => {
    const { service } = build(rows);
    const data = (await service.getPageData('biz-1', parsePageDataInclude('items,locations'))) as any;
    expect(service.getAvailableItems).not.toHaveBeenCalled();
    expect(data).not.toHaveProperty('available_items');
    expect(data.items.map((i: any) => i.id)).toEqual(['a', 'r1', 'r2']);
    expect(data.items[0].is_favorite).toBe(true);
    expect(data.items[1].rejection_reason).toBe('Photo is blurry');
    expect(data.business_locations).toEqual([{ id: 'loc-1' }]);
  });

  it('can load only the parts asked for', async () => {
    const { service, hasuraSystemService } = build(rows);
    const data = await service.getPageData('biz-1', parsePageDataInclude('locations'));
    expect(Object.keys(data)).toEqual(['business_locations']);
    const calls = hasuraSystemService.executeQuery.mock.calls.map((c) => c[0] as string);
    expect(calls.some((q) => q.includes('query GetItems('))).toBe(false);
  });
});

describe('parsePageDataInclude', () => {
  it('omitted or blank means every part', () => {
    expect(parsePageDataInclude(undefined)).toBe(ALL_PAGE_DATA_PARTS);
    expect(parsePageDataInclude('')).toBe(ALL_PAGE_DATA_PARTS);
    expect(parsePageDataInclude(' , ')).toBe(ALL_PAGE_DATA_PARTS);
  });

  it('parses a comma list, case and spacing tolerant, and repeated params', () => {
    expect([...parsePageDataInclude('Items, locations')]).toEqual(['items', 'locations']);
    expect([...parsePageDataInclude(['items', 'available_items'])]).toEqual([
      'items',
      'available_items',
    ]);
  });

  it('rejects unknown names with a 400', () => {
    try {
      parsePageDataInclude('items,everything');
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(400);
    }
  });
});

describe('BusinessItemsService likes and ratings for merchants', () => {
  it('selects likes_count and the item rating aggregate in the list and single-item queries', async () => {
    const { service, hasuraSystemService } = build(rows);
    await service.getItems('biz-1');
    const listQuery = hasuraSystemService.executeQuery.mock.calls[0][0] as string;
    expect(listQuery).toContain('likes_count');
    expect(listQuery).toContain('ratings_received_aggregate');
    expect(listQuery).toContain('rating_type: { _eq: client_to_item }');
  });

  it('maps likes and ratings, and hides the rating when there is none', async () => {
    const { service } = build([
      {
        id: 'a',
        likes_count: 12,
        ratings_received_aggregate: { aggregate: { count: 3, avg: { rating: 4.666666 } } },
      },
      {
        id: 'b',
        likes_count: 0,
        ratings_received_aggregate: { aggregate: { count: 0, avg: { rating: null } } },
      },
    ]);
    const items = await service.getItems('biz-1');
    expect(items[0]).toMatchObject({ likes_count: 12, avg_rating: 4.67, rating_count: 3 });
    expect(items[0]).not.toHaveProperty('ratings_received_aggregate');
    expect(items[1]).toMatchObject({ likes_count: 0, avg_rating: null, rating_count: 0 });
  });

  it('adds likes and ratings to page-data items', async () => {
    const { service } = build([
      {
        id: 'a',
        moderation_status: 'approved',
        likes_count: 4,
        ratings_received_aggregate: { aggregate: { count: 1, avg: { rating: 5 } } },
      },
    ]);
    const data: any = await service.getPageData('biz-1');
    expect(data.items[0]).toMatchObject({
      likes_count: 4,
      avg_rating: 5,
      rating_count: 1,
      is_favorite: true,
    });
  });
});

describe('BusinessItemsService.getSingleItem likes and ratings', () => {
  function buildSingle(row: Record<string, unknown>) {
    const built = build([row]);
    built.hasuraUserService.executeQuery.mockResolvedValue({ items_by_pk: row });
    return built;
  }

  it('returns likes and ratings without asking the caller role for ratings', async () => {
    const { service, hasuraUserService } = buildSingle({
      id: 'a',
      business_id: 'biz-1',
      moderation_status: 'approved',
      likes_count: 7,
      item_images: [],
      ratings_received_aggregate: { aggregate: { count: 2, avg: { rating: 4.5 } } },
    });
    const item: any = await service.getSingleItem('biz-1', 'a');
    expect(item).toMatchObject({ likes_count: 7, avg_rating: 4.5, rating_count: 2 });
    expect(item).not.toHaveProperty('ratings_received_aggregate');
    expect(hasuraUserService.executeQuery.mock.calls[0][0]).not.toContain(
      'ratings_received_aggregate'
    );
  });

  it('returns a null rating when the item has no ratings', async () => {
    const { service } = buildSingle({
      id: 'a',
      business_id: 'biz-1',
      moderation_status: 'approved',
      likes_count: 0,
      item_images: [],
    });
    const item: any = await service.getSingleItem('biz-1', 'a');
    expect(item).toMatchObject({ likes_count: 0, avg_rating: null, rating_count: 0 });
  });
});
