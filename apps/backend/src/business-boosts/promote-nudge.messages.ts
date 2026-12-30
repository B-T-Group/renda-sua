export type PromoteNudgeLocale = 'en' | 'fr';

export function promoteNudgeLocale(lang?: string | null): PromoteNudgeLocale {
  return (lang || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

/**
 * Promote nudge copy (Samuel, 2026-12-30): inviting, never mentions sales or a number of days.
 * French uses the typographic apostrophe and a non-breaking space before ? ! : ;
 */
export function buildPromoteNudgeMessage(preferredLanguage?: string | null): {
  title: string;
  body: string;
  locale: PromoteNudgeLocale;
} {
  const locale = promoteNudgeLocale(preferredLanguage);
  if (locale === 'fr') {
    return {
      locale,
      title: 'Faites connaître votre boutique',
      body: 'Avez-vous pensé à promouvoir votre entreprise\u00a0? Plus de personnes verront vos produits et vous connaîtront.',
    };
  }
  return {
    locale,
    title: 'Get your store seen',
    body: 'Have you thought about promoting your business? More people will see your products and get to know you.',
  };
}
