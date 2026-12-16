import { isAlcoholItem } from '../food/drink-classification.util';
import { BOOST_DESCRIPTION_MAX, BOOST_HEADLINE_MAX, BOOST_PRIMARY_TEXT_MAX } from './boost-ai.prompts';

export interface BoostInventoryRow {
  id: string;
  computed_available_quantity?: number | null;
  item?: {
    name?: string | null;
    is_cooked_food?: boolean | null;
    stripe_tax_code_id?: string | null;
    item_sub_category?: { name?: string | null; item_category?: { name?: string | null } | null } | null;
    item_images?: Array<{ image_url?: string | null; display_url?: string | null; is_ai_cleaned?: boolean | null }> | null;
  } | null;
}

export interface BoostMediaPick {
  inventory_id: string;
  item_name: string;
  image_url: string;
}

export interface BoostCopyVariant {
  language: 'fr' | 'en';
  headline: string;
  primary_text: string;
  description: string;
}

/** Words that must never appear in boost copy (alcohol is excluded from boosts in the MVP). */
const BLOCKED_TEXT =
  /\b(alcool|alcohol|alcoholic|bi[eè]res?|beers?|vins?|wines?|whisk(e)?y|vodka|rhum|rum|gin|champagne|cognac|liqueurs?|spiritueux|cigarettes?|tabac|tobacco|vape|chicha|shisha|weapons?|armes?|drogues?|drugs?|cannabis|casino|paris sportifs)\b/i;

export function isAlcoholInventory(row: BoostInventoryRow): boolean {
  const sub = row.item?.item_sub_category;
  return isAlcoholItem({
    categoryName: sub?.item_category?.name ?? null,
    subCategoryName: sub?.name ?? null,
    stripeTaxCodeId: row.item?.stripe_tax_code_id ?? null,
  }) || BLOCKED_TEXT.test(row.item?.name ?? '');
}

export function absoluteImageUrl(url: string | null | undefined, origin: string): string | null {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${origin.replace(/\/$/, '')}${trimmed}`;
  return null;
}

/**
 * Best photos for the ad: never alcohol, in stock first, AI-cleaned photos first, cooked
 * dishes first at restaurants, one photo per item, up to `max`.
 */
export function pickBoostMedia(rows: BoostInventoryRow[], opts: { origin: string; isRestaurant?: boolean | null; max?: number }): BoostMediaPick[] {
  const max = opts.max ?? 5;
  const scored = rows
    .filter((row) => !isAlcoholInventory(row))
    .map((row, index) => {
      const img = row.item?.item_images?.[0];
      const url = absoluteImageUrl(img?.display_url || img?.image_url, opts.origin);
      const score =
        (Number(row.computed_available_quantity ?? 1) > 0 ? 4 : 0) +
        (img?.is_ai_cleaned ? 2 : 0) +
        (opts.isRestaurant && row.item?.is_cooked_food ? 2 : 0);
      return { row, url, score, index };
    })
    .filter((x) => x.url && x.row.item?.name?.trim());
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, max).map((x) => ({
    inventory_id: x.row.id,
    item_name: (x.row.item?.name ?? '').trim().slice(0, 80),
    image_url: x.url as string,
  }));
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trim()}…`;
}

/** French typography: curly apostrophe and a no-break space before : ? ! %. */
export function frenchTypography(text: string): string {
  // Only before whitespace or the end, so URLs (https://…, ?utm=…) stay intact.
  return text.replace(/'/g, '’').replace(/[ \u00a0]*([:?!%])(?=\s|$)/g, '\u00a0$1');
}

export function sanitizeVariant(v: Partial<BoostCopyVariant>, language: 'fr' | 'en', businessName: string): BoostCopyVariant {
  const fallback = templateVariant(language, businessName, []);
  let headline = clip(String(v.headline || fallback.headline), BOOST_HEADLINE_MAX);
  if (!headline.toLowerCase().includes(businessName.toLowerCase().slice(0, 12))) {
    headline = clip(fallback.headline, BOOST_HEADLINE_MAX);
  }
  const out: BoostCopyVariant = {
    language,
    headline,
    primary_text: clip(String(v.primary_text || fallback.primary_text), BOOST_PRIMARY_TEXT_MAX),
    description: clip(String(v.description || fallback.description), BOOST_DESCRIPTION_MAX),
  };
  if (language === 'fr') {
    out.headline = frenchTypography(out.headline);
    out.primary_text = frenchTypography(out.primary_text);
    out.description = frenchTypography(out.description);
  }
  return out;
}

/** Deterministic copy when the AI is unavailable. */
export function templateVariant(language: 'fr' | 'en', businessName: string, itemNames: string[]): BoostCopyVariant {
  const items = itemNames.slice(0, 3).join(', ');
  if (language === 'fr') {
    return {
      language,
      headline: `${businessName} sur Rendasua`,
      primary_text: items
        ? `Découvrez ${businessName} sur Rendasua : ${items} et plus encore. Commandez en quelques clics.`
        : `Découvrez ${businessName} sur Rendasua. Commandez en quelques clics.`,
      description: 'Commandez sur Rendasua',
    };
  }
  return {
    language,
    headline: `${businessName} on Rendasua`,
    primary_text: items
      ? `Discover ${businessName} on Rendasua: ${items} and more. Order in a few taps.`
      : `Discover ${businessName} on Rendasua. Order in a few taps.`,
    description: 'Order on Rendasua',
  };
}

/** Deterministic part of the policy pre-check (runs even when the AI is down). */
export function ruleBasedPolicyIssues(text: string, businessName = ''): string[] {
  const issues: string[] = [];
  const name = businessName.trim();
  const withoutName = name ? text.split(name).join(' ') : text;
  if (BLOCKED_TEXT.test(text)) issues.push('restricted_product_mention');
  if (/(^|[^\p{L}])\p{Lu}{5,}(?![\p{L}])/u.test(withoutName)) issues.push('all_caps');
  if ((text.match(/!/g) ?? []).length > 1) issues.push('excessive_punctuation');
  if (/\b(garanti|guaranteed|meilleur|best|n°\s?1|no\.?\s?1|100\s?%)\b/i.test(text)) issues.push('unverifiable_claim');
  if (/\b(held|protected|protégé|bloqué)\b/i.test(text)) issues.push('payment_claim');
  return issues;
}
