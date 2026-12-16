import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

function flatten(value: unknown, prefix = ''): Array<[string, string]> {
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
      flatten(v, prefix ? `${prefix}.${k}` : k)
    );
  }
  return [[prefix, String(value)]];
}

const NEW_PREFIXES = ['business.home.', 'business.focus.', 'business.adminHub.', 'business.todo.'];
const pick = (tree: unknown) =>
  new Map(flatten(tree).filter(([k]) => NEW_PREFIXES.some((p) => k.startsWith(p))));

describe('business dashboard redesign copy (EN/FR)', () => {
  const enMap = pick(en);
  const frMap = pick(fr);

  it('has the same keys in EN and FR', () => {
    expect([...frMap.keys()].sort()).toEqual([...enMap.keys()].sort());
    expect(enMap.size).toBeGreaterThan(100);
  });

  it('uses French typography: NBSP before : ? ! », curly apostrophes', () => {
    for (const [key, value] of frMap) {
      expect(value, key).not.toMatch(/'/);
      expect(value, key).not.toMatch(/[^\u00a0][:?!»]/);
      expect(value, key).not.toMatch(/«[^\u00a0]/);
    }
  });

  it('uses curly apostrophes in EN too', () => {
    for (const [key, value] of enMap) expect(value, key).not.toMatch(/'/);
  });

  it('keeps the agreed wording', () => {
    const frAll = new Map(flatten(fr));
    expect(frAll.get('business.focus.choice.rentTitle')).toBe('Louer des articles');
    expect(frAll.get('business.tabs.rentals')).toBe('Locations');
    expect(frAll.get('business.focus.choice.title')).toBe('Que fait votre commerce\u00a0?');
  });
});
