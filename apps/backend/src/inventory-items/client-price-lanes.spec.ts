import 'reflect-metadata';
import { CatalogExperienceController } from '../catalog-experience/catalog-experience.controller';
import { ItemLikesController } from '../item-likes/item-likes.controller';
import { lastValueFrom, of } from 'rxjs';
import { ClientPriceInterceptor } from './client-price.interceptor';

/** 1000 XAF net at 12% commission costs the client 1136 XAF (gross-up). */
const listing = (id: string) => ({
  id,
  selling_price: 1000,
  commission_bps: 1200,
  legacy_client_price: null,
  legacy_commission_bps: null,
  item: { id: 'i-' + id, name: 'Rice', currency: 'XAF' },
});

async function runInterceptor(body: unknown): Promise<any> {
  const interceptor = new ClientPriceInterceptor();
  return lastValueFrom(interceptor.intercept({} as any, { handle: () => of(body) }));
}

function interceptorsOf(handler: unknown): unknown[] {
  return Reflect.getMetadata('__interceptors__', handler as object) ?? [];
}

describe('home lanes carry the buyer price', () => {
  it('GET /catalog/experience is wrapped by ClientPriceInterceptor', () => {
    expect(
      interceptorsOf(CatalogExperienceController.prototype.getExperience)
    ).toContain(ClientPriceInterceptor);
  });

  it('every product module of the catalog experience (recently viewed, deals, popular) gets client_price', async () => {
    const body: any = await runInterceptor({
      success: true,
      data: {
        modules: [
          { id: 'category-carousel', type: 'CATEGORY_CAROUSEL', items: [{ id: 1, name: 'Food' }] },
          { id: 'recently-viewed', type: 'RECENTLY_VIEWED', products: [listing('a')] },
          { id: 'deals-near-you', type: 'PRODUCT_CAROUSEL', products: [listing('b')] },
          { id: 'popular-near-you', type: 'PRODUCT_CAROUSEL', products: [listing('c')] },
        ],
      },
    });
    for (const module of body.data.modules.slice(1)) {
      expect(module.products[0].selling_price).toBe(1000);
      expect(module.products[0].client_price).toBe(1136);
    }
  });

  it('GET /item-likes (favorites) is wrapped by ClientPriceInterceptor and prices every liked listing', async () => {
    expect(interceptorsOf(ItemLikesController.prototype.listLikes)).toContain(
      ClientPriceInterceptor
    );
    const body: any = await runInterceptor({
      success: true,
      data: { items: [{ ...listing('a'), liked: true }], total: 1, page: 1, limit: 20, totalPages: 1 },
    });
    expect(body.data.items[0].client_price).toBe(1136);
  });
});
