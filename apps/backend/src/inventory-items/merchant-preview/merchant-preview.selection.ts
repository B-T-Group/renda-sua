/** Exact normalized category allowlist for the public merchant landing-page preview. */
export const MERCHANT_PREVIEW_CATEGORY_GROUPS: Record<string, string[]> = {
  fashion: [
    'vetements',
    'vetements de sport',
    'vetements pour bebe',
    'vetements bebe',
    'vetements pour bebes',
    'vetements pour enfants',
    'vetements pour hommes',
    'vetements pour femmes',
    'vetements et accessoires',
    'chaussures',
    'chaussures de sport',
    'shoes',
    'clothing',
    'clothes',
    'fashion',
    'mode',
    'robes',
    'robe',
    'dresses',
    'sacs',
    'sacs a main',
    'sac',
    'bags',
    'handbags',
    'montres',
    'watches',
    'bijoux',
    'jewelry',
    'jewellery',
    'accessoires de mode',
    'fashion accessories',
    'lunettes',
    'sunglasses',
    'chapeaux',
    'ceintures',
    'hauts',
    'vestes',
    'sac a dos',
    'sacs a dos',
  ],
  beauty: [
    'parfum',
    'parfums',
    'perfume',
    'perfumes',
    'fragrances',
    'soins de la peau',
    'soins pour la peau',
    'skincare',
    'skin care',
    'produits de beaute',
    'beaute',
    'beauty',
    'cosmetiques',
    'cosmetics',
    'perruques',
    'wigs',
    'soins capillaires',
    'extensions de cheveux',
    'hair extensions',
    'health & beauty',
    'beaute et soins personnels',
    'beaute & coiffure',
    'beaute et soins de la peau pour homme',
    'maquillage',
    'makeup',
    'masques pour le visage',
    'cheveux',
    'soins corporels',
    'soins du corps',
    'beaute et parfums',
    'ongles',
    'beaute et coiffure',
    'sante et beaute',
    'hair care',
  ],
  electronics: [
    'electronique',
    'electronics',
    'telephones',
    'telephone',
    'smartphone',
    'smartphones',
    'phones',
    'mobile phones',
    'telephone portable',
    'audio & home theater',
    'ordinateurs portables',
    'laptops',
    'ecouteurs',
    'headphones',
    'montres connectees',
    'montres intelligentes',
    'smartwatches',
    'speakers',
    'haut-parleurs',
    'tablette',
    'tablettes',
    'tablets',
    'gaming',
    'console de jeux video',
    'audio',
    'informatique',
  ],
  home: [
    'decoration',
    'decor',
    'home decor',
    'meubles',
    'furniture',
    'mobilier',
    'artisanat',
    'eclairage',
    'lighting',
    'luminaires',
    'vaisselle',
    'kitchenware',
    'decoration artisanale',
    'literie',
    'meubles de salon',
    'tapis',
    'ceramique',
    'decoration murale',
    'decoration interieure',
    'rideaux',
    'horloges',
    'diffuseurs',
    'maison et cuisine',
    'maison',
    'home & kitchen',
    'kitchen appliances',
    'appareils de cuisine',
    'jouets',
    'toys',
  ],
  food: [
    'restaurant & cooked food',
    'restaurant',
    'plats',
    'prepared food',
    'food',
    'aliments',
    'alimentation',
    'breads',
    'snacks',
    'biscuits',
    'boissons',
    'boisson',
    'beverages',
    'drinks',
    'food & beverages',
    'aliments et boissons',
    'gateaux',
    'cakes',
    'patisserie',
    'bakery',
    'desserts',
  ],
};

export const MERCHANT_PREVIEW_CATEGORIES: Record<string, string> =
  Object.fromEntries(
    Object.entries(MERCHANT_PREVIEW_CATEGORY_GROUPS).flatMap(([group, names]) =>
      names.map((name) => [name, group])
    )
  );

export const MERCHANT_PREVIEW_LIMIT = 8;

export interface MerchantPreviewCandidate {
  id: string;
  item_id: string;
  business_id: string;
  business_name: string;
  country: string;
  category_group: string;
  category: string;
  subcategory: string;
  image_id: string;
  image_url: string;
  name: string;
  quality: number;
  rank_score: number;
  perceptual_hash: string | null;
  content_hash: string | null;
}

export function normalizePreviewText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Local market first, then other markets to fill a sparse preview.
 * One item per business in the first passes, at most two as a last resort.
 */
export function selectMerchantPreviewItems<
  T extends { candidate: MerchantPreviewCandidate }
>(entries: T[], country: string, limit = MERCHANT_PREVIEW_LIMIT): T[] {
  const sorted = [...entries].sort((a, b) => {
    const x = a.candidate;
    const y = b.candidate;
    const local = Number(y.country === country) - Number(x.country === country);
    return (
      local ||
      Number(y.rank_score) - Number(x.rank_score) ||
      x.id.localeCompare(y.id)
    );
  });
  const selected: T[] = [];
  const businesses = new Map<string, number>();
  const groups = new Map<string, number>();
  const categories = new Map<string, number>();
  const subcategories = new Map<string, number>();
  const items = new Set<string>();
  const names = new Set<string>();
  const images = new Set<string>();
  const count = (map: Map<string, number>, key: string) => map.get(key) ?? 0;
  const bump = (map: Map<string, number>, key: string) =>
    map.set(key, count(map, key) + 1);
  const businessKeys = (c: MerchantPreviewCandidate) => {
    const name = normalizePreviewText(c.business_name);
    return name
      ? ['id:' + c.business_id, 'name:' + name]
      : ['id:' + c.business_id];
  };
  const imageKeys = (c: MerchantPreviewCandidate) => [
    'url:' + c.image_url,
    ...(c.content_hash ? ['content:' + c.content_hash] : []),
    ...(c.perceptual_hash ? ['hash:' + c.perceptual_hash] : []),
  ];

  const take = (
    pool: T[],
    groupCap: number,
    businessCap: number,
    detailCap: number
  ) => {
    for (const entry of pool) {
      if (selected.length >= limit) return;
      const c = entry.candidate;
      const name = normalizePreviewText(c.name);
      const bKeys = businessKeys(c);
      const iKeys = imageKeys(c);
      const category = normalizePreviewText(c.category);
      const subcategory =
        c.category_group + ':' + normalizePreviewText(c.subcategory);
      if (
        items.has(c.item_id) ||
        names.has(name) ||
        iKeys.some((k) => images.has(k))
      )
        continue;
      if (bKeys.some((k) => count(businesses, k) >= businessCap)) continue;
      if (count(groups, c.category_group) >= groupCap) continue;
      if (
        count(categories, category) >= detailCap ||
        count(subcategories, subcategory) >= detailCap
      )
        continue;
      selected.push(entry);
      bKeys.forEach((k) => bump(businesses, k));
      bump(groups, c.category_group);
      bump(categories, category);
      bump(subcategories, subcategory);
      items.add(c.item_id);
      names.add(name);
      iKeys.forEach((k) => images.add(k));
    }
  };

  const local = sorted.filter((e) => e.candidate.country === country);
  const other = sorted.filter((e) => e.candidate.country !== country);
  for (const pool of [local, other]) {
    take(pool, 2, 1, 1);
    take(pool, 2, 1, limit);
    take(pool, 3, 1, limit);
    take(pool, limit, 1, limit);
  }
  for (const pool of [local, other]) take(pool, limit, 2, limit);
  return selected;
}
