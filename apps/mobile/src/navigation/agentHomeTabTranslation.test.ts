import { readFileSync } from 'node:fs';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

const source = readFileSync(
  new URL('./AgentRootNavigator.tsx', import.meta.url),
  'utf8'
);
const dashboard = source.slice(
  source.indexOf('name="Dashboard"'),
  source.indexOf('{deliveryTabs ? (')
);
const mainTabs = source.slice(
  source.indexOf('name="MainTabs"'),
  source.indexOf('name="Earnings"')
);
const calls = [...(dashboard + mainTabs).matchAll(
  /t\(\s*'([^']+)'\s*,\s*'([^']*)'\s*\)/g
)].map((match) => ({ key: match[1], fallback: match[2] }));

describe('agent Home tab translation', () => {
  it('translates the tab, accessibility label and header when the language changes', async () => {
    expect(calls).toHaveLength(4);
    const i18n = createInstance();
    await i18n.init({
      resources: { en: { translation: en }, fr: { translation: fr } },
      lng: 'fr',
      fallbackLng: 'fr',
    });

    for (const [language, expected] of [
      ['fr', 'Accueil'],
      ['en', 'Home'],
      ['fr', 'Accueil'],
    ]) {
      await i18n.changeLanguage(language);
      for (const call of calls) {
        expect(i18n.getResource(language, 'translation', call.key)).toBe(expected);
        expect(i18n.t(call.key, call.fallback)).toBe(expected);
      }
    }
  });

  it('uses an English fallback like the other agent tabs', () => {
    expect(calls).toHaveLength(4);
    for (const call of calls) expect(call.fallback).toBe('Home');
  });
});
