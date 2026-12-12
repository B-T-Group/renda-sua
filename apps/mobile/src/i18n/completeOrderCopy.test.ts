import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

const enCopy = en.orders.completeOrder as Record<string, string>;
const frCopy = fr.orders.completeOrder as Record<string, string>;

describe('Complete order copy', () => {
  it('has the same keys in English and French', () => {
    expect(Object.keys(frCopy).sort()).toEqual(Object.keys(enCopy).sort());
  });

  it('uses the approved banner wording', () => {
    expect(enCopy.banner).toBe('Slide to complete order once you have it in hand');
    expect(frCopy.banner).toBe('Glissez pour terminer la commande une fois qu’elle est entre vos mains');
  });

  it('never promises protection or says funds are held, and never mentions agent pay', () => {
    for (const value of [...Object.values(enCopy), ...Object.values(frCopy)]) {
      expect(value).not.toMatch(/\b(held|hold|protected|protection|agent|livreur|retenu|protégé)\b/i);
    }
  });

  it('keeps French typography: vous, curly apostrophe, no-break space before ?', () => {
    for (const value of Object.values(frCopy)) {
      expect(value).not.toContain("'");
      expect(value).not.toMatch(/ [:?!%]/);
      expect(value).not.toMatch(/[^\u00a0 ][?!]/);
    }
    expect(frCopy.confirmTitle).toBe('Terminer cette commande\u00a0?');
    expect(frCopy.banner).toContain('vos mains');
  });
});
