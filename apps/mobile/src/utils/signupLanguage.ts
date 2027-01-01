import i18n from 'i18next';

/** Current UI language, sent when creating an account. */
export function activeSignupLanguage(): { preferred_language?: 'en' | 'fr' } {
  for (const candidate of [i18n.language, i18n.resolvedLanguage]) {
    const code = (candidate || '').toLowerCase().split(/[-_]/)[0];
    if (code === 'en' || code === 'fr') return { preferred_language: code };
  }
  return {};
}
