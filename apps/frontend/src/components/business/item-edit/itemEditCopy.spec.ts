import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';
import { sectionSummary } from './itemEditCopy';
import { itemHubSummary } from '../../../utils/items/itemEditModel';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? { ...acc, [path]: value } : { ...acc, ...flatten(value, path) };
  }, {});
}

const enBlock = flatten((en as unknown as { business: { itemEdit: Tree } }).business.itemEdit);
const frBlock = flatten((fr as unknown as { business: { itemEdit: Tree } }).business.itemEdit);

describe('business.itemEdit copy', () => {
  it('has the same keys in EN and FR', () => {
    expect(Object.keys(frBlock).sort()).toEqual(Object.keys(enBlock).sort());
  });

  it('follows French typography (curly apostrophe, no-break space before : ? !)', () => {
    for (const [key, value] of Object.entries(frBlock)) {
      expect([key, /'/.test(value)]).toEqual([key, false]);
      expect([key, / [:?!;»]/.test(value)]).toEqual([key, false]);
    }
  });

  it('writes the price summary with FCFA after the amount', () => {
    const t = ((key: string, opts?: Record<string, unknown> | string) => {
      const leaf = key.replace('business.itemEdit.', '');
      const count = typeof opts === 'object' ? (opts?.count as number | undefined) : undefined;
      const raw =
        frBlock[count != null ? `${leaf}_${count === 1 ? 'one' : 'other'}` : leaf] ?? frBlock[leaf] ?? key;
      return raw.replace(/\{\{(\w+)\}\}/g, (_m, name) => String((opts as Record<string, unknown>)?.[name] ?? ''));
    }) as never;
    const summary = itemHubSummary({
      price: 8500,
      item_variants: [{ id: 'a', price: 8500 }, { id: 'b', price: 9000 }],
      business_inventories: [{ business_location_id: 'x', quantity: 3, selling_price: 8500 }],
    });
    expect(sectionSummary(t, 'price', summary, 'XAF', 'fr')).toBe('À partir de 8\u00a0500\u00a0FCFA · 2 options');
  });
});
