import {
  clampCookedDishSubcategoryName,
  COOKED_DISH_SUBCATEGORY_NAMES,
  isFixedCookedDishSubcategory,
  menuSectionForSubcategory,
  RESTAURANT_MENU_SECTIONS,
  restaurantMenuPromptBlock,
} from './restaurant-menu-sections';

describe('restaurant menu sections', () => {
  it('keeps the fixed order with Other dishes last', () => {
    expect(RESTAURANT_MENU_SECTIONS.map((s) => s.en)).toEqual([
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
    const orders = RESTAURANT_MENU_SECTIONS.map((s) => s.order);
    expect([...orders].sort((a, b) => a - b)).toEqual(orders);
  });

  it('has FR labels for every section', () => {
    for (const s of RESTAURANT_MENU_SECTIONS) expect(s.fr.trim()).not.toBe('');
    expect(menuSectionForSubcategory('Local Dishes')?.fr).toBe('Autres plats');
  });

  it('cooked dishes may use every section except Alcohol', () => {
    expect(COOKED_DISH_SUBCATEGORY_NAMES).toEqual([
      'Breakfast',
      'Starters & Salads',
      'Main Dishes',
      'Grilled & BBQ',
      'Fast Food',
      'Sides',
      'Snacks',
      'Desserts & Pastries',
      'Drinks & Juices',
      'Local Dishes',
    ]);
  });

  it.each([
    ['Main Dishes', 'Main Dishes'],
    ['plats principaux', 'Main Dishes'],
    ['Grills & BBQ', 'Grilled & BBQ'],
    ['Grillades et BBQ', 'Grilled & BBQ'],
    ['Brochettes de boeuf', 'Grilled & BBQ'],
    ['Gâteaux', 'Desserts & Pastries'],
    ['Jus naturels', 'Drinks & Juices'],
    ['Burgers', 'Fast Food'],
    ['Cuisine créole haïtienne', 'Main Dishes'],
    ['Cuisine africaine', 'Main Dishes'],
    ['Alcohol', 'Local Dishes'],
    ['Electronics', 'Local Dishes'],
    ['Other dishes', 'Local Dishes'],
    ['', 'Local Dishes'],
  ])('clamps %p to %p', (input, expected) => {
    expect(clampCookedDishSubcategoryName(input)).toBe(expected);
  });

  it('knows which names are already fixed subcategories', () => {
    expect(isFixedCookedDishSubcategory('Sides')).toBe(true);
    expect(isFixedCookedDishSubcategory('Accompagnements')).toBe(false);
    expect(isFixedCookedDishSubcategory('Local Dishes')).toBe(true);
  });

  it('restaurant prompt lists every cooked section and keeps drinks out of cooked food', () => {
    const block = restaurantMenuPromptBlock();
    for (const name of COOKED_DISH_SUBCATEGORY_NAMES) expect(block).toContain(name);
    expect(block).toContain('isFoodItem false');
  });
});
