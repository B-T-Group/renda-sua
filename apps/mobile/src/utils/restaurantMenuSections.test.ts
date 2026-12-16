import { describe, expect, it } from 'vitest';
import {
  cookedDishSubcategory,
  DISH_SECTIONS,
  MENU_SECTIONS,
  menuSectionLabel,
  menuSectionTitle,
} from './restaurantMenuSections';

describe('restaurant menu sections', () => {
  it('keeps the fixed order with Alcohol and Other dishes last', () => {
    expect(MENU_SECTIONS.map((s) => s.en)).toEqual([
      'Breakfast',
      'Starters & Salads',
      'Main Dishes',
      'Grills & BBQ',
      'Fast Food',
      'Sides',
      'Snacks',
      'Desserts & Pastries',
      'Drinks & Juices',
      'Alcohol',
      'Other dishes',
    ]);
  });

  it('never offers Alcohol as a dish section', () => {
    expect(DISH_SECTIONS.map((s) => s.key)).not.toContain('alcohol');
    expect(DISH_SECTIONS).toHaveLength(10);
  });

  it('labels stored names in EN and FR', () => {
    expect(menuSectionLabel('Local Dishes', 'en')).toBe('Other dishes');
    expect(menuSectionLabel('Local Dishes', 'fr')).toBe('Autres plats');
    expect(menuSectionLabel('Grilled & BBQ', 'fr-CA')).toBe('Grillades et BBQ');
    expect(menuSectionLabel('Cuisine créole', 'fr')).toBe('Cuisine créole');
  });

  it('maps any text to a stored dish section', () => {
    expect(cookedDishSubcategory('Plats principaux')).toBe('Main Dishes');
    expect(cookedDishSubcategory('Grills & BBQ')).toBe('Grilled & BBQ');
    expect(cookedDishSubcategory('Alcohol')).toBe('Local Dishes');
    expect(cookedDishSubcategory('')).toBe('Local Dishes');
  });

  it('section titles prefer the API label for the language, then the stored name', () => {
    expect(menuSectionTitle({ name: 'Alcohol', name_en: 'Alcohol', name_fr: 'Alcools' }, 'fr', 'Autres')).toBe('Alcools');
    expect(menuSectionTitle({ name: 'Local Dishes' }, 'fr', 'Autres')).toBe('Autres plats');
    expect(menuSectionTitle({ name: null }, 'en', 'Other')).toBe('Other');
  });
});
