import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { ROLE_INTRO_BADGE, ROLE_INTRO_CTA, ROLE_INTRO_SLIDES } from './roleIntroSlides';

const personas = ['agent', 'business', 'client', 'rent'] as const;

function lookup(dict: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>(
    (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
    dict
  );
}

describe('role intro slides (web)', () => {
  it.each(personas)('%s has exactly 3 uniquely titled slides, copy in EN and FR matching the code defaults', (p) => {
    const slides = ROLE_INTRO_SLIDES[p];
    expect(slides).toHaveLength(3);
    expect(new Set(slides.map((s) => s.id)).size).toBe(3);
    expect(new Set(slides.map((s) => s.title)).size).toBe(3);
    for (const s of slides) {
      expect(lookup(en, s.titleKey)).toBe(s.title);
      expect(lookup(en, s.bodyKey)).toBe(s.body);
      expect(typeof lookup(fr, s.titleKey)).toBe('string');
      expect(typeof lookup(fr, s.bodyKey)).toBe('string');
      for (const c of s.chips) {
        expect(lookup(en, c.key)).toBe(c.label);
        expect(typeof lookup(fr, c.key)).toBe('string');
      }
    }
    for (const k of [ROLE_INTRO_CTA[p], ROLE_INTRO_BADGE[p]]) {
      expect(lookup(en, k.key)).toBe(k.label);
      expect(typeof lookup(fr, k.key)).toBe('string');
    }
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

  it('business slides say commissions are as low as 7%, depending on the region', () => {
    const first = ROLE_INTRO_SLIDES.business[0];
    expect(lookup(en, first.bodyKey)).toContain('Commissions as low as 7%, depending on your region.');
    expect(lookup(fr, first.bodyKey)).toContain('Commissions à partir de 7\u00a0%, selon votre région.');
  });

  it('rent slides quote no commission or percentage', () => {
    const keys = [
      ...ROLE_INTRO_SLIDES.rent.flatMap((s) => [s.titleKey, s.bodyKey, ...s.chips.map((c) => c.key)]),
      ROLE_INTRO_CTA.rent.key,
    ];
    const text = [en, fr].flatMap((d) => keys.map((k) => String(lookup(d, k)))).join(' ');
    expect(text.toLowerCase()).not.toContain('commission');
    expect(text).not.toMatch(/\d\s?%/);
  });

  it('French uses the curly apostrophe and a non-breaking space before % ? ! :', () => {
    const keys = personas.flatMap((p) => [
      ROLE_INTRO_CTA[p].key,
      ...ROLE_INTRO_SLIDES[p].flatMap((s) => [s.titleKey, s.bodyKey]),
    ]);
    const text = keys.map((k) => String(lookup(fr, k))).join(' ');
    expect(text).not.toContain("'");
    expect(text).not.toMatch(/[^\u00a0] [%?!:]/);
  });
});
