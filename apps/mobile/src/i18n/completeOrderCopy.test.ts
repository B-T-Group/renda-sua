import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

const enCopy = en.orders.completeOrder as Record<string, string>;
const frCopy = fr.orders.completeOrder as Record<string, string>;

describe('Complete order copy', () => {
  it('has the same keys in English and French', () => {
    expect(Object.keys(frCopy).sort()).toEqual(Object.keys(enCopy).sort());
  });

  it('uses the calm ready-note wording, which does not repeat the slide instruction', () => {
    expect(enCopy.readyNote).toBe('Your order is ready to collect');
    expect(frCopy.readyNote).toBe('Votre commande est prête à récupérer');
    expect(enCopy.readyNoteEatIn).toBe('Your food is ready to be served');
    expect(frCopy.readyNoteEatIn).toBe('Votre repas est prêt à être servi');
    for (const value of [enCopy.readyNote, enCopy.readyNoteEatIn, frCopy.readyNote, frCopy.readyNoteEatIn]) {
      expect(value).not.toMatch(/slide|glissez|tap|appuyez/i);
    }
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
  });
});
