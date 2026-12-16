import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';
import { sectionSummary } from '../components/business/item-edit/itemEditCopy';
import { itemHubSummary } from '../utils/items/itemHubSummary';

type Tree = { [k: string]: string | Tree };
const EN = (en.business as unknown as { itemEdit: Tree }).itemEdit;
const FR = (fr.business as unknown as { itemEdit: Tree }).itemEdit;

function flat(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tree)) {
    if (typeof v === 'string') out[prefix + k] = v;
    else Object.assign(out, flat(v, `${prefix}${k}.`));
  }
  return out;
}

describe('item edit copy', () => {
  it('has the same keys in EN and FR', () => {
    expect(Object.keys(flat(FR)).sort()).toEqual(Object.keys(flat(EN)).sort());
  });

  it('uses French typography: curly apostrophe, non-breaking space before ? : ! and inside « »', () => {
    for (const [key, value] of Object.entries(flat(FR))) {
      expect(value, key).not.toMatch(/'/);
      expect(value, key).not.toMatch(/ [?:!;»]/);
      expect(value, key).not.toMatch(/« /);
    }
  });

  it('formats summaries with FCFA after the amount', async () => {
    const t = i18next.createInstance();
    await t.init({
      lng: 'fr',
      compatibilityJSON: 'v3',
      resources: { fr: { translation: fr } },
      interpolation: { escapeValue: false },
    });
    const summary = itemHubSummary({
      id: 'i',
      name: 'Sac',
      currency: 'XAF',
      item_variants: [
        { id: 's', name: 'Petit', price: 8500 },
        { id: 'l', name: 'Grand', price: 12500 },
      ],
      business_inventories: [{ id: 'p', business_location_id: 'a', quantity: 3, selling_price: 12500 }],
    });
    expect(sectionSummary(t.t, 'price', summary, 'XAF', 'fr')).toBe('À partir de 8\u00a0500\u00a0FCFA · 2 options');
    expect(sectionSummary(t.t, 'stock', summary, 'XAF', 'fr')).toBe('3 en stock · 1 lieu');
  });
});
