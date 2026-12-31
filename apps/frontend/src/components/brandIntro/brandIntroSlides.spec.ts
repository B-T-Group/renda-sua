import { BRAND_INTRO_WHO } from './brandIntroSlides';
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
  return out;
}

function values(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (node && typeof node === 'object') return Object.values(node as object).flatMap(values);
  return [];
}

describe('brand intro slides', () => {
  it('has Samuel’s three audiences', () => {
    expect(BRAND_INTRO_WHO.rows.map((r) => r.id)).toEqual(['business', 'agent', 'shopper']);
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
