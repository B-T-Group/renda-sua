import { createHash } from 'crypto';
import {
  DEFAULT_FALLBACK_CATEGORY_NAME,
  DEFAULT_FALLBACK_SUB_CATEGORY_NAME,
  MAX_URL_IMPORT_PRODUCTS,
} from './url-import.constants';
import type {
  CategoryTreeNode,
  ExistingCatalogItem,
  ExistingProvenanceRow,
  ExtractedRawProduct,
  UrlImportDuplicateStatus,
} from './url-import.types';

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'referrer',
  'variant',
  'srsltid',
]);

const VARIANT_SUFFIX_REGEX =
  /(\s*[-/|]\s*|\s*\()?(size\s*[:=]?\s*[a-z0-9.]+|xs|s|m|l|xl|xxl|xxxl|\d{1,2}\s?(ml|l|g|kg|oz|gb|tb)|red|blue|green|black|white|pink|yellow|purple|orange|brown|grey|gray|beige|navy|gold|silver)\)?$/i;

const CURRENCY_ALIASES: Record<string, string> = {
  XAF: 'XAF',
  FCFA: 'XAF',
  CFA: 'XAF',
  'F CFA': 'XAF',
  XOF: 'XOF',
  CAD: 'CAD',
  'CA$': 'CAD',
  'C$': 'CAD',
  USD: 'USD',
  'US$': 'USD',
  EUR: 'EUR',
  '€': 'EUR',
  GBP: 'GBP',
  '£': 'GBP',
  CDF: 'CDF',
  FC: 'CDF',
  NGN: 'NGN',
  '₦': 'NGN',
  GHS: 'GHS',
  '₵': 'GHS',
  KES: 'KES',
  KSH: 'KES',
  ZAR: 'ZAR',
  MAD: 'MAD',
  TND: 'TND',
  DZD: 'DZD',
};

export function normalizeText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeProductNameForGrouping(name: string): string {
  let current = name.trim();
  for (let i = 0; i < 2; i++) {
    const stripped = current.replace(VARIANT_SUFFIX_REGEX, '').trim();
    if (stripped.length >= 3 && stripped !== current) {
      current = stripped;
    } else {
      break;
    }
  }
  return normalizeText(current);
}

export function canonicalizeUrl(
  rawUrl: string | null | undefined,
  baseUrl?: string
): string | null {
  if (!rawUrl) return null;
  try {
    const u = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    u.hostname = u.hostname.toLowerCase();
    const kept: Array<[string, string]> = [];
    for (const [k, v] of u.searchParams.entries()) {
      if (!TRACKING_QUERY_PARAMS.has(k.toLowerCase())) {
        kept.push([k, v]);
      }
    }
    kept.sort(([a], [b]) => a.localeCompare(b));
    u.search = '';
    for (const [k, v] of kept) u.searchParams.append(k, v);
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    return u.protocol + '//' + u.host + pathname + u.search;
  } catch {
    return null;
  }
}

export function computeProductFingerprint(params: {
  productUrl?: string | null;
  sku?: string | null;
  name: string;
  brand?: string | null;
  sourceUrl: string;
}): string {
  const canonicalSource = canonicalizeUrl(params.sourceUrl) ?? params.sourceUrl;
  const canonicalProduct = canonicalizeUrl(params.productUrl, params.sourceUrl);
  const normalizedSku = params.sku ? params.sku.trim().toLowerCase() : '';
  const groupedName = normalizeProductNameForGrouping(params.name);
  const normalizedBrand = normalizeText(params.brand);

  let host = '';
  try {
    host = new URL(params.sourceUrl).hostname.toLowerCase();
  } catch {
    host = '';
  }

  let key: string;
  if (canonicalProduct && canonicalProduct !== canonicalSource) {
    key = 'url:' + canonicalProduct;
  } else if (normalizedSku) {
    key = 'sku:' + host + ':' + normalizedSku;
  } else {
    key = 'name:' + host + ':' + normalizedBrand + ':' + groupedName;
  }

  return createHash('sha256').update(key).digest('hex');
}

export interface DeduplicatedRawProduct extends ExtractedRawProduct {
  fingerprint: string;
  variantCount: number;
}

