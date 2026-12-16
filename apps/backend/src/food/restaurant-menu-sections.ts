import { FOOD_SUB_CATEGORY_NAME } from './food.constants';

/**
 * Fixed restaurant menu sections (Samuel, 2026-12-16). A section is a subcategory of
 * "Restaurant & Cooked Food", except Alcohol, which only collects packaged alcohol that
 * keeps its shop category (drinks and alcohol are never moved under cooked food).
 *
 * `subCategoryName` is the database name (English); clients show `en` / `fr`.
 * "Local Dishes" stays the fallback row and is shown as "Other dishes" / "Autres plats".
 */
export type RestaurantMenuSectionKey =
  | 'breakfast'
  | 'starters'
  | 'mains'
  | 'grills'
  | 'fast_food'
  | 'sides'
  | 'snacks'
  | 'desserts'
  | 'drinks'
  | 'alcohol'
  | 'other';

export interface RestaurantMenuSectionDef {
  key: RestaurantMenuSectionKey;
  /** Subcategory row name under "Restaurant & Cooked Food" (null: no cooked row). */
  subCategoryName: string | null;
  en: string;
  fr: string;
  order: number;
  /** A business may file a cooked dish under this section. */
  dishSection: boolean;
  /** Other names (EN/FR, older seeds) that mean this section. Compared case/accents-insensitively. */
  aliases: string[];
}

export const RESTAURANT_MENU_OTHER_SECTION: RestaurantMenuSectionDef = {
  key: 'other',
  subCategoryName: FOOD_SUB_CATEGORY_NAME,
  en: 'Other dishes',
  fr: 'Autres plats',
  order: 999,
  dishSection: true,
  aliases: ['Other dishes', 'Autres plats', 'Other', 'Autres', 'Plats locaux'],
};

export const RESTAURANT_MENU_SECTIONS: readonly RestaurantMenuSectionDef[] = [
  {
    key: 'breakfast',
    subCategoryName: 'Breakfast',
    en: 'Breakfast',
    fr: 'Petits-déjeuners',
    order: 10,
    dishSection: true,
    aliases: ['Petits-déjeuners', 'Petit-déjeuner', 'Petit déjeuner', 'Breakfasts'],
  },
  {
    key: 'starters',
    subCategoryName: 'Starters & Salads',
    en: 'Starters & Salads',
    fr: 'Entrées et salades',
    order: 20,
    dishSection: true,
    aliases: ['Entrées et salades', 'Starters', 'Salads', 'Entrées', 'Salades', 'Appetizers'],
  },
  {
    key: 'mains',
    subCategoryName: 'Main Dishes',
    en: 'Main Dishes',
    fr: 'Plats principaux',
    order: 30,
    dishSection: true,
    aliases: ['Plats principaux', 'Plat principal', 'Main Dish', 'Mains', 'Main Course', 'Main Courses'],
  },
  {
    key: 'grills',
    subCategoryName: 'Grilled & BBQ',
    en: 'Grills & BBQ',
    fr: 'Grillades et BBQ',
    order: 40,
    dishSection: true,
    aliases: ['Grills & BBQ', 'Grillades et BBQ', 'Grillades', 'Grill', 'Grills', 'BBQ', 'Barbecue'],
  },
  {
    key: 'fast_food',
    subCategoryName: 'Fast Food',
    en: 'Fast Food',
    fr: 'Restauration rapide',
    order: 50,
    dishSection: true,
    aliases: ['Restauration rapide', 'Fast-food'],
  },
  {
    key: 'sides',
    subCategoryName: 'Sides',
    en: 'Sides',
    fr: 'Accompagnements',
    order: 60,
    dishSection: true,
    aliases: ['Accompagnements', 'Accompagnement', 'Side dishes', 'Side'],
  },
  {
    key: 'snacks',
    subCategoryName: 'Snacks',
    en: 'Snacks',
    fr: 'Snacks',
    order: 70,
    dishSection: true,
    aliases: ['Snack', 'En-cas', 'Amuse-bouches'],
  },
  {
    key: 'desserts',
    subCategoryName: 'Desserts & Pastries',
    en: 'Desserts & Pastries',
    fr: 'Desserts et pâtisseries',
    order: 80,
    dishSection: true,
    aliases: ['Desserts et pâtisseries', 'Desserts', 'Dessert', 'Pastries', 'Pâtisseries'],
  },
  {
    key: 'drinks',
    subCategoryName: 'Drinks & Juices',
    en: 'Drinks & Juices',
    fr: 'Boissons et jus',
    order: 90,
    dishSection: true,
    aliases: ['Boissons et jus', 'Drinks', 'Juices', 'Boissons', 'Jus', 'Beverages'],
  },
  {
    key: 'alcohol',
    subCategoryName: null,
    en: 'Alcohol',
    fr: 'Alcools',
    order: 100,
    dishSection: false,
    aliases: ['Alcools', 'Alcool'],
  },
  RESTAURANT_MENU_OTHER_SECTION,
];

