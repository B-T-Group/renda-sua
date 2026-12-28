import {
  buildFacebookCatalogCsvFromInventories,
  buildFacebookCatalogRowsFromInventories,
  type FeedInventoryRow,
} from './facebook-catalog-csv.util';
import { metaFeedExclusionReason } from './facebook-catalog-policy.util';

type Item = NonNullable<FeedInventoryRow['item']>;

function row(item: Item, id = 'inv-1'): FeedInventoryRow {
  return {
    id,
    selling_price: 1000,
    computed_available_quantity: 2,
    is_active: true,
    item: { currency: 'XAF', ...item },
  };
}

function exported(item: Item): boolean {
  const result = buildFacebookCatalogRowsFromInventories({
    inventories: [row(item)],
    webOrigin: 'https://rendasua.com',
  });
  return result.rows.length === 1;
}

describe('Meta catalog feed policy exclusions', () => {
  it.each([
    ["Jack Daniel's Old No. 7 Tennessee Whiskey", ''],
    ['MOËT & CHANDON IMPÉRIAL BRUT', ''],
    ['Calvet Merlot', ''],
    ['Red wine 750ml', ''],
    ['Craft beer six pack', ''],
    ['Vodka', ''],
    ['London dry gin', ''],
    ['Dark rum', ''],
    ['Cognac VSOP', ''],
    ['Vin rouge de Bordeaux', ''],
    ['Bière locale', ''],
    ['Rhum ambré', ''],
    ['Le Lys ROUGE', 'Un vin rouge de Bordeaux de haute qualité.'],
    ['Martell VS', ''],
    ['Special reserve', 'Ce spiritueux est distillé avec soin.'],
    ['Gift box', 'Includes a bottle of champagne and two glasses.'],
    ['Red wine with 2 wine glasses', ''],
    ['Non alcoholic beer and vodka', ''],
    [
      'Special bottle',
      'A rich fragrance of oak, this whisky is aged 12 years.',
    ],
    ['Red wine', 'A fine red wine, also available as a non-alcoholic version.'],
  ])('excludes miscategorized alcohol: %s', (name, description) => {
    const item: Item = {
      name,
      description: description ?? '',
      item_sub_category: {
        name: 'Beverages',
        item_category: { name: 'Food & Beverages' },
      },
    };
    expect(metaFeedExclusionReason(item)).toBe('alcohol');
    expect(exported(item)).toBe(false);
  });

  it.each([
    'Alcohol',
    'Wine',
    'Beer',
    'Spirits',
    'Liquor',
    'Champagne',
    'Whiskey',
    'Vodka',
    'Gin',
    'Rum',
    'Cognac',
    'Alcool',
    'Alcools',
    'Vins',
    'Bière',
    'Bières',
    'Spiritueux',
    'Boissons alcoolisées',
  ])('excludes alcohol category and subcategory: %s', (category) => {
    expect(
      exported({
        name: 'House special',
        item_sub_category: { item_category: { name: category } },
      })
    ).toBe(false);
    expect(
      exported({
        name: 'House special',
        item_sub_category: {
          name: category,
          item_category: { name: 'Food & Beverages' },
        },
      })
    ).toBe(false);
  });

  it('excludes alcohol identified by Google/Facebook taxonomy, brand, tags or tax code', () => {
    const items: Item[] = [
      {
        name: 'Mango drink',
        item_sub_category: {
          google_product_category_row: {
            name_en:
              'Food, Beverages & Tobacco > Beverages > Alcoholic Beverages > Hard Cider',
          },
        },
      },
      {
        name: 'House special',
        item_sub_category: {
          fb_product_category_row: { name_fr: 'Boissons > Vins' },
        },
      },
      { name: 'Impérial Brut', brand: { name: 'Moët & Chandon' } },
      { name: 'House special', item_tags: [{ tag: { name: 'whisky' } }] },
      { name: 'House special', stripe_tax_code_id: 'txcd_41020003' },
      {
        name: 'Calvet Merlot',
        description: 'A red wine.',
        item_sub_category: {
          google_product_category_row: {
            name_en:
              'Home & Garden > Kitchen & Dining > Barware > Wine Bottle Holders',
          },
        },
      },
    ];
    for (const item of items) expect(exported(item)).toBe(false);
  });

  it.each<[string, string]>([
    [
      'iPhone 17 Pro Max (Possible Replica) - Orange',
      'Orange smartphone in box.',
    ],
    ['Designer handbag', 'High quality counterfeit bag.'],
    ['Knockoff sneakers', ''],
    ['Knock-off watch', ''],
    ['Montre réplique', ''],
    ['Sac à main', 'Article de contrefaçon.'],
    ['Chaussures contrefaites', ''],
  ])('excludes replica/counterfeit listing: %s', (name, description) => {
    const item: Item = {
      name,
      description,
      item_sub_category: {
        name: 'Phones',
        item_category: { name: 'Electronics' },
      },
    };
    expect(metaFeedExclusionReason(item)).toBe('counterfeit');
    expect(exported(item)).toBe(false);
  });

  it.each([
    ['Tobacco', 'tobacco'],
    ['Cigarettes', 'tobacco'],
    ['Vape', 'tobacco'],
    ['E-cigarettes', 'tobacco'],
    ['Shisha', 'tobacco'],
    ['Tabac', 'tobacco'],
    ['Cigarettes électroniques', 'tobacco'],
    ['Weapons', 'weapons'],
    ['Firearms', 'weapons'],
    ['Ammunition', 'weapons'],
    ['Armes à feu', 'weapons'],
    ['Munitions', 'weapons'],
    ['Illicit drugs', 'drugs'],
    ['Prescription drugs', 'drugs'],
    ['Médicaments sur ordonnance', 'drugs'],
    ['Drogues', 'drugs'],
    ['Adult content', 'adult'],
    ['Sex toys', 'adult'],
    ['Contenu pour adultes', 'adult'],
    ['Jouets sexuels', 'adult'],
  ])('excludes restricted category %s', (category, reason) => {
    const byCategory: Item = {
      name: 'Special product',
      item_sub_category: { item_category: { name: category } },
    };
    const bySubcategory: Item = {
      name: 'Special product',
      item_sub_category: {
        name: category,
        item_category: { name: 'Retail & Shopping' },
      },
    };
    expect(metaFeedExclusionReason(byCategory)).toBe(reason);
    expect(metaFeedExclusionReason(bySubcategory)).toBe(reason);
    expect(exported(byCategory)).toBe(false);
    expect(exported(bySubcategory)).toBe(false);
  });

  it.each<[string, string, string]>([
    [
      'iPLAY NOVA - Cool Mint Edition',
      'Ce produit est une cigarette électronique.',
      'tobacco',
    ],
    ['Disposable vape', '', 'tobacco'],
    ['Hunting rifle', '', 'weapons'],
    ['Cannabis oil', '', 'drugs'],
    ['Tramadol 50mg', '', 'drugs'],
    ['Erotic magazine', '', 'adult'],
  ])(
    'excludes miscategorized restricted product: %s',
    (name, description, reason) => {
      expect(metaFeedExclusionReason({ name, description })).toBe(reason);
    }
  );

  it.each<[string, string]>([
    ['Non-alcoholic beer', 'A refreshing non-alcoholic beer.'],
    ['Alcohol-free wine', 'Made from grapes.'],
    ['Bière sans alcool', 'Une bière sans alcool.'],
    [
      'VIVE la VIE Merlot',
      "Un vin Merlot sans alcool, idéal pour ceux qui apprécient le goût sans les effets de l'alcool.",
    ],
    ['Hyper Malt', 'Boisson maltée non alcoolisée riche en vitamine B.'],
    ['Ginger beer', 'Spicy ginger beer served cold.'],
    ['Root beer', 'Classic sweet soda.'],
    ['Wine glass', 'Elegant glass for serving red or white wine.'],
    ['Set of wine glasses', 'Crystal glasses for wine lovers.'],
    ['Wine opener', 'Opens any wine bottle easily.'],
    ['Beer mug', 'Large mug for beer.'],
    ['Verres à vin', 'Lot de six verres pour le vin.'],
    ['Red wine vinegar', 'Vinegar for salads.'],
    [
      'iPhone 17 Pro Max - Orange',
      'Original Apple smartphone. Clean with isopropyl alcohol.',
    ],
    ['Vintage drum', 'Original ginger-colored finish.'],
    ['Vinaigre de cidre', 'Pour la cuisine.'],
    ['Bourbon vanilla extract', 'Natural vanilla.'],
    ['Wine red dress', 'Cotton dress.'],
    ['Corkscrew', 'Perfect for wine.'],
    ['Tire-bouchon', 'Pour ouvrir les bouteilles de vin.'],
    ['Beer 0.0%', ''],
    ['0.0% beer', ''],
    ['Cheese board', 'Wooden serving board. Pairs well with red wine.'],
    ['Kitchen knife', 'Stainless steel chef knife.'],
    ['Glue gun', 'Une arme à colle à chaud pour le bricolage.'],
    ['Adult diapers', 'Comfortable and absorbent.'],
    ['Data replication cable', 'Supports fast file replication.'],
    ['Authentic watch', 'This is not a replica.'],
    [
      'ASHY WOOD',
      'ASHY WOOD est un extrait de parfum. Notes de cognac et de tabac.',
    ],
    [
      'Charcoal toothpaste',
      'Élimine les taches de café, de vin, de tabac et de thé.',
    ],
    ['Spirits biscuits', 'Crispy biscuits.'],
  ])('keeps legitimate lookalike: %s', (name, description) => {
    const item: Item = { name, description };
    expect(metaFeedExclusionReason(item)).toBeNull();
    expect(exported(item)).toBe(true);
  });

  it.each([
    'Food, Beverages & Tobacco > Beverages > Soda',
    'Food, Beverages & Tobacco > Food Items > Rice',
    'Home & Garden > Kitchen & Dining > Tableware > Drinkware > Beer Glasses',
    'Furniture > Cabinets & Storage > Wine Racks',
    'Hardware > Tools > Heat Guns',
    'Health & Beauty > Health Care > Medical Tests > Drug Tests',
    'Health & Beauty > Personal Care > Cosmetics > Bath & Body > Adult Hygienic Wipes',
    'Animals & Pet Supplies > Pet Supplies > Cat Supplies > Cat Food > Non-prescription Cat Food',
    'Boissons non alcoolisées',
  ])('keeps ordinary or accessory category: %s', (category) => {
    expect(
      exported({
        name: 'Everyday product',
        item_sub_category: {
          name: category,
          google_product_category_row: { name_en: category },
        },
      })
    ).toBe(true);
  });

  it('keeps explicitly non-alcoholic drinks and accessories even under a broad alcohol category', () => {
    const sub = { name: 'Wine', item_category: { name: 'Alcohol' } };
    expect(
      exported({ name: 'Non-alcoholic wine', item_sub_category: sub })
    ).toBe(true);
    expect(exported({ name: 'Wine glasses', item_sub_category: sub })).toBe(
      true
    );
  });

  it('excludes medical rubbing alcohol under Meta commerce rules for medical products', () => {
    expect(metaFeedExclusionReason({ name: 'Rubbing alcohol 70%' })).toBe(
      'medical_alcohol'
    );
    expect(metaFeedExclusionReason({ name: 'Alcool isopropylique' })).toBe(
      'medical_alcohol'
    );
  });

  it('does not let an allowed alcohol lookalike bypass other restrictions', () => {
    expect(
      metaFeedExclusionReason({ name: 'Wine glass replica', description: '' })
    ).toBe('counterfeit');
    expect(
      metaFeedExclusionReason({
        name: 'Alcohol-free drink',
        item_sub_category: { name: 'Tobacco' },
      })
    ).toBe('tobacco');
  });

  it('omits excluded items from CSV and counts only exported rows', () => {
    const { csv, rowCount } = buildFacebookCatalogCsvFromInventories({
      inventories: [
        row({ name: 'Calvet Merlot' }, 'inv-wine'),
        row({ name: 'iPhone 17 Pro Max' }, 'inv-phone'),
        row({ name: 'iPhone (Possible Replica)' }, 'inv-replica'),
        row({ name: 'Ginger beer' }, 'inv-ginger'),
      ],
      webOrigin: 'https://rendasua.com',
    });
    expect(rowCount).toBe(2);
    expect(csv.split('\n')).toHaveLength(3);
    expect(csv).toContain('inv-phone');
    expect(csv).toContain('inv-ginger');
    expect(csv).not.toContain('inv-wine');
    expect(csv).not.toContain('inv-replica');
  });

  it('handles missing item data', () => {
    expect(metaFeedExclusionReason(null)).toBeNull();
    expect(
      metaFeedExclusionReason({ name: null, description: null })
    ).toBeNull();
  });
});
