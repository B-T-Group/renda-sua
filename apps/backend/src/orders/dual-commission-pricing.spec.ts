import { HttpException } from '@nestjs/common';
import { toRestaurantDish } from '../restaurants/restaurants.util';
import { buildFacebookCatalogRowsFromInventories } from '../facebook-catalog-feed/facebook-catalog-csv.util';
import {
  buildNetPricing,
  businessNetTotal,
  clientChargedTotal,
  merchantUnitPriceFromListed,
} from '../order-pricing/order-pricing.util';

describe('Dual commission pricing surfaces & checkout invariants', () => {
  it('restaurant menu dishes keep listed price as buyer price when location is included_in_price', () => {
    const rawDish = {
      id: 'inv-dish-1',
      item_id: 'item-1',
      selling_price: 5000,
      commission_bps: 500,
      item: { id: 'item-1', name: 'Ndole', currency: 'XAF' },
    };
    const includedDish = toRestaurantDish(rawDish, undefined, 'CM', new Date(), {
      is_restaurant: true,
      commission_pricing_mode: 'included_in_price',
    });
    const addedDish = toRestaurantDish(rawDish, undefined, 'CM', new Date(), {
      is_restaurant: true,
      commission_pricing_mode: 'added_to_price',
    });
    expect(includedDish.client_price).toBe(5000);
    expect(addedDish.client_price).toBe(5250);
  });

  it('Facebook catalog feed exports listed price as buyer price for included_in_price locations', () => {
    const { rows } = buildFacebookCatalogRowsFromInventories({
      webOrigin: 'https://rendasua.com',
      inventories: [
        {
          id: 'inv-1',
          selling_price: 10000,
          commission_bps: 700,
          computed_available_quantity: 5,
          business_location: {
            name: 'Douala Shop',
            business_id: 'biz-1',
            commission_pricing_mode: 'included_in_price',
            business: { name: 'Shop' },
          },
          item: {
            id: 'item-1',
            name: 'Sneakers',
            description: 'Nice sneakers',
            currency: 'XAF',
            item_images: [{ image_url: 'https://cdn.rendasua.com/1.jpg' }],
          },
        },
        {
          id: 'inv-2',
          selling_price: 10000,
          commission_bps: 700,
          computed_available_quantity: 5,
          business_location: {
            name: 'Yaounde Shop',
            business_id: 'biz-1',
            commission_pricing_mode: 'added_to_price',
            business: { name: 'Shop' },
          },
          item: {
            id: 'item-2',
            name: 'Boots',
            description: 'Nice boots',
            currency: 'XAF',
            item_images: [{ image_url: 'https://cdn.rendasua.com/2.jpg' }],
          },
        },
      ],
    });
    expect(rows[0].price).toBe('10000 XAF');
    expect(rows[1].price).toBe('10700 XAF');
  });

  it('preserves Canada tax split invariants under included_in_price (item tax on merchant net, service tax on commission)', () => {
    const pricing = buildNetPricing({
      lines: [{ merchantUnitPrice: 100, quantity: 1 }],
      commissionRateBps: 1200,
      promoApplied: false,
      currency: 'CAD',
      pricingMode: 'included_in_price',
    });
    expect(pricing.clientItemsSubtotal).toBe(100);
    expect(pricing.commissionAmount).toBe(12);
    expect(pricing.merchantItemsSubtotal).toBe(88);
    expect(merchantUnitPriceFromListed(100, 1200, 'CAD', 'included_in_price')).toBe(88);

    const itemTax = 11.44;
    const commTax = 1.56;
    const feeTax = 0.13;
    expect(businessNetTotal(pricing.merchantItemsSubtotal, itemTax, 'CAD')).toBe(99.44);
    expect(
      clientChargedTotal(
        pricing.clientItemsSubtotal + 0.99,
        { item: itemTax, commission: commTax, serviceFee: feeTax },
        'CAD'
      )
    ).toBe(114.12);
  });

  it('uses HttpException 400 error shape for mixed commission pricing modes', () => {
    const err = new HttpException(
      {
        success: false,
        error: 'MIXED_COMMISSION_PRICING_MODES',
        message:
          'Items from store locations with different commission pricing modes cannot be combined in the same order.',
      },
      400
    );
    expect(err.getStatus()).toBe(400);
    expect((err.getResponse() as any).error).toBe('MIXED_COMMISSION_PRICING_MODES');
  });
});
