import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import {
  ROLE_INTRO_BADGE,
  ROLE_INTRO_CTA,
  ROLE_INTRO_SLIDES,
  ROLE_INTRO_TRACK_PERSONA,
  roleIntroSlides,
  type RoleIntroTrack,
} from './roleIntro';

// Slide sets: the three roles plus "rent" (renting out items), shown from the pre-signup choice.
const personas: RoleIntroTrack[] = ['agent', 'business', 'client', 'rent'];

function lookup(dict: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>(
    (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
    dict
  );
}

function keysFor(persona: RoleIntroTrack): string[] {
  return [
    ROLE_INTRO_CTA[persona].key,
    ...ROLE_INTRO_SLIDES[persona].flatMap((s) => [s.titleKey, s.bodyKey, ...s.chips.map((c) => c.key)]),
    'roleIntro.skip',
    'roleIntro.next',
    ROLE_INTRO_BADGE[persona].key,
  ];
}

describe('role intro slides', () => {
  it('maps every slide set to a persona (rent is a business)', () => {
    expect(ROLE_INTRO_TRACK_PERSONA).toEqual({ agent: 'agent', business: 'business', client: 'client', rent: 'business' });
  });

  it('business slides say commissions are as low as 7%, depending on the region', () => {
    const first = ROLE_INTRO_SLIDES.business[0];
    expect(lookup(en, first.bodyKey)).toContain('Commissions as low as 7%, depending on your region.');
    expect(lookup(fr, first.bodyKey)).toContain('Commissions à partir de 7\u00a0%, selon votre région.');
    for (const d of [en, fr]) expect(String(lookup(d, first.bodyKey))).not.toMatch(/12/);
  });

  it('rent slides do not quote a commission (rental rates are set per country)', () => {
    const text = [en, fr].flatMap((d) => keysFor('rent').map((k) => String(lookup(d, k)))).join(' ');
    expect(text.toLowerCase()).not.toContain('commission');
    expect(text).not.toMatch(/\d\s?%/);
  });

  it.each(personas)('%s has exactly 3 uniquely titled slides, with at most 3 chips and one gold chip', (p) => {
    const slides = roleIntroSlides(p);
    expect(slides).toHaveLength(3);
    expect(new Set(slides.map((s) => s.id)).size).toBe(3);
    expect(new Set(slides.map((s) => s.title)).size).toBe(3);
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

  it('French puts a non-breaking space before % ? ! :', () => {
    const text = personas.flatMap((p) => keysFor(p).map((k) => String(lookup(fr, k)))).join(' ');
    expect(text).not.toMatch(/[^\u00a0] [%?!:]/);
  });

  it('last-slide CTA depends on the chooser persona', () => {
    expect(ROLE_INTRO_CTA.client.label).toBe('Start shopping');
    expect(ROLE_INTRO_CTA.business.label).toBe('Start now');
    expect(ROLE_INTRO_CTA.rent.label).toBe('Start now');
    expect(ROLE_INTRO_CTA.agent.label).toBe('Begin your journey');
    expect(lookup(en, ROLE_INTRO_CTA.client.key)).toBe('Start shopping');
    expect(lookup(en, ROLE_INTRO_CTA.business.key)).toBe('Start now');
    expect(lookup(en, ROLE_INTRO_CTA.rent.key)).toBe('Start now');
    expect(lookup(en, ROLE_INTRO_CTA.agent.key)).toBe('Begin your journey');
    expect(lookup(fr, ROLE_INTRO_CTA.client.key)).toBe('Commencer mes achats');
    expect(lookup(fr, ROLE_INTRO_CTA.business.key)).toBe('Commencer');
    expect(lookup(fr, ROLE_INTRO_CTA.rent.key)).toBe('Commencer');
    expect(lookup(fr, ROLE_INTRO_CTA.agent.key)).toBe('Commencer l’aventure');
  });

  it('French uses the curly apostrophe', () => {
    const text = personas.flatMap((p) => keysFor(p).map((k) => String(lookup(fr, k)))).join(' ');
    expect(text).not.toContain("'");
  });
});
