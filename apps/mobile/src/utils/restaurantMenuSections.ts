/**
 * Fixed restaurant menu sections (Samuel, 2026-12-16). Mirrors the backend list in
 * apps/backend/src/food/restaurant-menu-sections.ts. `name` is the stored subcategory
 * name (English) under "Restaurant & Cooked Food"; `en` / `fr` are what people see.
 * "Local Dishes" is the fallback and shows as "Other dishes" / "Autres plats".
 * Alcohol is a menu section only (packaged alcohol keeps its shop category), never a dish section.
 */
export interface MenuSectionDef {
  key: string;
  name: string | null;
  en: string;
  fr: string;
  dishSection: boolean;
  aliases: string[];
}

export const MENU_SECTIONS: readonly MenuSectionDef[] = [
  { key: 'breakfast', name: 'Breakfast', en: 'Breakfast', fr: 'Petits-déjeuners', dishSection: true, aliases: [] },
  { key: 'starters', name: 'Starters & Salads', en: 'Starters & Salads', fr: 'Entrées et salades', dishSection: true, aliases: [] },
  { key: 'mains', name: 'Main Dishes', en: 'Main Dishes', fr: 'Plats principaux', dishSection: true, aliases: [] },
  { key: 'grills', name: 'Grilled & BBQ', en: 'Grills & BBQ', fr: 'Grillades et BBQ', dishSection: true, aliases: [] },
  { key: 'fast_food', name: 'Fast Food', en: 'Fast Food', fr: 'Restauration rapide', dishSection: true, aliases: [] },
  { key: 'sides', name: 'Sides', en: 'Sides', fr: 'Accompagnements', dishSection: true, aliases: [] },
  { key: 'snacks', name: 'Snacks', en: 'Snacks', fr: 'Snacks', dishSection: true, aliases: [] },
  { key: 'desserts', name: 'Desserts & Pastries', en: 'Desserts & Pastries', fr: 'Desserts et pâtisseries', dishSection: true, aliases: [] },
  { key: 'drinks', name: 'Drinks & Juices', en: 'Drinks & Juices', fr: 'Boissons et jus', dishSection: true, aliases: [] },
  { key: 'alcohol', name: null, en: 'Alcohol', fr: 'Alcools', dishSection: false, aliases: [] },
  { key: 'other', name: 'Local Dishes', en: 'Other dishes', fr: 'Autres plats', dishSection: true, aliases: [] },
];

/** Stored name of the fallback section. */
export const OTHER_DISHES_SUBCATEGORY = 'Local Dishes';

/** Sections a business can file a cooked dish under, in menu order. */
export const DISH_SECTIONS: readonly MenuSectionDef[] = MENU_SECTIONS.filter((s) => s.dishSection);

function normalize(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&|\band\b|\bet\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Section for a stored subcategory name or a label (EN/FR). */
export function menuSectionFor(name: string | null | undefined): MenuSectionDef | null {
  const n = normalize(name);
  if (!n) return null;
  return (
    MENU_SECTIONS.find(
      (s) => [s.name, s.en, s.fr, ...s.aliases].some((v) => v && normalize(v) === n)
    ) ?? null
  );
}

function isFrench(language: string | null | undefined): boolean {
  return (language ?? '').toLowerCase().startsWith('fr');
}

/** Label for a stored subcategory name; unknown names are shown as they are. */
export function menuSectionLabel(name: string | null | undefined, language: string | null | undefined): string {
  const def = menuSectionFor(name);
  if (!def) return (name ?? '').trim();
  return isFrench(language) ? def.fr : def.en;
}

/**
 * Stored subcategory for a cooked dish from whatever the AI or an older draft holds:
 * a known section keeps its stored name; anything else becomes "Local Dishes".
 */
export function cookedDishSubcategory(name: string | null | undefined): string {
  const def = menuSectionFor(name);
  return def?.dishSection && def.name ? def.name : OTHER_DISHES_SUBCATEGORY;
}

/** Title of a menu section from GET /restaurants/:id/menu in the reader's language. */
export function menuSectionTitle(
  section: { name?: string | null; name_en?: string | null; name_fr?: string | null },
  language: string | null | undefined,
  otherLabel: string
): string {
  const localized = isFrench(language) ? section.name_fr : section.name_en;
  const fromName = section.name ? menuSectionLabel(section.name, language) : '';
  return localized?.trim() || fromName || otherLabel;
}

/**
 * Picker options for a cooked dish: the stored subcategory rows that are fixed dish sections,
 * in menu order, with localized labels. Other rows are left out (no free text).
 */
export function dishSectionOptions(
  rows: ReadonlyArray<{ id: number | string; name: string }>,
  language: string | null | undefined
): { id: string; label: string }[] {
  return DISH_SECTIONS.flatMap((def) => {
    const row = rows.find(
      (s) => s.name.trim().toLowerCase() === (def.name ?? '').toLowerCase()
    );
    return row ? [{ id: String(row.id), label: menuSectionLabel(def.name, language) }] : [];
  });
}
