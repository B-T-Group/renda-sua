import { ProductReelService } from './product-reel.service';

const INV_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';
const BIZ_ID = '44444444-4444-4444-8444-444444444444';

describe('ProductReelService', () => {
  const hasura = { executeQuery: jest.fn() };
  let service: ProductReelService;

  const reel = {
    id: 'reel-1',
    caption: 'Soap',
    video_url: 'https://cdn/v.mp4',
    thumbnail_url: 'https://cdn/t.jpg',
    duration_ms: 8000,
    width: 720,
    height: 1280,
    business: { id: BIZ_ID, name: 'Acme' },
  };

  function mockHasura(opts: { inventory?: unknown; reels?: unknown[]; blocked?: boolean }) {
    hasura.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('ProductReelInventory')) {
        return { business_inventory_by_pk: opts.inventory ?? null };
      }
      if (query.includes('ProductReelBlock')) {
        return { business_blocks: opts.blocked ? [{ business_id: BIZ_ID }] : [] };
      }
      return { reels: opts.reels ?? [] };
    });
  }

  const inventory = {
    item_id: ITEM_ID,
    business_location: { business_id: BIZ_ID },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ProductReelService(hasura as never);
  });

  it('returns null for a non-uuid id without querying', async () => {
    await expect(service.getForInventory('nope')).resolves.toBeNull();
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });

  it('returns null when the listing does not exist', async () => {
    mockHasura({});
    await expect(service.getForInventory(INV_ID)).resolves.toBeNull();
  });

  it('only asks for live reels of this seller and item', async () => {
    mockHasura({ inventory, reels: [reel] });
    await expect(service.getForInventory(INV_ID)).resolves.toEqual(reel);
    const call = hasura.executeQuery.mock.calls.find((c) =>
      String(c[0]).includes('ProductReel($where')
    );
    expect(call?.[1]).toEqual({
      where: {
        subject_type: { _eq: 'item' },
        subject_id: { _eq: ITEM_ID },
        business_id: { _eq: BIZ_ID },
        moderation_status: { _eq: 'approved' },
        processing_status: { _eq: 'ready' },
        is_active: { _eq: true },
        video_url: { _is_null: false },
        deleted_at: { _is_null: true },
      },
    });
  });

  it('returns null when there is no live reel (hidden or unapproved)', async () => {
    mockHasura({ inventory, reels: [] });
    await expect(service.getForInventory(INV_ID)).resolves.toBeNull();
  });

  it('hides the reel from a shopper who blocked the seller', async () => {
    mockHasura({ inventory, reels: [reel], blocked: true });
    await expect(service.getForInventory(INV_ID, USER_ID)).resolves.toBeNull();
    expect(
      hasura.executeQuery.mock.calls.some((c) =>
        String(c[0]).includes('ProductReel($where')
      )
    ).toBe(false);
  });

  it('does not check blocks for anonymous shoppers', async () => {
    mockHasura({ inventory, reels: [reel] });
    await service.getForInventory(INV_ID, null);
    expect(
      hasura.executeQuery.mock.calls.some((c) =>
        String(c[0]).includes('ProductReelBlock')
      )
    ).toBe(false);
  });

  it('does not query reels when the listing has no seller or no item', async () => {
    mockHasura({
      inventory: { item_id: ITEM_ID, business_location: null },
      reels: [reel],
    });
    await expect(service.getForInventory(INV_ID, USER_ID)).resolves.toBeNull();

    mockHasura({
      inventory: { item_id: '', business_location: { business_id: BIZ_ID } },
      reels: [reel],
    });
    await expect(service.getForInventory(INV_ID)).resolves.toBeNull();

    const reelQueries = hasura.executeQuery.mock.calls.filter((c) =>
      String(c[0]).includes('ProductReel($where')
    );
    const blockQueries = hasura.executeQuery.mock.calls.filter((c) =>
      String(c[0]).includes('ProductReelBlock')
    );
    expect(reelQueries).toHaveLength(0);
    expect(blockQueries).toHaveLength(0);
  });

  it('checks this shopper against this seller before returning the reel', async () => {
    mockHasura({ inventory, reels: [reel] });
    await expect(service.getForInventory(INV_ID, USER_ID)).resolves.toEqual(reel);
    const call = hasura.executeQuery.mock.calls.find((c) =>
      String(c[0]).includes('ProductReelBlock')
    );
    expect(call?.[1]).toEqual({ userId: USER_ID, businessId: BIZ_ID });
  });

  it('ignores a non-uuid user id instead of hiding the reel or querying blocks', async () => {
    mockHasura({ inventory, reels: [reel], blocked: true });
    await expect(service.getForInventory(INV_ID, 'anonymous')).resolves.toEqual(
      reel
    );
    await expect(service.getForInventory(INV_ID, '   ')).resolves.toEqual(reel);
    expect(
      hasura.executeQuery.mock.calls.some((c) =>
        String(c[0]).includes('ProductReelBlock')
      )
    ).toBe(false);
  });
});
