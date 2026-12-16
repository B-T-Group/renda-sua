import {
  FOOD_CATEGORY_NAME,
  FOOD_SUB_CATEGORY_NAME,
} from './food.constants';
import {
  clampCookedDishSubcategoryName,
  isFixedCookedDishSubcategory,
} from './restaurant-menu-sections';

export type CookedFoodCategorySuggestion = {
  categoryName?: string;
  subCategoryName?: string;
  isFoodItem?: boolean | null;
  categoryAlternates?: string[];
  subCategoryAlternates?: string[];
  confidence?: {
    categoryName?: string;
    subCategoryName?: string;
  };
};

export function isCookedFoodSuggestion(
  suggestion: Pick<CookedFoodCategorySuggestion, 'isFoodItem'>,
  merchantFlag?: boolean | null
): boolean {
  return merchantFlag === true || suggestion.isFoodItem === true;
}

/**
 * Cooked dish: category "Restaurant & Cooked Food" and a subcategory from the fixed menu
 * sections (Breakfast … Drinks & Juices, "Local Dishes" = Other dishes as the fallback).
 * The model's section is kept when it maps onto the list; anything else is clamped, so a
 * suggestion never creates a new cooked-food subcategory.
 */
export function applyCookedFoodCategories<T extends CookedFoodCategorySuggestion>(
  suggestion: T
): T {
  const categoryAlternates = [...(suggestion.categoryAlternates ?? [])];
  if (
    suggestion.categoryName &&
    suggestion.categoryName !== FOOD_CATEGORY_NAME &&
    !categoryAlternates.includes(suggestion.categoryName)
  ) {
    categoryAlternates.unshift(suggestion.categoryName);
  }
  const rawSub = suggestion.subCategoryName?.trim() || '';
  const subCategoryName = rawSub
    ? clampCookedDishSubcategoryName(rawSub)
    : FOOD_SUB_CATEGORY_NAME;
  const subCategoryAlternates = [
    ...new Set(
      (suggestion.subCategoryAlternates ?? [])
        .filter((name) => !!name?.trim())
        .map((name) => clampCookedDishSubcategoryName(name))
        .filter((name) => name !== subCategoryName)
    ),
  ];
  const exact = isFixedCookedDishSubcategory(rawSub);

  return {
    ...suggestion,
    isFoodItem: true,
    categoryName: FOOD_CATEGORY_NAME,
    subCategoryName,
    categoryAlternates: categoryAlternates.slice(0, 3),
    subCategoryAlternates: subCategoryAlternates.slice(0, 3),
    confidence: suggestion.confidence
      ? {
          ...suggestion.confidence,
          categoryName: 'high',
          subCategoryName: exact
            ? suggestion.confidence.subCategoryName ?? 'medium'
            : 'low',
        }
      : suggestion.confidence,
  };
}
