import { alcoholStripeTaxCode } from './alcohol-tax-code.util';
import { stripeTaxCodeForOrderLine } from './cooked-food-tax-code.util';

describe('alcoholStripeTaxCode', () => {
  it.each([
    [{ categoryName: 'Beverages', subCategoryName: 'Wine' }, 'txcd_41020003'],
    [{ categoryName: 'Boissons', subCategoryName: 'Vin' }, 'txcd_41020003'],
    [{ categoryName: 'Boissons', subCategoryName: 'Champagne' }, 'txcd_41020003'],
    [{ categoryName: 'Alcools', subCategoryName: 'Divers', itemName: 'Castel Bière 65cl' }, 'txcd_41020001'],
    [{ categoryName: 'Beverages', subCategoryName: 'Beer' }, 'txcd_41020001'],
    [{ categoryName: 'Alcools', subCategoryName: 'Whisky' }, 'txcd_41020002'],
    [{ categoryName: 'Alcools', subCategoryName: 'Alcools', itemName: 'Crown Royal' }, 'txcd_41020002'],
    [{ categoryName: 'Boissons', subCategoryName: 'Sodas' }, null],
    [{ categoryName: 'Beverages', subCategoryName: 'Ginger beer' }, null],
    [{ categoryName: 'Épicerie', subCategoryName: 'Vinaigres' }, null],
    [{ categoryName: 'Alcools', subCategoryName: 'Rosé' }, 'txcd_41020003'],
    [{ categoryName: 'Alcools', subCategoryName: 'Cidre' }, 'txcd_41020001'],
    [{ categoryName: 'Alcools', subCategoryName: '33 cl' }, 'txcd_41020001'],
    [{ categoryName: 'Alcools', subCategoryName: '  Bière  ' }, 'txcd_41020001'],
    [{ categoryName: 'Alcools', subCategoryName: 'Alcools', itemName: 'Merlot 2019' }, 'txcd_41020003'],
    [{ categoryName: 'Alcools', subCategoryName: 'Wine', itemName: 'Beer nuts gift' }, 'txcd_41020003'],
    [{ categoryName: 'Boissons', subCategoryName: 'Vin sans alcool' }, null],
  ])('%p -> %p', (input, expected) => {
    expect(alcoholStripeTaxCode(input)).toBe(expected);
  });
});

describe('stripeTaxCodeForOrderLine with alcohol', () => {
  const wine = { categoryName: 'Beverages', subCategoryName: 'Wine', itemName: 'Merlot' };
  it('taxes default-coded alcohol with the Stripe alcohol code', () => {
    expect(stripeTaxCodeForOrderLine('txcd_99999999', false, wine)).toBe('txcd_41020003');
    expect(stripeTaxCodeForOrderLine(null, false, wine)).toBe('txcd_41020003');
  });
  it("keeps a seller's non-default code", () => {
    expect(stripeTaxCodeForOrderLine('txcd_41020002', false, wine)).toBe('txcd_41020002');
    expect(stripeTaxCodeForOrderLine('txcd_40060003', false, wine)).toBe('txcd_40060003');
  });
  it('leaves cooked food and non-alcohol lines unchanged', () => {
    expect(stripeTaxCodeForOrderLine('txcd_99999999', true, wine)).toBe('txcd_40060003');
    expect(
      stripeTaxCodeForOrderLine('txcd_99999999', false, { categoryName: 'Boissons', subCategoryName: 'Sodas' })
    ).toBe('txcd_99999999');
    expect(stripeTaxCodeForOrderLine('txcd_99999999', false)).toBe('txcd_99999999');
  });
});
