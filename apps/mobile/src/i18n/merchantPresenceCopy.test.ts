import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

describe('merchant presence copy', () => {
  const e = en.merchantPresence as Record<string, string>;
  const f = fr.merchantPresence as Record<string, string>;
  it('has the same keys in both languages', () => {
    expect(Object.keys(f).sort()).toEqual(Object.keys(e).sort());
  });
  it('uses the approved wording', () => {
    expect(e.online).toBe('Seller online');
    expect(f.online).toBe('Vendeur en ligne');
    expect(f.yesterday).toBe('Dernière activité hier');
    expect(e.settingTitle).toBe('Show my activity to customers');
    expect(f.settingTitle).toBe('Montrer mon activité aux clients');
    expect(f.delayNote).toBe('Cette boutique n’a pas été active récemment. La confirmation de votre commande pourrait prendre plus de temps.');
  });
  it('follows French typography', () => {
    for (const v of Object.values(f)) {
      expect(v).not.toMatch(/'/);
      expect(v).not.toMatch(/[^\u00a0][:?!]/);
    }
  });
});
