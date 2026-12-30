import { MerchantPreviewService } from './merchant-preview.service';
import { MerchantPreviewController } from './merchant-preview.controller';
import {
  MERCHANT_PREVIEW_CATEGORIES,
  selectMerchantPreviewItems,
  type MerchantPreviewCandidate,
} from './merchant-preview.selection';

function candidate(
  n: number,
  overrides: Partial<MerchantPreviewCandidate> = {}
): MerchantPreviewCandidate {
  const groups = ['fashion', 'beauty', 'electronics', 'home', 'food'];
  return {
    id: 'inv-' + n,
    item_id: 'item-' + n,
    business_id: 'business-' + n,
    business_name: 'Shop ' + n,
    country: 'CM',
    category_group: groups[n % groups.length],
    category: 'Category ' + n,
    subcategory: 'Sub ' + n,
    image_id: 'image-' + n,
    image_url: 'https://images.example/' + n + '.jpg',
    name: 'Product ' + n,
    quality: 100,
    rank_score: 130 - n,
    perceptual_hash: null,
    content_hash: null,
    ...overrides,
  };
}

function live(
  c: MerchantPreviewCandidate,
  overrides: Record<string, unknown> = {}
) {
  return {
    id: c.id,
    item_id: c.item_id,
    business_location_id: 'location',
    selling_price: 10000,
    commission_bps: 700,
    legacy_client_price: null,
    legacy_commission_bps: null,
    is_active: true,
    item: {
      id: c.item_id,
      name: c.name,
      currency: 'XAF',
      item_sub_category: {
        id: 1,
        name: c.subcategory,
        item_category: { id: 1, name: c.category },
      },
      item_images: [
        {
          id: 'other-' + c.id,
          image_url: 'https://images.example/other.jpg',
          image_type: 'detail',
          display_order: 0,
        },
        {
          id: c.image_id,
          image_url: c.image_url,
          image_type: 'main',
          display_order: 1,
        },
      ],
    },
    business_location: {
      id: 'location',
      business_id: c.business_id,
      commission_pricing_mode: 'markup',
      business: { id: c.business_id, name: c.business_name },
    },
    ...overrides,
  };
}

describe('merchant preview selection', () => {
  const select = (cs: MerchantPreviewCandidate[], country = 'CM') =>
    selectMerchantPreviewItems(
      cs.map((c) => ({ candidate: c })),
      country
    ).map((e) => e.candidate);

  it('returns eight ranked items from different businesses and spreads categories', () => {
    const out = select(Array.from({ length: 20 }, (_, i) => candidate(i)));
    expect(out).toHaveLength(8);
    expect(out[0].id).toBe('inv-0');
    expect(new Set(out.map((c) => c.business_id)).size).toBe(8);
    for (const group of new Set(out.map((c) => c.category_group))) {
      expect(
        out.filter((c) => c.category_group === group).length
      ).toBeLessThanOrEqual(2);
    }
  });

  it('caps each business at two and removes duplicate photos', () => {
    const cs = Array.from({ length: 6 }, (_, i) =>
      candidate(i, { business_id: 'same', business_name: 'Same' })
    );
    expect(select(cs)).toHaveLength(2);
    const dup = [
      candidate(0),
      candidate(1, { image_url: candidate(0).image_url }),
      candidate(2),
    ];
    expect(select(dup).map((c) => c.id)).toEqual(['inv-0', 'inv-2']);
  });

  it('prefers the viewer market and fills from other markets', () => {
    const out = select([
      candidate(0, { country: 'CA', rank_score: 140 }),
      candidate(1, { country: 'CM', rank_score: 110 }),
    ]);
    expect(out.map((c) => c.country)).toEqual(['CM', 'CA']);
  });

  it('allows attractive categories only', () => {
    expect(MERCHANT_PREVIEW_CATEGORIES['vetements']).toBe('fashion');
    for (const name of [
      'other',
      'services',
      'pieces automobiles',
      'accessoires',
      'alcools',
      'test',
    ]) {
      expect(MERCHANT_PREVIEW_CATEGORIES[name]).toBeUndefined();
    }
  });
});

describe('MerchantPreviewService', () => {
  function setup(cs: MerchantPreviewCandidate[], rows: unknown[]) {
    const executeQuery = jest.fn(async (query: string, vars: any) => {
      if (query.includes('MerchantPreviewCandidates')) {
        return {
          catalog_merchant_preview_candidates: [{ result: { candidates: cs } }],
        };
      }
      const ids: string[] = vars.where._and[0].id._in;
      return {
        business_inventory: (rows as any[]).filter((r) => ids.includes(r.id)),
      };
    });
    return {
      service: new MerchantPreviewService({ executeQuery } as any),
      executeQuery,
    };
  }

  it('returns the buyer price and the scored primary photo, and caches only candidates', async () => {
    const c = candidate(0);
    const { service, executeQuery } = setup([c], [live(c)]);
    const [first, second] = await Promise.all([
      service.getPreview('CM'),
      service.getPreview('CM'),
    ]);
    expect(first).toEqual(second);
    expect(first[0].selling_price).toBe(10700);
    expect(first[0].client_price).toBe(10700);
    expect(first[0].item.item_images).toEqual([
      { id: c.image_id, image_url: c.image_url, display_order: 0 },
    ]);
    expect(executeQuery).toHaveBeenCalledTimes(2);

    await service.getPreview('CM');
    expect(executeQuery).toHaveBeenCalledTimes(3);
    const where = (executeQuery.mock.calls[1][1] as any).where;
    expect(JSON.stringify(where)).toContain(
      '"moderation_status":{"_eq":"approved"}'
    );
    expect(JSON.stringify(where)).toContain('computed_available_quantity');
  });

  it('replaces unavailable items, changed photos and items without a buyer price', async () => {
    const cs = Array.from({ length: 11 }, (_, i) => candidate(i));
    const rows = cs.slice(1).map((c) => live(c));
    rows[0] = live(cs[1], { commission_bps: null });
    rows[1].item.item_images[1].image_url =
      'https://images.example/replaced.jpg';
    const { service } = setup(cs, rows);
    const out = await service.getPreview('CM');
    expect(out.map((i) => i.id)).not.toContain('inv-0');
    expect(out.map((i) => i.id)).not.toContain('inv-1');
    expect(out.map((i) => i.id)).not.toContain('inv-2');
    expect(out).toHaveLength(8);
  });

  it('rejects invalid country parameters', async () => {
    const getPreview = jest.fn();
    const controller = new MerchantPreviewController({ getPreview } as any);
    await expect(controller.items(['CM'])).rejects.toThrow();
    await expect(controller.items('cameroon')).rejects.toThrow();
    expect(getPreview).not.toHaveBeenCalled();
  });
});
