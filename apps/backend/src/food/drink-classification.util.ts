/**
 * Drinks and alcohol keep their shop categories (Samuel, 2026-12-16). These rules recognise
 * them from category / subcategory names (EN and FR, including AI-made names such as
 * "Boissons", "Alcools", "Beverages > Wine") and from alcohol Stripe tax codes.
 *
 * Used by restaurant menus (Drinks & Juices and Alcohol sections) and by the checkout
 * legal-drinking-age confirmation, so both agree on what counts as alcohol.
 */

/** Stripe tax codes for packaged alcoholic beverages (beer/malt, spirits, wine). */
export const ALCOHOL_STRIPE_TAX_CODES: readonly string[] = [
  'txcd_41020001',
  'txcd_41020002',
  'txcd_41020003',
];

/** Postgres ARE (Hasura _iregex). \y is a word boundary. Kept broad; classifyDrink decides. */
export const DRINK_OR_ALCOHOL_NAME_IREGEX =
  '\\y(alcool|alcools|alcoolis|alcohol|alcoholic|wines?|vins?|whisk(e)?y|rhum|rum|beers?|bi[eè]res?|spirits?|spiritueux|liqueurs?|vodka|gin|champagnes?|cognac|brandy|tequila|liquor|boissons?|beverages?|drinks?|juices?|jus|sodas?|soft)';

const NON_ALCOHOLIC = /\b(non|sans|zero|0)[\s-]*(alco|alcool|alcohol)|\b(ginger|root) beer/;
const ALCOHOL =
  /\b(alcool|alcools|alcoolise|alcoolisee|alcoolisees|alcoolises|alcohol|alcoholic|wine|wines|vin|vins|whisky|whiskey|rhum|rum|beer|beers|biere|bieres|spirit|spirits|spiritueux|liqueur|liqueurs|vodka|gin|champagne|champagnes|cognac|brandy|tequila|liquor)\b/;
const DRINK =
  /\b(boisson|boissons|beverage|beverages|drink|drinks|juice|juices|jus|soda|sodas|soft)\b/;
/** Drink accessories and appliances are not drinks ("Accessoires de boisson"). */
const NOT_A_DRINK =
  /\b(accessoire|accessoires|accessory|accessories|verre|verres|glass|glasses|ustensile|ustensiles|machine|machines|appareil|appareils|bouteilles? vides?|opener|tire bouchon|shaker)\b/;
/** A category that mixes food and drinks ("Aliments et Boissons") is not a drink category by itself. */
const FOOD_WORDS = /\b(aliment|aliments|alimentation|food|foods|epicerie|grocery|groceries|nourriture|snack|snacks|cuisine|cooked)\b/;

function norm(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function alcoholic(text: string): boolean {
  return ALCOHOL.test(text) && !NON_ALCOHOLIC.test(text);
}

export type DrinkKind = 'alcohol' | 'drink';

/**
 * 'alcohol' when the item carries an alcohol tax code or its subcategory/category names
 * alcohol (a non-alcoholic label wins); 'drink' for other beverages; null otherwise.
 * The subcategory decides first; a category only counts when it is a pure drink category.
 */
export function classifyDrink(input: {
  categoryName?: string | null;
  subCategoryName?: string | null;
  stripeTaxCodeId?: string | null;
}): DrinkKind | null {
  const code = input.stripeTaxCodeId?.trim();
  if (code && ALCOHOL_STRIPE_TAX_CODES.includes(code)) return 'alcohol';
  const sub = norm(input.subCategoryName);
  const cat = norm(input.categoryName);
  if (NOT_A_DRINK.test(sub) || NOT_A_DRINK.test(cat)) return null;
  if (sub) {
    if (NON_ALCOHOLIC.test(sub)) return 'drink';
    if (alcoholic(sub)) return 'alcohol';
    if (DRINK.test(sub)) return 'drink';
  }
  if (cat && !FOOD_WORDS.test(cat)) {
    if (NON_ALCOHOLIC.test(cat)) return 'drink';
    if (alcoholic(cat)) return 'alcohol';
    if (DRINK.test(cat)) return 'drink';
  }
  return null;
}

export function isAlcoholItem(input: Parameters<typeof classifyDrink>[0]): boolean {
  return classifyDrink(input) === 'alcohol';
}

/**
 * Hasura filter for candidate drink/alcohol rows (final say: classifyDrink). Bounded by the
 * caller's location filter (idx_business_inventory_location), so no extra index is needed.
 */
export function drinkCandidateWhere(): Record<string, unknown> {
  return {
    _or: [
      { item: { stripe_tax_code_id: { _in: [...ALCOHOL_STRIPE_TAX_CODES] } } },
      { item: { item_sub_category: { name: { _iregex: DRINK_OR_ALCOHOL_NAME_IREGEX } } } },
      {
        item: {
          item_sub_category: {
            item_category: { name: { _iregex: DRINK_OR_ALCOHOL_NAME_IREGEX } },
          },
        },
      },
    ],
  };
}
