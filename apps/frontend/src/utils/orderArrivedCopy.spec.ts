import { readFileSync } from 'fs';
import { join } from 'path';

const NBSP = '\u00A0';

function load(lang: 'en' | 'fr') {
  const dir = [
    join(process.cwd(), 'apps/frontend/public/locales'),
    join(process.cwd(), 'public/locales'),
    join(__dirname, '../../public/locales'),
  ].find((p) => {
    try {
      readFileSync(join(p, `${lang}.json`));
      return true;
    } catch {
      return false;
    }
  });
  return JSON.parse(readFileSync(join(dir as string, `${lang}.json`), 'utf8')).orders.arrived as Record<
    string,
    unknown
  >;
}

function flat(o: Record<string, unknown>, prefix = ''): Record<string, string> {
  return Object.entries(o).reduce<Record<string, string>>((acc, [k, v]) => {
    if (typeof v === 'string') acc[prefix + k] = v;
    else Object.assign(acc, flat(v as Record<string, unknown>, `${prefix}${k}.`));
    return acc;
  }, {});
}

describe('orders.arrived copy', () => {
  const en = flat(load('en'));
  const fr = flat(load('fr'));

  it('has the same keys in English and French', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
  });

  it('keeps the same {{placeholders}} in both languages', () => {
    for (const key of Object.keys(en)) {
      const ph = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort();
      expect(ph(fr[key])).toEqual(ph(en[key]));
    }
  });

  it('French uses the curly apostrophe and a non-breaking space before : ? ! %', () => {
    for (const value of Object.values(fr)) {
      expect(value).not.toMatch(/'/);
      expect(value).not.toMatch(/ [:?!%]/);
    }
    expect(fr['undoA11y']).toContain(`${NBSP}:`);
  });

  it('never talks about payment, holding money or agents to the buyer', () => {
    for (const value of [...Object.values(en), ...Object.values(fr)]) {
      expect(value).not.toMatch(/pay|paid|held|protect|agent|merchant gets|payé|paiement|retenu|protég/i);
    }
  });
});
