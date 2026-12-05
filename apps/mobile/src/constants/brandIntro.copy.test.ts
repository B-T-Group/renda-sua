import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { BRAND_INTRO_SLIDES } from './brandIntro';

const FORBIDDEN = /\b(held|protected|escrow)\b|you confirm before the seller is paid|agent pay|agent is paid/i;

function lookup(source: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      return (node as Record<string, unknown>)[part];
    }
    return undefined;
  }, source);
}

describe('brand intro copy', () => {
  it('has two short slides with EN defaults matching the locale file', () => {
    expect(BRAND_INTRO_SLIDES).toHaveLength(2);
    for (const s of BRAND_INTRO_SLIDES) {
      expect(lookup(en, s.titleKey)).toBe(s.title);
      expect(lookup(en, s.bodyKey)).toBe(s.body);
    }
  });

  it('FR uses vous typography and no straight apostrophes', () => {
    const block = fr.ftue.brandIntro;
    expect(JSON.stringify(block)).not.toContain("'");
    expect(block.slide1.title).toBe('Achetez. Vendez. Louez. Livrez.');
    expect(block.slide2.title).toBe('Payez dans l’app. Recevez comme vous voulez.');
  });

  it('does not claim protection, escrow, or agent pay', () => {
    const text = `${JSON.stringify(en.ftue.brandIntro)} ${JSON.stringify(fr.ftue.brandIntro)}`;
    expect(text).not.toMatch(FORBIDDEN);
    expect(text.toLowerCase()).not.toContain('across border');
    expect(text.toLowerCase()).not.toContain('export');
    expect(text.toLowerCase()).not.toContain('import');
  });
});