export function deduplicateIntraPageProducts(
  rawProducts: ExtractedRawProduct[],
  sourceUrl: string,
  maxProducts = MAX_URL_IMPORT_PRODUCTS
): {
  products: DeduplicatedRawProduct[];
  totalFoundBeforeCap: number;
  removedIntraPageDuplicates: number;
  truncatedByCap: boolean;
} {
  const groups = new Map<string, DeduplicatedRawProduct>();
  let removedIntraPageDuplicates = 0;

  for (const raw of rawProducts) {
    const cleanName = raw.name?.trim();
    if (!cleanName) continue;

    const fingerprint = computeProductFingerprint({
      productUrl: raw.productUrl,
      sku: raw.sku,
      name: cleanName,
      brand: raw.brand,
      sourceUrl,
    });

    const grouped = normalizeProductNameForGrouping(cleanName);
    const nameKey = 'ng:' + normalizeText(raw.brand) + ':' + grouped;
    const existingKey = groups.has(fingerprint)
      ? fingerprint
      : groups.has(nameKey)
        ? nameKey
        : null;

    if (existingKey) {
      removedIntraPageDuplicates++;
      const existing = groups.get(existingKey)!;
      existing.variantCount += 1;
      if (!existing.imageUrl && raw.imageUrl) existing.imageUrl = raw.imageUrl;
      if (!existing.description && raw.description) existing.description = raw.description;
      if (existing.price == null && raw.price != null) existing.price = raw.price;
      if (!existing.currency && raw.currency) existing.currency = raw.currency;
      if (!existing.brand && raw.brand) existing.brand = raw.brand;
      if (!existing.categoryHint && raw.categoryHint) {
        existing.categoryHint = raw.categoryHint;
      }
      if (!existing.sku && raw.sku) existing.sku = raw.sku;
      if (existing.weight == null && raw.weight != null) {
        existing.weight = raw.weight;
        existing.weightUnit = raw.weightUnit;
      }
      if (!existing.dimensions && raw.dimensions)
        existing.dimensions = raw.dimensions;
      if (!existing.color && raw.color) existing.color = raw.color;
      if (!existing.model && raw.model) existing.model = raw.model;
      if (existing.isUsed == null && raw.isUsed != null)
        existing.isUsed = raw.isUsed;
      continue;
    }

    const entry: DeduplicatedRawProduct = {
      ...raw,
      name: cleanName,
      fingerprint,
      variantCount: 1,
    };
    groups.set(fingerprint, entry);
    if (grouped.length >= 3) {
      groups.set(nameKey, entry);
    }
  }

  const unique: DeduplicatedRawProduct[] = [];
  const seen = new Set<DeduplicatedRawProduct>();
  for (const val of groups.values()) {
    if (!seen.has(val)) {
      seen.add(val);
      unique.push(val);
    }
  }

  const totalFoundBeforeCap = unique.length;
  const truncatedByCap = totalFoundBeforeCap > maxProducts;
  const capped = unique.slice(0, maxProducts);

  return {
    products: capped,
    totalFoundBeforeCap,
    removedIntraPageDuplicates,
    truncatedByCap,
  };
}

export function normalizeCurrencyCode(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;
  if (CURRENCY_ALIASES[cleaned]) return CURRENCY_ALIASES[cleaned];
  if (/^[A-Z]{3}$/.test(cleaned)) return cleaned;
  return null;
}

export function resolveCurrencyAndPrice(params: {
  extractedPrice: number | null | undefined;
  extractedCurrency: string | null | undefined;
  businessCurrency: string;
}): {
  extractedPrice: number | null;
  extractedCurrency: string | null;
  businessCurrency: string;
  currencyMatch: boolean;
  prefillPrice: number | null;
} {
  const businessCurrency = (params.businessCurrency || 'XAF').trim().toUpperCase();
  const extractedCurrency = normalizeCurrencyCode(params.extractedCurrency);
  const extractedPrice =
    typeof params.extractedPrice === 'number' &&
    Number.isFinite(params.extractedPrice) &&
    params.extractedPrice > 0
      ? Math.round(params.extractedPrice * 100) / 100
      : null;

  const currencyMatch = Boolean(
    extractedCurrency && extractedCurrency === businessCurrency
  );
  const prefillPrice =
    currencyMatch && extractedPrice !== null ? extractedPrice : null;

  return {
    extractedPrice,
    extractedCurrency,
    businessCurrency,
    currencyMatch,
    prefillPrice,
  };
}

