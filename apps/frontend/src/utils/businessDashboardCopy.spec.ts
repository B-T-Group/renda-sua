import en from '../../public/locales/en.json';
import fr from '../../public/locales/fr.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else Object.assign(out, flatten(v, key));
  }
  return out;
}

const PREFIXES = ['business.home.', 'business.focus.', 'business.todo.', 'business.adminHub.'];
const pick = (all: Record<string, string>) =>
  Object.fromEntries(Object.entries(all).filter(([k]) => PREFIXES.some((p) => k.startsWith(p))));
const EN = pick(flatten(en as unknown as Tree));
const FR = pick(flatten(fr as unknown as Tree));

describe('business dashboard copy', () => {
  it('has the same keys in EN and FR', () => {
    expect(Object.keys(EN).length).toBeGreaterThan(100);
    expect(Object.keys(FR).sort()).toEqual(Object.keys(EN).sort());
  });

  it('uses i18next v4 plural suffixes', () => {
    expect(EN['business.home.orders.needYou_one']).toBe('needs your action');
    expect(EN['business.home.orders.needYou_other']).toBe('need your action');
    expect(Object.keys(EN).some((k) => k.endsWith('_plural'))).toBe(false);
  });

  it('follows French typography: curly apostrophe, NBSP before : ? ! »', () => {
    for (const [key, value] of Object.entries(FR)) {
      expect([key, value.includes("'")]).toEqual([key, false]);
      expect([key, / [:?!»]/.test(value)]).toEqual([key, false]);
    }
  });

  it('keeps the agreed wording', () => {
    expect(FR['business.focus.choice.rentTitle']).toBe('Louer des articles');
    expect(FR['business.focus.choice.title']).toBe('Que fait votre commerce\u00a0?');
    expect(EN['business.adminHub.button']).toBe('Admin');
    expect(FR['business.todo.title']).toBe('À faire');
  });
});
