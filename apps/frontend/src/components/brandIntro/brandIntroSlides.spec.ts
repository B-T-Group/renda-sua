import { BRAND_INTRO_SLIDES } from './brandIntroSlides';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';

describe('brand intro slides', () => {
  it('has two slides whose EN defaults match the locale file', () => {
    expect(BRAND_INTRO_SLIDES).toHaveLength(2);
    const lookup = (d: any, k: string) => k.split('.').reduce((n, p) => n?.[p], d);
    for (const s of BRAND_INTRO_SLIDES) {
      expect(lookup(en, s.titleKey)).toBe(s.title);
      expect(lookup(en, s.bodyKey)).toBe(s.body);
      expect(typeof lookup(fr, s.titleKey)).toBe('string');
    }
    expect(JSON.stringify(fr.brandIntro)).not.toContain("'");
  });
});
