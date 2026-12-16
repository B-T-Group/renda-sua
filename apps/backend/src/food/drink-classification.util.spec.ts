import { classifyDrink, drinkCandidateWhere, isAlcoholItem } from './drink-classification.util';

describe('classifyDrink', () => {
  it.each([
    [{ categoryName: 'Beverages', subCategoryName: 'Wine' }, 'alcohol'],
    [{ categoryName: 'Beverages', subCategoryName: 'Alcoholic Drinks' }, 'alcohol'],
    [{ categoryName: 'Alcools', subCategoryName: 'Whisky' }, 'alcohol'],
    [{ categoryName: 'Boissons', subCategoryName: 'Champagne' }, 'alcohol'],
    [{ categoryName: 'Aliments', subCategoryName: 'Boissons alcoolisées' }, 'alcohol'],
    [{ categoryName: 'Alcools', subCategoryName: 'Divers' }, 'alcohol'],
    [{ categoryName: 'Divers', subCategoryName: 'Divers', stripeTaxCodeId: 'txcd_41020003' }, 'alcohol'],
    [{ categoryName: 'Boissons', subCategoryName: 'Boissons non alcoolisées' }, 'drink'],
    [{ categoryName: 'Beverages', subCategoryName: 'Ginger beer' }, 'drink'],
    [{ categoryName: 'Boissons', subCategoryName: 'Sodas' }, 'drink'],
    [{ categoryName: 'Food & Beverages', subCategoryName: 'Beverages' }, 'drink'],
    [{ categoryName: 'Beverages', subCategoryName: 'Juice' }, 'drink'],
    [{ categoryName: 'Restaurant & Cooked Food', subCategoryName: 'Drinks & Juices' }, 'drink'],
    [{ categoryName: 'Food & Beverages', subCategoryName: 'Groceries' }, null],
    [{ categoryName: 'Aliments et Boissons', subCategoryName: 'Conserves' }, null],
    [{ categoryName: 'Cuisine', subCategoryName: 'Accessoires de boisson' }, null],
    [{ categoryName: 'Épicerie', subCategoryName: 'Vinaigres' }, null],
    [{ categoryName: 'Restaurant & Cooked Food', subCategoryName: 'Local Dishes' }, null],
    [{}, null],
  ])('%p -> %p', (input, expected) => {
    expect(classifyDrink(input as any)).toBe(expected);
  });

  it('isAlcoholItem matches the alcohol kind', () => {
    expect(isAlcoholItem({ categoryName: 'Vins', subCategoryName: 'Rouge' })).toBe(true);
    expect(isAlcoholItem({ categoryName: 'Boissons', subCategoryName: 'Eau' })).toBe(false);
  });

  it('candidate filter checks tax codes and both names', () => {
    const json = JSON.stringify(drinkCandidateWhere());
    expect(json).toContain('txcd_41020002');
    expect(json.match(/_iregex/g)).toHaveLength(2);
  });
});
