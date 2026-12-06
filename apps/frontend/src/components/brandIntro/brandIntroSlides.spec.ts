import { BRAND_INTRO_WHO, BRAND_INTRO_WHY } from './brandIntroSlides';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';

const lookup = (d: any, k: string) => k.split('.').reduce((n, p) => n?.[p], d);

const FORBIDDEN =
  /\b(held|protected|escrow)\b|you confirm before the seller is paid|agent pay|agent is paid|\d+\s?%/i;

function allKeys(): Array<[string, string]> {
  const out: Array<[string, string]> = [[BRAND_INTRO_WHO.titleKey, BRAND_INTRO_WHO.title]];
  for (const r of BRAND_INTRO_WHO.rows) {
    out.push([r.titleKey, r.title], [r.bodyKey, r.body]);
  }
  out.push([BRAND_INTRO_WHY.titleKey, BRAND_INTRO_WHY.title], [BRAND_INTRO_WHY.noteKey, BRAND_INTRO_WHY.note]);
  for (const g of BRAND_INTRO_WHY.groups) {
    out.push([g.titleKey, g.title]);
    for (const c of g.chips) out.push([c.key, c.label]);
  }
  return out;
}

function values(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (node && typeof node === 'object') return Object.values(node as object).flatMap(values);
  return [];
}

describe('brand intro slides', () => {
  it('has Samuel’s three audiences on both slides', () => {
    expect(BRAND_INTRO_WHO.rows.map((r) => r.id)).toEqual(['business', 'agent', 'shopper']);
    expect(BRAND_INTRO_WHY.groups.map((g) => g.id)).toEqual(['business', 'agent', 'shopper']);
    expect(BRAND_INTRO_WHY.groups[0].chips.map((c) => c.label)).toEqual([
      'Pickup',
      'Delivery',
      'Shipping',
      'Eat-in',
      'Rentals',
      'Export',
    ]);
  });

  it('EN defaults match the locale file and every key exists in FR', () => {
    for (const [key, def] of allKeys()) {
      expect(lookup(en, key)).toBe(def);
      expect(typeof lookup(fr, key)).toBe('string');
    }
  });

  it('FR uses curly apostrophes, NBSP before : ? ! %, and no straight apostrophes', () => {
    const block = values(fr.brandIntro).join(' | ');
    expect(block).not.toContain("'");
    expect(block).not.toMatch(/[^\s\u00a0][:?!%]/);
  });

  it('makes no protection, escrow, agent-pay or numeric-commission claims', () => {
    const text = `${JSON.stringify(en.brandIntro)} ${JSON.stringify(fr.brandIntro)}`;
    expect(text).not.toMatch(FORBIDDEN);
  });
});
