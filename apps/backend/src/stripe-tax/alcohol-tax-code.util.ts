import { classifyDrink } from '../food/drink-classification.util';
import {
  STRIPE_TAX_CODE_ALCOHOL_BEER,
  STRIPE_TAX_CODE_ALCOHOL_SPIRITS,
  STRIPE_TAX_CODE_ALCOHOL_WINE,
} from './stripe-tax.constants';

const WINE = /\b(wine|wines|vin|vins|champagne|champagnes|prosecco|cava|rose|bordeaux|merlot|cabernet|sauvignon|chardonnay|sangria)\b/;
const BEER = /\b(beer|beers|biere|bieres|lager|ale|stout|malt|cidre|cider|33 ?cl|65 ?cl)\b/;

function norm(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export interface AlcoholTaxInput {
  categoryName?: string | null;
  subCategoryName?: string | null;
  itemName?: string | null;
  stripeTaxCodeId?: string | null;
}

/**
 * Stripe tax code for an alcohol item, or null when the item is not alcohol.
 * Subcategory decides first, then the item name, then the category: wine → txcd_41020003,
 * beer / malt / cider → txcd_41020001, anything else (whisky, rum, generic "Alcools") →
 * spirits txcd_41020002.
 */
export function alcoholStripeTaxCode(input: AlcoholTaxInput): string | null {
  if (
    classifyDrink({
      categoryName: input.categoryName,
      subCategoryName: input.subCategoryName,
      stripeTaxCodeId: input.stripeTaxCodeId,
    }) !== 'alcohol'
  ) {
    return null;
  }
  for (const text of [input.subCategoryName, input.itemName, input.categoryName].map(norm)) {
    if (!text) continue;
    if (WINE.test(text)) return STRIPE_TAX_CODE_ALCOHOL_WINE;
    if (BEER.test(text)) return STRIPE_TAX_CODE_ALCOHOL_BEER;
  }
  return STRIPE_TAX_CODE_ALCOHOL_SPIRITS;
}