/** Subcategory names a cooked dish may be filed under, in menu order ("Local Dishes" last). */
export const COOKED_DISH_SUBCATEGORY_NAMES: readonly string[] = RESTAURANT_MENU_SECTIONS.filter(
  (s) => s.dishSection && s.subCategoryName
).map((s) => s.subCategoryName as string);

/** Lowercase, accents stripped, "&"/"and"/"et" and punctuation folded to single spaces. */
export function normalizeSectionName(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, ' ')
    .replace(/&|\band\b|\bet\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const BY_NAME = new Map<string, RestaurantMenuSectionDef>();
for (const def of RESTAURANT_MENU_SECTIONS) {
  for (const name of [def.subCategoryName, def.en, def.fr, ...def.aliases]) {
    if (name) BY_NAME.set(normalizeSectionName(name), def);
  }
}

export function menuSectionByKey(key: string | null | undefined): RestaurantMenuSectionDef | null {
  return RESTAURANT_MENU_SECTIONS.find((s) => s.key === key) ?? null;
}

/** Section for a subcategory name (exact after normalising, incl. EN/FR labels and aliases). */
export function menuSectionForSubcategory(
  name: string | null | undefined
): RestaurantMenuSectionDef | null {
  const norm = normalizeSectionName(name);
  return norm ? BY_NAME.get(norm) ?? null : null;
}

/** Ordered keyword hints for names the model or an older app invents. First hit wins. */
const KEYWORD_HINTS: Array<[RegExp, RestaurantMenuSectionKey]> = [
  [/\b(breakfast|petit|dejeuner|brunch|omelet+e?)\b/, 'breakfast'],
  [/\b(dessert|desserts|pastr|patisser|cake|gateau|crepe|donut|beignet sucre|eclair|sweet)/, 'desserts'],
  [/\b(juice|juices|jus|drink|drinks|boisson|boissons|smoothie|bissap|beverage)/, 'drinks'],
  [/\b(grill|grille|grillade|bbq|barbecue|brais|braise|brochette|soya|suya)/, 'grills'],
  [/\b(fast|burger|pizza|shawarma|sandwich|tacos?|hot dog|nugget)/, 'fast_food'],
  [/\b(starter|salad|salade|entree|appetizer|soup|soupe)/, 'starters'],
  [/\b(side|sides|accompagnement|frites|fries|plantain|miondo|baton)/, 'sides'],
  [/\b(snack|snacks|en cas|amuse)/, 'snacks'],
  [/\b(main|mains|plat|plats|principal|cuisine|dish|dishes|local|traditional|meal|repas)/, 'mains'],
];

/**
 * Canonical cooked-dish subcategory name for any text a client or the model sends:
 * an exact/alias match first, then keyword hints, else the "Local Dishes" fallback.
 * Never returns Alcohol (alcohol is not a cooked dish) and never invents a new name.
 */
export function clampCookedDishSubcategoryName(name: string | null | undefined): string {
  const exact = menuSectionForSubcategory(name);
  if (exact?.dishSection && exact.subCategoryName) return exact.subCategoryName;
  const norm = normalizeSectionName(name);
  if (norm) {
    for (const [re, key] of KEYWORD_HINTS) {
      if (re.test(norm)) {
        const def = menuSectionByKey(key);
        if (def?.dishSection && def.subCategoryName) return def.subCategoryName;
      }
    }
  }
  return RESTAURANT_MENU_OTHER_SECTION.subCategoryName as string;
}

/**
 * Vision-prompt block for items added at a restaurant location. Section names stay in
 * English so they match the database; clients show the EN/FR labels.
 */
export function restaurantMenuPromptBlock(): string {
  return [
    'This item is being added to a RESTAURANT menu.',
    `- A prepared dish or meal (including freshly made juices) is cooked food: set isFoodItem true, categoryName "Restaurant & Cooked Food", and subCategoryName ONLY one of: ${COOKED_DISH_SUBCATEGORY_NAMES.join(', ')}. Never invent a new subcategory. If unsure between sections, use "Main Dishes".`,
    '- Bottled or canned drinks (soda, water, packaged juice, beer, wine, spirits) are NOT cooked food: set isFoodItem false and keep a normal beverage category from the platform catalog (alcohol stays an alcohol category).',
  ].join('\n');
}

/** True when the name is already one of the fixed cooked-dish subcategories. */
export function isFixedCookedDishSubcategory(name: string | null | undefined): boolean {
  const def = menuSectionForSubcategory(name);
  return Boolean(def?.dishSection && def.subCategoryName && normalizeSectionName(def.subCategoryName) === normalizeSectionName(name));
}
