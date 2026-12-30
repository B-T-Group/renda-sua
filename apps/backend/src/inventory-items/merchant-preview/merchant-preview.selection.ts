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
  currency?: string;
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

export function normalizePreviewCurrency(
  value: string | null | undefined
): string {
  return (value ?? '').trim().toUpperCase();
}

/** Used only to choose a fallback when the visitor's own country has no eligible items. */
const MARKET_CURRENCIES: Record<string, string> = {
  CM: 'XAF',
  GA: 'XAF',
  CG: 'XAF',
  BJ: 'XOF',
  CI: 'XOF',
  TG: 'XOF',
  CA: 'CAD',
  PH: 'PHP',
};

export const MERCHANT_PREVIEW_MIN_LOCAL = 4;

function rankEntries<T extends { candidate: MerchantPreviewCandidate }>(
  entries: T[]
): T[] {
  return [...entries].sort((a, b) => {
    const x = a.candidate;
    const y = b.candidate;
    return (
      Number(y.rank_score) - Number(x.rank_score) || x.id.localeCompare(y.id)
    );
  });
}

/** One item per business in the first passes, at most two as a last resort. */
function selectPools<T extends { candidate: MerchantPreviewCandidate }>(
  inputPools: T[][],
  limit: number
): T[] {
  const pools = inputPools.map(rankEntries);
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

  for (const pool of pools) {
    take(pool, 2, 1, 1);
    take(pool, 2, 1, limit);
    take(pool, 3, 1, limit);
    take(pool, limit, 1, limit);
  }
  for (const pool of pools) take(pool, limit, 2, limit);
  return selected;
}

/**
 * Every rendering uses a single currency.
 * - At least four local items: show only the visitor's country (fewer than eight if needed).
 * - Fewer than four: try one fallback country. A fallback in the same currency fills the
 *   gaps after the local items. A fallback in another currency replaces them entirely.
 * - If no fallback improves the selection, keep the smaller local selection.
 */
export function selectMerchantPreviewItems<
  T extends { candidate: MerchantPreviewCandidate }
>(entries: T[], country: string, limit = MERCHANT_PREVIEW_LIMIT): T[] {
  const baskets = new Map<
    string,
    { country: string; currency: string; entries: T[] }
  >();
  for (const entry of entries) {
    const currency = normalizePreviewCurrency(entry.candidate.currency);
    const key = entry.candidate.country + ':' + currency;
    let basket = baskets.get(key);
    if (!basket) {
      basket = { country: entry.candidate.country, currency, entries: [] };
      baskets.set(key, basket);
    }
    basket.entries.push(entry);
  }

  const ordered = [...baskets.values()].sort(
    (a, b) =>
      a.country.localeCompare(b.country) || a.currency.localeCompare(b.currency)
  );
  let local: T[] = [];
  let localCurrency = MARKET_CURRENCIES[country] ?? '';
  let bestLocalRank = -Infinity;
  for (const basket of ordered.filter((b) => b.country === country)) {
    const picked = selectPools([basket.entries], limit);
    const rank = picked.length
      ? Number(picked[0].candidate.rank_score)
      : -Infinity;
    if (
      picked.length > local.length ||
      (picked.length === local.length &&
        picked.length > 0 &&
        rank > bestLocalRank)
    ) {
      local = picked;
      localCurrency = basket.currency;
      bestLocalRank = rank;
    }
  }

  const minimum = Math.min(MERCHANT_PREVIEW_MIN_LOCAL, limit);
  if (local.length >= minimum) return local;

  const localPool =
    ordered.find((b) => b.country === country && b.currency === localCurrency)
      ?.entries ?? [];

  let best = local;
  const score = (picked: T[], same: boolean) => [
    picked.length >= minimum ? 1 : 0,
    same ? 1 : 0,
    picked.length,
    picked.reduce((sum, entry) => sum + Number(entry.candidate.rank_score), 0),
  ];
  let bestScore: number[] | null = null;
  for (const basket of ordered) {
    if (basket.country === country) continue;
    const same = Boolean(localCurrency) && basket.currency === localCurrency;
    const picked = selectPools(
      same ? [localPool, basket.entries] : [basket.entries],
      limit
    );
    if (picked.length <= local.length) continue;
    const current = score(picked, same);
    let better = bestScore === null;
    if (bestScore) {
      for (let i = 0; i < current.length; i++) {
        if (current[i] !== bestScore[i]) {
          better = current[i] > bestScore[i];
          break;
        }
      }
    }
    if (better) {
      best = picked;
      bestScore = current;
    }
  }
  return best;
}
