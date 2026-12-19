import { ReelsFeedService, type FeedReel } from './reels-feed.service';

describe('ReelsFeedService', () => {
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const catalogCache = {
    get: jest.fn(),
    set: jest.fn(),
  };

  const itemViews = {
    trackView: jest.fn(),
  };

  let service: ReelsFeedService;

  beforeEach(() => {
    jest.clearAllMocks();
    catalogCache.get.mockResolvedValue(null);
    catalogCache.set.mockResolvedValue(undefined);
    itemViews.trackView.mockResolvedValue(undefined);
    service = new ReelsFeedService(
      hasura as never,
      catalogCache as never,
      itemViews as never
    );
  });

  function itemReel(overrides: Partial<FeedReel> = {}): FeedReel {
    return {
      id: 'reel-1',
      business_id: 'biz-1',
      subject_type: 'item',
      subject_id: 'item-1',
      caption: 'Soap',
      video_url: 'https://cdn/v.mp4',
      thumbnail_url: 'https://cdn/t.jpg',
      market_country: 'CM',
      like_count: 0,
      view_count: 0,
      duration_ms: 8000,
      published_at: '2026-09-15T00:00:00.000Z',
      business: { id: 'biz-1', name: 'Acme' },
      ...overrides,
    };
  }

  function inventoryRow(
    id: string,
    itemId = 'item-1',
    businessId = 'biz-1',
    extras: {
      selling_price?: number | string | null;
      name?: string;
      currency?: string | null;
      export_available?: boolean;
    } = {}
  ) {
    return {
      id,
      item_id: itemId,
      selling_price:
        extras.selling_price === undefined ? 1500 : extras.selling_price,
      business_location: { business_id: businessId },
      item: {
        name: extras.name ?? 'Soap bar',
        currency: extras.currency ?? 'XAF',
        export_available: extras.export_available ?? false,
      },
    };
  }

  function mockAnonymousCountryFeed(
    reels: FeedReel[],
    inventory: unknown[],
    extras: {
      rentalListings?: unknown[];
      items?: Array<{ id: string; name: string }>;
      rentalItems?: Array<{ id: string; name: string }>;
    } = {}
  ) {
    hasura.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('RankedReelCandidates')) {
        return {
          reels: reels.map((r) => ({
            id: r.id,
            business_id: r.business_id,
            like_count: r.like_count,
            published_at: r.published_at,
          })),
        };
      }
      if (query.includes('business_inventory')) {
        return { business_inventory: inventory };
      }
      if (query.includes('rental_location_listings')) {
        return { rental_location_listings: extras.rentalListings ?? [] };
      }
      if (query.includes('items(where:{id:{_in:$itemIds}})')) {
        return {
          items: extras.items ?? [],
          rental_items: extras.rentalItems ?? [],
        };
      }
      if (query.includes('reels(where:{id:{_in:$ids}})')) {
        return { reels };
      }
      return {};
    });
  }

  describe('getFeed inventory ids', () => {
    it('maps item subjects to inventory ids and marks matching-country rows purchasable', async () => {
      mockAnonymousCountryFeed([itemReel()], [inventoryRow('inv-1')]);

      const page = await service.getFeed({ country: 'cm' });

      expect(page.items[0].inventoryItemId).toBe('inv-1');
      expect(page.items[0].purchasable).toBe(true);
      expect(page.items[0].productName).toBe('Soap bar');
      expect(page.items[0].price).toBe(1500);
      expect(page.items[0].currency).toBe('XAF');
      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('business_inventory'),
        { itemIds: ['item-1'], country: 'CM' }
      );
    });

    it('prices the Buy button at what a client pays (net + commission)', async () => {
      mockAnonymousCountryFeed(
        [itemReel()],
        [{ ...inventoryRow('inv-1', 'item-1', 'biz-1', { selling_price: 1000 }), commission_bps: 1200 }]
      );
      const page = await service.getFeed({ country: 'cm' });
      expect(page.items[0].price).toBe(1120);
    });

    it('never marks an export-only item purchasable, even in its origin market', async () => {
      mockAnonymousCountryFeed(
        [itemReel({ market_country: 'CA' })],
        [inventoryRow('inv-exp', 'item-1', 'biz-1', { export_available: true })]
      );

      const page = await service.getFeed({ country: 'CA' });

      expect(page.items[0].inventoryItemId).toBe('inv-exp');
      expect(page.items[0].export_only).toBe(true);
      expect(page.items[0].purchasable).toBe(false);
      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('export_available'),
        expect.anything()
      );
    });

    it('leaves non-export items purchasable with no export_only key', async () => {
      mockAnonymousCountryFeed(
        [itemReel()],
        [inventoryRow('inv-1', 'item-1', 'biz-1', { export_available: false })]
      );

      const page = await service.getFeed({ country: 'CM' });

      expect(page.items[0].purchasable).toBe(true);
      expect(page.items[0]).not.toHaveProperty('export_only');
    });

    it('keeps Buy off when the market matches but no inventory exists', async () => {
      mockAnonymousCountryFeed([itemReel()], [], {
        items: [{ id: 'item-1', name: 'Soap bar' }],
      });

      const page = await service.getFeed({ country: 'CM' });

      expect(page.items[0].inventoryItemId).toBeNull();
      expect(page.items[0].purchasable).toBe(false);
      expect(page.items[0].productName).toBe('Soap bar');
      expect(page.items[0].price).toBeNull();
    });

    it('drops reels whose market does not match the requested country', async () => {
      mockAnonymousCountryFeed([itemReel()], [inventoryRow('inv-1')]);

      const page = await service.getFeed({ country: 'CA' });

      expect(page.items).toEqual([]);
      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('RankedReelCandidates'),
        expect.objectContaining({
          where: expect.objectContaining({
            market_country: { _eq: 'CA' },
          }),
        })
      );
    });

    it('uses the first inventory row for a business+item key', async () => {
      mockAnonymousCountryFeed(
        [itemReel()],
        [inventoryRow('inv-high'), inventoryRow('inv-low')]
      );

      const page = await service.getFeed({ country: 'CM' });

      expect(page.items[0].inventoryItemId).toBe('inv-high');
    });

    it('ignores inventory that belongs to another business', async () => {
      mockAnonymousCountryFeed(
        [itemReel()],
        [inventoryRow('inv-other', 'item-1', 'other-biz')]
      );

      const page = await service.getFeed({ country: 'CM' });

      expect(page.items[0].inventoryItemId).toBeNull();
      expect(page.items[0].purchasable).toBe(false);
    });

    it('does not query inventory for rental or business subjects', async () => {
      const rental = itemReel({
        id: 'reel-r',
        subject_type: 'rental',
        subject_id: 'rental-1',
      });
      mockAnonymousCountryFeed([rental], [], {
        rentalListings: [
          {
            id: 'listing-1',
            rental_item_id: 'rental-1',
            base_price_per_day: 5000,
            business_location: { business_id: 'biz-1' },
            rental_item: { name: 'Drill', currency: 'XAF' },
          },
        ],
      });

      const page = await service.getFeed({ country: 'CM' });

      expect(page.items[0].inventoryItemId).toBeNull();
      expect(page.items[0].purchasable).toBe(false);
      expect(page.items[0].rentalListingId).toBe('listing-1');
      expect(page.items[0].productName).toBe('Drill');
      expect(page.items[0].price).toBe(5000);
      expect(page.items[0].currency).toBe('XAF');
      expect(
        hasura.executeQuery.mock.calls.some((c) =>
          String(c[0]).includes('business_inventory')
        )
      ).toBe(false);
    });

    it('parses string prices, keeps zero, and drops blank or non-finite prices', async () => {
      mockAnonymousCountryFeed(
        [itemReel()],
        [
          inventoryRow('inv-1', 'item-1', 'biz-1', {
            selling_price: '1500.50',
            currency: ' xaf ',
            name: '   ',
          }),
        ],
        { items: [{ id: 'item-1', name: 'Catalog soap' }] }
      );
      const parsed = await service.getFeed({ country: 'CM' });
      expect(parsed.items[0].price).toBe(1500.5);
      expect(parsed.items[0].currency).toBe('XAF');
      expect(parsed.items[0].productName).toBe('Catalog soap');
      expect(parsed.items[0].purchasable).toBe(true);

      const cases: Array<[number | string | null, number | null]> = [
        [0, 0],
        ['', null],
        ['nope', null],
        [Infinity, null],
        [null, null],
      ];
      for (const [raw, expected] of cases) {
        mockAnonymousCountryFeed(
          [itemReel()],
          [inventoryRow('inv-1', 'item-1', 'biz-1', { selling_price: raw })]
        );
        const page = await service.getFeed({ country: 'CM' });
        expect({ raw, price: page.items[0].price }).toEqual({
          raw,
          price: expected,
        });
        expect(page.items[0].inventoryItemId).toBe('inv-1');
      }
    });

    it('keeps the first inventory price when a later row is cheaper', async () => {
      mockAnonymousCountryFeed(
        [itemReel()],
        [
          inventoryRow('inv-high', 'item-1', 'biz-1', { selling_price: '100' }),
          inventoryRow('inv-low', 'item-1', 'biz-1', { selling_price: 40 }),
        ]
      );
      const page = await service.getFeed({ country: 'CM' });
      expect(page.items[0].inventoryItemId).toBe('inv-high');
      expect(page.items[0].price).toBe(100);
    });

    it('keeps the first rental listing price and ignores another business', async () => {
      const rental = itemReel({
        id: 'reel-r',
        subject_type: 'rental',
        subject_id: 'rental-1',
      });
      mockAnonymousCountryFeed([rental], [], {
        rentalListings: [
          {
            id: 'listing-high',
            rental_item_id: 'rental-1',
            base_price_per_day: '9000.5',
            business_location: { business_id: 'biz-1' },
            rental_item: { name: '  ', currency: ' cad ' },
          },
          {
            id: 'listing-low',
            rental_item_id: 'rental-1',
            base_price_per_day: 1000,
            business_location: { business_id: 'biz-1' },
            rental_item: { name: 'Cheap drill', currency: 'XAF' },
          },
        ],
        rentalItems: [{ id: 'rental-1', name: 'Own drill' }],
      });
      const priced = await service.getFeed({ country: 'CM' });
      expect(priced.items[0].rentalListingId).toBe('listing-high');
      expect(priced.items[0].price).toBe(9000.5);
      expect(priced.items[0].currency).toBe('CAD');
      expect(priced.items[0].productName).toBe('Own drill');

      mockAnonymousCountryFeed([rental], [], {
        rentalListings: [
          {
            id: 'listing-other',
            rental_item_id: 'rental-1',
            base_price_per_day: 4000,
            business_location: { business_id: 'other-biz' },
            rental_item: { name: 'Their drill', currency: 'XAF' },
          },
        ],
        rentalItems: [{ id: 'rental-1', name: 'Own drill' }],
      });
      const other = await service.getFeed({ country: 'CM' });
      expect(other.items[0].rentalListingId).toBeNull();
      expect(other.items[0].price).toBeNull();
      expect(other.items[0].productName).toBe('Own drill');
    });

    it('does not load catalog prices for a business-subject reel', async () => {
      mockAnonymousCountryFeed([
        itemReel({ subject_type: 'business', subject_id: 'biz-1' }),
      ]);
      const page = await service.getFeed({ country: 'CM' });
      expect(page.items[0].price).toBeNull();
      expect(page.items[0].productName).toBeNull();
      expect(page.items[0].inventoryItemId).toBeNull();
      expect(page.items[0].rentalListingId).toBeNull();
      const queries = hasura.executeQuery.mock.calls.map((c) => String(c[0]));
      expect(queries.some((q) => q.includes('business_inventory'))).toBe(false);
      expect(queries.some((q) => q.includes('rental_location_listings'))).toBe(
        false
      );
      expect(queries.some((q) => q.includes('items(where:{id:{_in:$itemIds}})'))).toBe(
        false
      );
    });
  });

  describe('hasFeedContent', () => {
    it('returns false when country is missing', async () => {
      await expect(service.hasFeedContent()).resolves.toEqual({
        hasContent: false,
      });
      expect(hasura.executeQuery).not.toHaveBeenCalled();
    });

    it('returns true when at least one feed-eligible reel exists', async () => {
      hasura.executeQuery.mockResolvedValueOnce({
        reels: [{ id: 'reel-1' }],
      });

      await expect(service.hasFeedContent('cm')).resolves.toEqual({
        hasContent: true,
      });
      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('reels(where:$where,limit:1)'),
        expect.objectContaining({
          where: expect.objectContaining({
            market_country: { _eq: 'CM' },
            moderation_status: { _eq: 'approved' },
            processing_status: { _eq: 'ready' },
            is_active: { _eq: true },
          }),
        })
      );
    });

    it('returns false when no feed-eligible reels exist', async () => {
      hasura.executeQuery.mockResolvedValueOnce({ reels: [] });

      await expect(service.hasFeedContent('CM')).resolves.toEqual({
        hasContent: false,
      });
    });
  });

  describe('getFeed paging and session', () => {
    it('returns an empty feed when country is missing', async () => {
      const page = await service.getFeed({});

      expect(page).toEqual({ items: [], nextCursor: null });
      expect(hasura.executeQuery).not.toHaveBeenCalled();
    });

    it('returns an empty feed when country is whitespace-only', async () => {
      const page = await service.getFeed({ country: '   ' });

      expect(page).toEqual({ items: [], nextCursor: null });
      expect(hasura.executeQuery).not.toHaveBeenCalled();
    });

    it('filters the ranked feed to active approved ready reels', async () => {
      hasura.executeQuery.mockResolvedValueOnce({ reels: [] });

      await service.getFeed({ country: 'CM' });

      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('RankedReelCandidates'),
        expect.objectContaining({
          where: expect.objectContaining({
            is_active: { _eq: true },
            moderation_status: { _eq: 'approved' },
            processing_status: { _eq: 'ready' },
            deleted_at: { _is_null: true },
            market_country: { _eq: 'CM' },
          }),
        })
      );
    });

    it('loads a candidate pool then pages by relevance offset', async () => {
      hasura.executeQuery.mockResolvedValueOnce({ reels: [] });

      await service.getFeed({ country: 'CM', limit: 99, cursor: 'nope' });

      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('RankedReelCandidates'),
        expect.objectContaining({ limit: 500 })
      );
    });

    it('excludes blocked businesses for authenticated shoppers', async () => {
      hasura.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('business_blocks')) {
          return { business_blocks: [{ business_id: 'blocked' }] };
        }
        if (query.includes('RankedReelCandidates')) {
          return { reels: [] };
        }
        if (query.includes('business_follows')) {
          return { business_follows: [] };
        }
        if (query.includes('reel_view_events')) {
          return { reel_view_events: [] };
        }
        return {};
      });

      await service.getFeed({
        ctx: { userId: 'user-1' } as never,
        country: 'CM',
      });

      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('RankedReelCandidates'),
        expect.objectContaining({
          where: expect.objectContaining({
            business_id: { _nin: ['blocked'] },
          }),
        })
      );
    });

    it('does not load blocks or likes for anonymous shoppers', async () => {
      hasura.executeQuery.mockResolvedValueOnce({ reels: [] });

      await service.getFeed({
        ctx: { userId: 'anonymous' } as never,
        country: 'CM',
      });

      expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
      expect(hasura.executeQuery.mock.calls[0][0]).toContain(
        'RankedReelCandidates'
      );
    });

    it('attaches liked flags for authenticated shoppers', async () => {
      hasura.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('business_blocks')) {
          return { business_blocks: [] };
        }
        if (query.includes('RankedReelCandidates')) {
          return {
            reels: [
              {
                id: 'reel-1',
                business_id: 'biz-1',
                like_count: 0,
                published_at: '2026-09-15T00:00:00.000Z',
              },
            ],
          };
        }
        if (query.includes('business_follows')) {
          return { business_follows: [] };
        }
        if (query.includes('reel_view_events')) {
          return { reel_view_events: [] };
        }
        if (query.includes('reels(where:{id:{_in:$ids}})')) {
          return { reels: [itemReel()] };
        }
        if (query.includes('business_inventory')) {
          return { business_inventory: [inventoryRow('inv-1')] };
        }
        if (query.includes('reel_likes')) {
          return { reel_likes: [{ reel_id: 'reel-1' }] };
        }
        return {};
      });

      const page = await service.getFeed({
        ctx: { userId: 'user-1' } as never,
        country: 'CM',
      });

      expect(page.items[0].liked).toBe(true);
    });

    it('reuses a frozen session feed without re-ranking', async () => {
      catalogCache.get.mockResolvedValue(JSON.stringify(['reel-1', 'reel-2']));
      hasura.executeQuery
        .mockResolvedValueOnce({
          reels: [itemReel(), itemReel({ id: 'reel-2', subject_id: 'item-2' })],
        })
        .mockResolvedValueOnce({
          business_inventory: [
            inventoryRow('inv-1'),
            inventoryRow('inv-2', 'item-2'),
          ],
        });

      const page = await service.getFeed({
        sessionId: 'sess-1',
        country: 'CM',
        limit: 1,
      });

      expect(page.items).toHaveLength(1);
      expect(page.nextCursor).toBe('1');
      expect(catalogCache.set).not.toHaveBeenCalled();
      expect(hasura.executeQuery.mock.calls[0][0]).not.toContain(
        'RankedReelCandidates'
      );
    });

    it('treats corrupt session JSON as a miss and freezes a new ranking', async () => {
      catalogCache.get.mockResolvedValue('{not-json');
      hasura.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('RankedReelCandidates')) {
          return {
            reels: [
              {
                id: 'reel-1',
                business_id: 'biz-1',
                like_count: 0,
                published_at: '2026-09-15T00:00:00.000Z',
              },
            ],
          };
        }
        if (query.includes('reels(where:{id:{_in:$ids}})')) {
          return { reels: [itemReel()] };
        }
        if (query.includes('business_inventory')) {
          return { business_inventory: [inventoryRow('inv-1')] };
        }
        return {};
      });

      await service.getFeed({ sessionId: 'sess-1', country: 'CM' });

      expect(catalogCache.set).toHaveBeenCalledWith(
        'reels-feed:sess-1:anon:CM',
        JSON.stringify(['reel-1']),
        { ttlSeconds: 3600 }
      );
    });

    it('downranks reels the shopper already watched longer', async () => {
      hasura.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('business_blocks')) {
          return { business_blocks: [] };
        }
        if (query.includes('RankedReelCandidates')) {
          return {
            reels: [
              {
                id: 'watched',
                business_id: 'biz-1',
                like_count: 100,
                published_at: '2026-09-16T11:00:00.000Z',
              },
              {
                id: 'fresh',
                business_id: 'biz-2',
                like_count: 0,
                published_at: '2026-09-16T10:00:00.000Z',
              },
            ],
          };
        }
        if (query.includes('business_follows')) {
          return { business_follows: [] };
        }
        if (query.includes('reel_view_events')) {
          return {
            reel_view_events: [
              {
                reel_id: 'watched',
                watch_time_ms: 20000,
                completed: true,
              },
            ],
          };
        }
        if (query.includes('reels(where:{id:{_in:$ids}})')) {
          return {
            reels: [
              itemReel({ id: 'fresh', business_id: 'biz-2' }),
              itemReel({ id: 'watched', like_count: 100 }),
            ],
          };
        }
        if (query.includes('business_inventory')) {
          return { business_inventory: [] };
        }
        if (query.includes('reel_likes')) {
          return { reel_likes: [] };
        }
        return {};
      });

      const page = await service.getFeed({
        ctx: { userId: 'user-1' } as never,
        country: 'CM',
        limit: 2,
      });

      expect(page.items.map((i) => i.id)).toEqual(['fresh', 'watched']);
    });
  });

  describe('recordView', () => {
    const reelId = '11111111-1111-4111-8111-111111111111';
    const userId = '22222222-2222-4222-8222-222222222222';

    function itemSubject(subjectType: string) {
      return {
        id: reelId,
        subject_type: subjectType,
        subject_id: 'item-1',
        business_id: 'biz-1',
        market_country: 'CM',
      };
    }

    function mockItemSubject(subjectType: string) {
      hasura.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('reels_by_pk')) {
          return { reels_by_pk: itemSubject(subjectType) };
        }
        if (query.includes('business_inventory')) {
          return { business_inventory: [inventoryRow('inv-1')] };
        }
        return {};
      });
    }

    it('ignores watches below the 3s threshold', async () => {
      await service.recordView({ reelId, watchTimeMs: 2999 });
      expect(hasura.executeMutation).not.toHaveBeenCalled();
      expect(itemViews.trackView).not.toHaveBeenCalled();
    });

    it('skips tracking when the reel id is not a UUID', async () => {
      await service.recordView({ reelId: 'not-a-uuid', watchTimeMs: 4000 });
      expect(hasura.executeQuery).not.toHaveBeenCalled();
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('skips tracking when the reel no longer exists', async () => {
      hasura.executeQuery.mockResolvedValue({ reels_by_pk: null });

      await service.recordView({ reelId, watchTimeMs: 4000 });

      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('reels_by_pk'),
        { id: reelId }
      );
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('records a view and marks completion at 15s', async () => {
      hasura.executeQuery.mockResolvedValue({ reels_by_pk: { id: reelId } });
      hasura.executeMutation.mockResolvedValue({});

      await service.recordView({
        reelId,
        userId,
        sessionId: 'sess-1',
        watchTimeMs: 15000,
      });

      expect(hasura.executeMutation).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('TrackReelView'),
        expect.objectContaining({
          object: expect.objectContaining({
            reel_id: reelId,
            user_id: userId,
            completed: true,
          }),
        })
      );
      expect(hasura.executeMutation).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('IncReelViews'),
        { id: reelId }
      );
    });

    it('stores a non-UUID user id as null', async () => {
      hasura.executeQuery.mockResolvedValue({ reels_by_pk: { id: reelId } });
      hasura.executeMutation.mockResolvedValue({});

      await service.recordView({
        reelId,
        userId: 'anonymous',
        watchTimeMs: 4000,
      });

      expect(hasura.executeMutation).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('TrackReelView'),
        expect.objectContaining({
          object: expect.objectContaining({ user_id: null }),
        })
      );
    });

    it('swallows a reel_id foreign-key race without incrementing views', async () => {
      hasura.executeQuery.mockResolvedValue({ reels_by_pk: { id: reelId } });
      hasura.executeMutation.mockRejectedValueOnce({
        message:
          'Foreign key violation. insert or update on table "reel_view_events" violates foreign key constraint "reel_view_events_reel_id_fkey"',
        response: {
          errors: [
            {
              message:
                'Foreign key violation. insert or update on table "reel_view_events" violates foreign key constraint "reel_view_events_reel_id_fkey"',
            },
          ],
        },
      });

      await expect(
        service.recordView({ reelId, watchTimeMs: 4000 })
      ).resolves.toBeUndefined();
      expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
      expect(itemViews.trackView).not.toHaveBeenCalled();
    });

    it('rethrows unexpected Hasura errors', async () => {
      hasura.executeQuery.mockResolvedValue({ reels_by_pk: { id: reelId } });
      hasura.executeMutation.mockRejectedValueOnce(new Error('network down'));

      await expect(
        service.recordView({ reelId, watchTimeMs: 4000 })
      ).rejects.toThrow('network down');
      expect(itemViews.trackView).not.toHaveBeenCalled();
    });

    it('records a product view for an item-subject reel', async () => {
      mockItemSubject('item');
      hasura.executeMutation.mockResolvedValue({});

      await service.recordView({ reelId, userId, watchTimeMs: 4000 });

      expect(itemViews.trackView).toHaveBeenCalledWith('inv-1', 'user', userId);
      expect(hasura.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('business_inventory'),
        expect.objectContaining({ country: 'CM', itemIds: ['item-1'] })
      );
    });

    it('uses the session id as an anonymous product viewer', async () => {
      mockItemSubject('item');
      hasura.executeMutation.mockResolvedValue({});

      await service.recordView({
        reelId,
        sessionId: 'sess-1',
        watchTimeMs: 4000,
      });

      expect(itemViews.trackView).toHaveBeenCalledWith('inv-1', 'anon', 'sess-1');
    });

    it('attributes product views to the session when userId is not a UUID', async () => {
      mockItemSubject('item');
      hasura.executeMutation.mockResolvedValue({});

      await service.recordView({
        reelId,
        userId: 'anonymous',
        sessionId: 'sess-anon',
        watchTimeMs: 4000,
      });

      expect(itemViews.trackView).toHaveBeenCalledWith('inv-1', 'anon', 'sess-anon');
    });

    it.each(['rental', 'business'])(
      'does not record a product view for %s reels',
      async (subjectType) => {
        mockItemSubject(subjectType);
        hasura.executeMutation.mockResolvedValue({});

        await service.recordView({ reelId, userId, watchTimeMs: 4000 });

        expect(itemViews.trackView).not.toHaveBeenCalled();
        expect(
          hasura.executeQuery.mock.calls.some((c) =>
            String(c[0]).includes('business_inventory')
          )
        ).toBe(false);
      }
    );

    it('skips the product view when inventory cannot be resolved', async () => {
      hasura.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('reels_by_pk')) return { reels_by_pk: itemSubject('item') };
        if (query.includes('business_inventory')) return { business_inventory: [] };
        return {};
      });
      hasura.executeMutation.mockResolvedValue({});

      await service.recordView({ reelId, userId, watchTimeMs: 4000 });

      expect(itemViews.trackView).not.toHaveBeenCalled();
    });

    it('skips the product view when the watcher has no identity', async () => {
      mockItemSubject('item');
      hasura.executeMutation.mockResolvedValue({});

      await service.recordView({ reelId, watchTimeMs: 4000 });

      expect(hasura.executeMutation).toHaveBeenCalled();
      expect(itemViews.trackView).not.toHaveBeenCalled();
    });
  });

  describe('setLike', () => {
    it('increments like_count only when a new like is inserted', async () => {
      hasura.executeMutation
        .mockResolvedValueOnce({ insert_reel_likes: { affected_rows: 1 } })
        .mockResolvedValueOnce({});

      await service.setLike('user-1', 'reel-1', true);

      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('IncLike'),
        { id: 'reel-1' }
      );
    });

    it('does not increment when the like already exists', async () => {
      hasura.executeMutation.mockResolvedValueOnce({
        insert_reel_likes: { affected_rows: 0 },
      });

      await service.setLike('user-1', 'reel-1', true);

      expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
    });

    it('decrements like_count only when a like row is deleted', async () => {
      hasura.executeMutation
        .mockResolvedValueOnce({ delete_reel_likes: { affected_rows: 1 } })
        .mockResolvedValueOnce({});

      await service.setLike('user-1', 'reel-1', false);

      expect(hasura.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('DecLike'),
        { id: 'reel-1' }
      );
    });

    it('does not decrement when the user had not liked the reel', async () => {
      hasura.executeMutation.mockResolvedValueOnce({
        delete_reel_likes: { affected_rows: 0 },
      });

      await service.setLike('user-1', 'reel-1', false);

      expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
    });
  });
});