function tokenJaccard(a: string, b: string): number {
  const tokensA = new Set(a.split(' ').filter((t) => t.length >= 2));
  const tokensB = new Set(b.split(' ').filter((t) => t.length >= 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function classifyCatalogDuplicate(params: {
  fingerprint: string;
  name: string;
  sku?: string | null;
  provenanceRows: ExistingProvenanceRow[];
  catalogItems: ExistingCatalogItem[];
}): {
  duplicateStatus: UrlImportDuplicateStatus;
  existingItemId: string | null;
  existingItemName: string | null;
  duplicateReason: 'provenance' | 'sku' | 'exact_name' | 'similar_name' | null;
} {
  const provMatch = params.provenanceRows.find(
    (r) => r.fingerprint === params.fingerprint
  );
  if (provMatch) {
    const linked = provMatch.item_id
      ? params.catalogItems.find((i) => i.id === provMatch.item_id)
      : null;
    return {
      duplicateStatus: 'exact',
      existingItemId: provMatch.item_id,
      existingItemName: linked?.name ?? provMatch.extracted_name ?? null,
      duplicateReason: 'provenance',
    };
  }

  const normalizedSku = params.sku?.trim().toLowerCase() ?? '';
  if (normalizedSku) {
    const skuItem = params.catalogItems.find(
      (i) => i.sku && i.sku.trim().toLowerCase() === normalizedSku
    );
    if (skuItem) {
      return {
        duplicateStatus: 'exact',
        existingItemId: skuItem.id,
        existingItemName: skuItem.name,
        duplicateReason: 'sku',
      };
    }
    const skuProv = params.provenanceRows.find(
      (r) => r.sku && r.sku.trim().toLowerCase() === normalizedSku
    );
    if (skuProv) {
      return {
        duplicateStatus: 'exact',
        existingItemId: skuProv.item_id,
        existingItemName: skuProv.extracted_name ?? null,
        duplicateReason: 'sku',
      };
    }
  }

  const exactNorm = params.name.trim().toLowerCase();
  const exactNameItem = params.catalogItems.find(
    (i) => (i.normalized_name ?? i.name.trim().toLowerCase()) === exactNorm
  );
  if (exactNameItem) {
    return {
      duplicateStatus: 'exact',
      existingItemId: exactNameItem.id,
      existingItemName: exactNameItem.name,
      duplicateReason: 'exact_name',
    };
  }

  const candNorm = normalizeText(params.name);
  if (candNorm.length >= 4) {
    let bestItem: ExistingCatalogItem | null = null;
    let bestScore = 0;
    for (const item of params.catalogItems) {
      const itemNorm = normalizeText(item.name);
      if (!itemNorm || itemNorm.length < 4) continue;
      if (itemNorm === candNorm) {
        return {
          duplicateStatus: 'exact',
          existingItemId: item.id,
          existingItemName: item.name,
          duplicateReason: 'exact_name',
        };
      }
      const jaccard = tokenJaccard(candNorm, itemNorm);
      const containsMatch =
        (itemNorm.includes(candNorm) || candNorm.includes(itemNorm)) &&
        Math.min(itemNorm.length, candNorm.length) /
          Math.max(itemNorm.length, candNorm.length) >=
          0.75;
      const score = containsMatch ? Math.max(jaccard, 0.78) : jaccard;
      if (score >= 0.72 && score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }
    if (bestItem) {
      return {
        duplicateStatus: 'similar',
        existingItemId: bestItem.id,
        existingItemName: bestItem.name,
        duplicateReason: 'similar_name',
      };
    }
  }

  return {
    duplicateStatus: 'none',
    existingItemId: null,
    existingItemName: null,
    duplicateReason: null,
  };
}

export function mapCategoryHint(
  hint: string | null | undefined,
  categoryTree: CategoryTreeNode[]
): { categoryName: string; subCategoryName: string } {
  const fallback = {
    categoryName: DEFAULT_FALLBACK_CATEGORY_NAME,
    subCategoryName: DEFAULT_FALLBACK_SUB_CATEGORY_NAME,
  };
  const normHint = normalizeText(hint);
  if (!normHint || !categoryTree.length) return fallback;

  for (const cat of categoryTree) {
    for (const sub of cat.item_sub_categories ?? []) {
      if (normalizeText(sub.name) === normHint) {
        return { categoryName: cat.name, subCategoryName: sub.name };
      }
    }
  }

  for (const cat of categoryTree) {
    if (normalizeText(cat.name) === normHint) {
      const firstSub = cat.item_sub_categories?.[0];
      if (firstSub) {
        return { categoryName: cat.name, subCategoryName: firstSub.name };
      }
    }
  }

  let best: { categoryName: string; subCategoryName: string; score: number } | null =
    null;
  for (const cat of categoryTree) {
    for (const sub of cat.item_sub_categories ?? []) {
      const subNorm = normalizeText(sub.name);
      const combinedNorm = normalizeText(cat.name + ' ' + sub.name);
      const score = Math.max(
        tokenJaccard(normHint, subNorm),
        tokenJaccard(normHint, combinedNorm),
        subNorm.length >= 4 && normHint.includes(subNorm) ? 0.65 : 0
      );
      if (score >= 0.45 && (!best || score > best.score)) {
        best = { categoryName: cat.name, subCategoryName: sub.name, score };
      }
    }
  }

  return best
    ? { categoryName: best.categoryName, subCategoryName: best.subCategoryName }
    : fallback;
}
