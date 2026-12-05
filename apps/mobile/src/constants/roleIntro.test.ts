import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { ROLE_INTRO_CTA, ROLE_INTRO_SLIDES, roleIntroSlides, type RoleIntroPersona } from './roleIntro';

const personas: RoleIntroPersona[] = ['agent', 'business', 'client'];

function lookup(dict: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>(
    (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
    dict
  );
}

function keysFor(persona: RoleIntroPersona): string[] {
  return [
    ROLE_INTRO_CTA[persona].key,
    ...ROLE_INTRO_SLIDES[persona].flatMap((s) => [s.titleKey, s.bodyKey, ...s.chips.map((c) => c.key)]),
    'roleIntro.skip',
    'roleIntro.next',
    `roleIntro.badge.${persona}`,
  ];
}

describe('role intro slides', () => {
  it.each(personas)('%s has 2 or 3 slides with at most 3 chips and one gold chip', (p) => {
    const slides = roleIntroSlides(p);
    expect(slides.length).toBeGreaterThanOrEqual(2);
    expect(slides.length).toBeLessThanOrEqual(3);
    for (const s of slides) {
      expect(s.chips.length).toBeLessThanOrEqual(3);
      expect(s.chips.filter((c) => c.accent).length).toBeLessThanOrEqual(1);
    }
  });

  it.each(personas)('%s copy exists in English and French', (p) => {
    for (const key of keysFor(p)) {
      expect(typeof lookup(en, key), `en ${key}`).toBe('string');
      expect(typeof lookup(fr, key), `fr ${key}`).toBe('string');
    }
  });

  it('English defaults in code match en.json', () => {
    for (const p of personas) {
      for (const s of ROLE_INTRO_SLIDES[p]) {
        expect(lookup(en, s.titleKey)).toBe(s.title);
        expect(lookup(en, s.bodyKey)).toBe(s.body);
        for (const c of s.chips) expect(lookup(en, c.key)).toBe(c.label);
      }
      expect(lookup(en, ROLE_INTRO_CTA[p].key)).toBe(ROLE_INTRO_CTA[p].label);
    }
  });

  it('shopper copy avoids banned buyer wording', () => {
    const text = [en, fr]
      .flatMap((d) => keysFor('client').map((k) => String(lookup(d, k))))
      .join(' ')
      .toLowerCase();
    for (const banned of ['held', 'protected', 'protégé', 'bloqué', 'before the seller', 'agent pay', 'commission']) {
      expect(text).not.toContain(banned);
    }
  });

  it('French uses the curly apostrophe', () => {
    const text = personas.flatMap((p) => keysFor(p).map((k) => String(lookup(fr, k)))).join(' ');
    expect(text).not.toContain("'");
  });
});
