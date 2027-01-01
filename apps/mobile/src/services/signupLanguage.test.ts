import { beforeEach, describe, expect, it,  } from 'vitest';
import i18n from 'i18next';

import { activeSignupLanguage } from '../utils/signupLanguage';

describe('mobile signup language', () => {
  beforeEach(async () => {
    if (!i18n.isInitialized) {
      await i18n.init({ lng: 'en', resources: {}, fallbackLng: 'fr' });
    }
  });

  it.each([
    ['en', 'en'],
    ['en-CA', 'en'],
    ['fr', 'fr'],
    ['fr-CA', 'fr'],
  ])('sends %s as %s', async (language, expected) => {
    await i18n.changeLanguage(language);
    expect(activeSignupLanguage()).toEqual({ preferred_language: expected });
  });
});
