import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

// Mobile i18next runs with compatibilityJSON 'v3': plurals are `key` + `key_plural`.
const i18n = i18next.createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: { en: { translation: en }, fr: { translation: fr } },
    lng: 'en',
    fallbackLng: 'fr',
    compatibilityJSON: 'v3',
    interpolation: { escapeValue: false },
  });
});

const tr = (lng: 'en' | 'fr', count: number) =>
  i18n.getFixedT(lng)('business.reviewQueue.publishWithChanges', { count }) as string;

describe('AI proposal publish button plural', () => {
  it('uses the singular for one change', () => {
    expect(tr('fr', 1)).toBe('Publier avec 1 modification');
    expect(tr('en', 1)).toBe('Publish with 1 change');
  });

  it('uses the plural for several changes', () => {
    expect(tr('fr', 2)).toBe('Publier avec 2 modifications');
    expect(tr('en', 3)).toBe('Publish with 3 changes');
  });
});
