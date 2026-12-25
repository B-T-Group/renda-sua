import i18next from 'i18next';
import en from '../../public/locales/en.json';
import fr from '../../public/locales/fr.json';

const i18n = i18next.createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: { en: { translation: en }, fr: { translation: fr } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
});

const tr = (lng: 'en' | 'fr', count: number) =>
  i18n.getFixedT(lng)('business.reviewQueue.publishWithChanges', { count }) as string;

describe('AI proposal publish button plural (web)', () => {
  it('uses the singular for one change', () => {
    expect(tr('fr', 1)).toBe('Publier avec 1 modification');
    expect(tr('en', 1)).toBe('Publish with 1 change');
  });

  it('uses the plural for several changes', () => {
    expect(tr('fr', 2)).toBe('Publier avec 2 modifications');
    expect(tr('en', 3)).toBe('Publish with 3 changes');
  });
});
