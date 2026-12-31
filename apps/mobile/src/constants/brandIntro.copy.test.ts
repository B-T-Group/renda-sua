import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { BRAND_INTRO_WHO, BRAND_INTRO_WHY } from './brandIntro';

const FORBIDDEN =
  /\b(held|protected|escrow)\b|you confirm before the seller is paid|agent pay|agent is paid|\d+\s?%/i;

function lookup(source: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      return (node as Record<string, unknown>)[part];
    }
    return undefined;
  }, source);
}

function allKeys(): Array<[string, string]> {
  const out: Array<[string, string]> = [[BRAND_INTRO_WHO.titleKey, BRAND_INTRO_WHO.title]];
  for (const r of BRAND_INTRO_WHO.rows) out.push([r.titleKey, r.title], [r.bodyKey, r.body]);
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

describe('brand intro copy', () => {
  it('covers businesses, agents and shoppers on both slides, with the fulfilment chips including Rentals', () => {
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
    const block = values(fr.ftue.brandIntro).join(' | ');
    expect(block).not.toContain("'");
    expect(block).not.toMatch(/[^\s\u00a0][:?!%]/);
    expect(fr.ftue.brandIntro.who.title).toBe('Votre marché, dans une seule app.');
  });

  it('makes no protection, escrow, agent-pay or numeric-commission claim', () => {
    const text = `${JSON.stringify(en.ftue.brandIntro)} ${JSON.stringify(fr.ftue.brandIntro)}`;
    expect(text).not.toMatch(FORBIDDEN);
  });

  it('asks what the user wants to do in English and French', () => {
    expect(en.ftue.brandIntro.who.question).toBe('What would you like to do today?');
    expect(fr.ftue.brandIntro.who.question).toBe('Que voulez-vous faire aujourd’hui\u00a0?');
    expect(BRAND_INTRO_WHO.rows.map((r) => [lookup(en, r.titleKey), lookup(en, r.bodyKey)])).toEqual([
      ['Sell my products', 'Put your shop online'],
      ['Deliver and earn', 'Take delivery jobs near you'],
      ['Shop or rent', 'Find what you need nearby'],
    ]);
    expect(BRAND_INTRO_WHO.rows.map((r) => [lookup(fr, r.titleKey), lookup(fr, r.bodyKey)])).toEqual([
      ['Vendre mes produits', 'Mettez votre boutique en ligne'],
      ['Livrer et gagner', 'Prenez des livraisons près de chez vous'],
      ['Acheter ou louer', 'Trouvez ce qu’il vous faut près de chez vous'],
    ]);
    expect(en.ftue.brandIntro.who.business).toBe('Bring your business online.');
  });
});
