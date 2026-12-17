import {
  availabilityForInventoryRow,
  buildFacebookCatalogCsvFromInventories,
  buildFacebookCatalogRowsFromInventories,
  combinedProductTagLabels,
  csvEscape,
  itemAppLinkUrl,
  distributeTagsEvenlyAcrossColumns,
  type FeedInventoryRow,
} from './facebook-catalog-csv.util';

function sampleInventory(
  overrides: Partial<FeedInventoryRow> = {}
): FeedInventoryRow {
  return {
    id: 'inv-1',
    selling_price: 1500,
    computed_available_quantity: 3,
    is_active: true,
    business_location: {
      name: 'Douala Store',
      business: { name: 'Acme Co' },
    },
    item: {
      name: 'Blue Shirt',
      description: 'A nice shirt, cotton',
      price: 2000,
      currency: 'XAF',
      is_used: false,
      brand: { name: 'Acme' },
      item_images: [
        {
          image_url: '/uploads/shirt.jpg',
          image_type: 'main',
          display_order: 0,
        },
      ],
      item_tags: [{ tag: { name: 'apparel' } }, { tag: { name: 'cotton' } }],
      item_sub_category: {
        google_product_category: 212,
        fb_product_category: 123,
        google_product_category_row: {
          id: 212,
          name_en: 'Apparel & Accessories',
          name_fr: 'Vêtements',
        },
        fb_product_category_row: {
          id: 123,
          name_en: 'Clothing',
          name_fr: 'Vêtements',
        },
      },
    },
    ...overrides,
  };
}

