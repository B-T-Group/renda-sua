import { describe, expect, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';

const keys = [
  'title',
  'subtitle',
  'buy',
  'buySubtitle',
  'sell',
  'sellSubtitle',
  'restaurant',
  'restaurantSubtitle',
  'rent',
  'rentSubtitle',
  'agent',
  'agentSubtitle',
  'explore',
] as const;

describe('pre-signup choice copy', () => {
  it('has every key in English and French', () => {
    for (const k of keys) {
      expect(typeof en.ftue.intent[k], `en ${k}`).toBe('string');
      expect(typeof fr.ftue.intent[k], `fr ${k}`).toBe('string');
    }
  });

  it('matches the agreed wording', () => {
    expect(en.ftue.intent.agentSubtitle).toBe('Delivery and business agent');
    expect(fr.ftue.intent.agentSubtitle).toBe('Livraison et agent d’affaires');
    expect([
      en.ftue.intent.buy,
      en.ftue.intent.sell,
      en.ftue.intent.restaurant,
      en.ftue.intent.rent,
      en.ftue.intent.agent,
    ]).toEqual(['Buy or rent', 'Sell', 'Restaurant', 'Rent out', 'Agent']);
    expect(en.ftue.intent.restaurantSubtitle).toBe('Put your menu online');
  });

  it('French follows the typography rules', () => {
    const text = keys.map((k) => fr.ftue.intent[k]).join(' ');
    expect(text).not.toContain("'");
    expect(text).not.toMatch(/[^\u00a0] [?!:]/);
    expect(fr.ftue.intent.title.endsWith('\u00a0?')).toBe(true);
  });
});