describe('facebook-catalog-csv.util', () => {
  it('tags each product with its business as vendor_id (Developer Policy 10.5)', () => {
    const { headers, rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [
        sampleInventory({ business_location: { name: 'Douala Store', business_id: 'biz-42', business: { name: 'Acme Co' } } }),
        sampleInventory({ id: 'inv-2' }),
      ],
      webOrigin: 'https://rendasua.com',
    });
    expect(headers).toContain('vendor_id');
    expect(rows[0].vendor_id).toBe('biz-42');
    expect(rows[1].vendor_id).toBe('');
  });

  it('escapes commas and quotes', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('plain')).toBe('plain');
  });

  it('marks inactive or zero-qty as out of stock', () => {
    expect(
      availabilityForInventoryRow({ is_active: false, computed_available_quantity: 5 })
    ).toBe('out of stock');
    expect(
      availabilityForInventoryRow({ is_active: true, computed_available_quantity: 0 })
    ).toBe('out of stock');
    expect(
      availabilityForInventoryRow({ is_active: true, computed_available_quantity: 2 })
    ).toBe('in stock');
  });

  it('distributes tags evenly across columns', () => {
    expect(distributeTagsEvenlyAcrossColumns(['a', 'b', 'c'], 2)).toEqual([
      'a, b',
      'c',
    ]);
    expect(distributeTagsEvenlyAcrossColumns([], 3)).toEqual(['', '', '']);
  });

  it('combines item tags then location name', () => {
    expect(combinedProductTagLabels(sampleInventory())).toEqual([
      'apparel',
      'cotton',
      'Douala Store',
    ]);
  });

  it('builds a catalog row with absolute links and category ids', () => {
    const { rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [sampleInventory()],
      webOrigin: 'https://rendasua.com',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('inv-1');
    expect(rows[0].title).toBe('Blue Shirt');
    expect(rows[0].price).toBe('1500 XAF');
    expect(rows[0].quantity_to_sell_on_facebook).toBe('3');
    expect(rows[0].link).toBe('https://rendasua.com/items/inv-1');
    expect(rows[0].image_link).toBe('https://rendasua.com/uploads/shirt.jpg');
    expect(rows[0].brand).toBe('Acme');
    expect(rows[0].google_product_category).toBe('212');
    expect(rows[0].fb_product_category).toBe('123');
    expect(rows[0].availability).toBe('in stock');
    expect(rows[0].condition).toBe('new');
  });

  it('uses item currency and caps quantity to available stock', () => {
    const { rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [
        sampleInventory({
          selling_price: 25.5,
          computed_available_quantity: 2,
          item: {
            ...sampleInventory().item!,
            currency: 'CAD',
          },
        }),
      ],
      webOrigin: 'https://rendasua.com',
    });
    expect(rows[0].price).toBe('25.5 CAD');
    expect(rows[0].quantity_to_sell_on_facebook).toBe('2');
  });

  it('omits sellable quantity for cooked food', () => {
    const { rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [
        sampleInventory({
          computed_available_quantity: 1,
          item: {
            ...sampleInventory().item!,
            item_sub_category: {
              ...sampleInventory().item!.item_sub_category!,
              item_category: { name: 'Restaurant & Cooked Food' },
            },
          },
        }),
      ],
      webOrigin: 'https://rendasua.com',
    });
    expect(rows[0].availability).toBe('in stock');
    expect(rows[0].quantity_to_sell_on_facebook).toBe('');
  });

  it('uses image_url (full asset), not display_url/thumbnail', () => {
    const { rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [
        sampleInventory({
          item: {
            ...sampleInventory().item!,
            item_images: [
              {
                image_url: '/uploads/full-primary.jpg',
                display_url: '/uploads/thumb-primary.webp',
                image_type: 'main',
                display_order: 0,
              },
            ],
          },
        }),
      ],
      webOrigin: 'https://rendasua.com',
    });
    expect(rows[0].image_link).toBe(
      'https://rendasua.com/uploads/full-primary.jpg'
    );
  });

  it('uses variant images when parent item_images are empty', () => {
    const { rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [
        sampleInventory({
          item_variant_id: 'var-1',
          item_variant: {
            item_variant_images: [
              {
                image_url: '/uploads/variant.jpg',
                is_primary: true,
                display_order: 0,
              },
            ],
          },
          item: {
            ...sampleInventory().item!,
            item_images: [],
          },
        }),
      ],
      webOrigin: 'https://rendasua.com',
    });
    expect(rows[0].image_link).toBe('https://rendasua.com/uploads/variant.jpg');
  });

  it('falls back to taxonomy path when category ids are missing', () => {
    const inv = sampleInventory({
      item: {
        ...sampleInventory().item!,
        item_sub_category: {
          google_product_category: null,
          fb_product_category: null,
          google_product_category_row: {
            id: 1,
            name_en: 'Apparel & Accessories',
            name_fr: 'Vêtements',
          },
          fb_product_category_row: {
            id: 2,
            name_en: 'Clothing',
            name_fr: 'Vêtements',
          },
        },
      },
    });
    const { rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [inv],
      webOrigin: 'https://rendasua.com',
      productCategoryLanguage: 'en',
    });
    expect(rows[0].google_product_category).toBe('Apparel & Accessories');
    expect(rows[0].fb_product_category).toBe('Clothing');
  });

  it('builds CSV with header and data line', () => {
    const { csv, rowCount } = buildFacebookCatalogCsvFromInventories({
      inventories: [sampleInventory()],
      webOrigin: 'https://rendasua.com',
    });
    expect(rowCount).toBe(1);
    expect(csv.startsWith('id,title,description,')).toBe(true);
    expect(csv).toContain('inv-1');
    expect(csv).toContain('Blue Shirt');
  });

  it('keeps out-of-stock rows in the feed with quantity 0', () => {
    const { rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [
        sampleInventory({ computed_available_quantity: 0 }),
      ],
      webOrigin: 'https://rendasua.com',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].availability).toBe('out of stock');
    expect(rows[0].quantity_to_sell_on_facebook).toBe('0');
  });
  describe('Meta App Links columns', () => {
    const APP_LINK_HEADERS = [
      'applink.ios_url',
      'applink.ios_app_store_id',
      'applink.ios_app_name',
      'applink.android_url',
      'applink.android_package',
      'applink.android_app_name',
    ];

    it('adds the app link columns after the existing ones', () => {
      const { headers } = buildFacebookCatalogRowsFromInventories({
        inventories: [sampleInventory()],
        webOrigin: 'https://rendasua.com',
      });
      const start = headers.indexOf('applink.ios_url');
      expect(headers.slice(start, start + APP_LINK_HEADERS.length)).toEqual(APP_LINK_HEADERS);
      expect(headers[start - 1]).toBe('vendor_id');
      expect(headers).toContain('link');
    });

    it('points iOS and Android deep links at the public item URL and keeps link unchanged', () => {
      const { rows } = buildFacebookCatalogRowsFromInventories({
        inventories: [sampleInventory()],
        webOrigin: 'https://rendasua.com/',
      });
      expect(rows[0].link).toBe('https://rendasua.com/items/inv-1');
      expect(rows[0]['applink.ios_url']).toBe('https://rendasua.com/items/inv-1');
      expect(rows[0]['applink.android_url']).toBe('https://rendasua.com/items/inv-1');
      expect(rows[0]['applink.ios_app_store_id']).toBe('6760085423');
      expect(rows[0]['applink.ios_app_name']).toBe('Rendasua');
      expect(rows[0]['applink.android_package']).toBe('com.rendasua.agent');
      expect(rows[0]['applink.android_app_name']).toBe('Rendasua');
    });

    it('uses the DEV web origin when the feed runs on DEV', () => {
      const { rows } = buildFacebookCatalogRowsFromInventories({
        inventories: [sampleInventory()],
        webOrigin: 'https://dev.rendasua.com',
      });
      expect(rows[0]['applink.ios_url']).toBe('https://dev.rendasua.com/items/inv-1');
      expect(rows[0]['applink.android_url']).toBe('https://dev.rendasua.com/items/inv-1');
    });

    it('URL-encodes the inventory id in deep links', () => {
      expect(itemAppLinkUrl('https://rendasua.com', 'a b/c?d')).toBe(
        'https://rendasua.com/items/a%20b%2Fc%3Fd'
      );
      const { rows } = buildFacebookCatalogRowsFromInventories({
        inventories: [sampleInventory({ id: 'x y' })],
        webOrigin: 'https://rendasua.com',
      });
      expect(rows[0]['applink.ios_url']).toBe('https://rendasua.com/items/x%20y');
    });

    it('returns no deep link for a missing id or origin', () => {
      expect(itemAppLinkUrl('https://rendasua.com', '')).toBe('');
      expect(itemAppLinkUrl('https://rendasua.com', '   ')).toBe('');
      expect(itemAppLinkUrl('https://rendasua.com', null)).toBe('');
      expect(itemAppLinkUrl('https://rendasua.com', undefined)).toBe('');
      expect(itemAppLinkUrl('', 'inv-1')).toBe('');
      expect(itemAppLinkUrl('rendasua.com', 'inv-1')).toBe('');
    });

    it('leaves app link columns blank (Meta falls back to link) when the origin is missing', () => {
      const { rows } = buildFacebookCatalogRowsFromInventories({
        inventories: [sampleInventory()],
        webOrigin: '',
      });
      for (const h of APP_LINK_HEADERS) {
        expect(rows[0][h as keyof (typeof rows)[0]]).toBe('');
      }
    });

    it('skips inventories without an id', () => {
      const { rows } = buildFacebookCatalogRowsFromInventories({
        inventories: [sampleInventory({ id: '' }), sampleInventory()],
        webOrigin: 'https://rendasua.com',
      });
      expect(rows).toHaveLength(1);
      expect(rows[0].id).toBe('inv-1');
    });

    it('writes the app link columns into the CSV header and row', () => {
      const { csv } = buildFacebookCatalogCsvFromInventories({
        inventories: [sampleInventory()],
        webOrigin: 'https://rendasua.com',
      });
      const [header, row] = csv.split('\n');
      expect(
        header.includes(
          ',vendor_id,applink.ios_url,applink.ios_app_store_id,applink.ios_app_name,applink.android_url,applink.android_package,applink.android_app_name,'
        )
      ).toBe(true);
      expect(row.startsWith('inv-1,')).toBe(true);
      expect(
        row.includes(
          ',https://rendasua.com/items/inv-1,6760085423,Rendasua,https://rendasua.com/items/inv-1,com.rendasua.agent,Rendasua'
        )
      ).toBe(true);
    });
  });

  describe('business custom labels', () => {
    const withBusiness = (business_id?: string | null, name?: string | null) =>
      sampleInventory({
        business_location: {
          name: 'Douala Store',
          business_id,
          business: { name },
        },
      });

    it('adds custom_label_0 and custom_label_1 at the end of the header', () => {
      const { headers } = buildFacebookCatalogRowsFromInventories({
        inventories: [sampleInventory()],
        webOrigin: 'https://rendasua.com',
      });
      expect(headers.slice(-2)).toEqual(['custom_label_0', 'custom_label_1']);
    });

    it('puts the business id in custom_label_0 (same as vendor_id) and the business name in custom_label_1', () => {
      const { rows } = buildFacebookCatalogRowsFromInventories({
        inventories: [withBusiness('biz-42', '  Acme Co  ')],
        webOrigin: 'https://rendasua.com',
      });
      expect(rows[0].custom_label_0).toBe('biz-42');
      expect(rows[0].custom_label_0).toBe(rows[0].vendor_id);
      expect(rows[0].custom_label_1).toBe('Acme Co');
    });

    it('leaves the labels blank when the business is missing', () => {
      const { rows } = buildFacebookCatalogRowsFromInventories({
        inventories: [withBusiness(null, null), sampleInventory({ business_location: null })],
        webOrigin: 'https://rendasua.com',
      });
      for (const row of rows) {
        expect(row.custom_label_0).toBe('');
        expect(row.custom_label_1).toBe('');
      }
    });

    it('trims the business name to 100 characters', () => {
      const { rows } = buildFacebookCatalogRowsFromInventories({
        inventories: [withBusiness('biz-1', 'N'.repeat(150))],
        webOrigin: 'https://rendasua.com',
      });
      expect(rows[0].custom_label_1).toHaveLength(100);
    });

    it('escapes commas and quotes in the business name', () => {
      const { csv } = buildFacebookCatalogCsvFromInventories({
        inventories: [withBusiness('biz-1', 'Chez Awa, "Le" Resto')],
        webOrigin: 'https://rendasua.com',
      });
      expect(csv.split('\n')[1].endsWith(',biz-1,"Chez Awa, ""Le"" Resto"')).toBe(true);
    });
  });
});
