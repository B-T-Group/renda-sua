export type BoostPushLocale = 'en' | 'fr';

function locale(lang?: string | null): BoostPushLocale {
  return (lang || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

/** Boost approved by Meta review and delivering (in_meta_review → active, or first activation on resume). */
export function buildBoostApprovedPush(params: {
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const fr = locale(params.preferredLanguage) === 'fr';
  return {
    title: fr ? 'Votre boost est approuvé' : 'Your boost is approved',
    body: fr
      ? 'Bonne nouvelle ! Votre boost est approuvé et votre publicité est maintenant diffusée sur Facebook et Instagram. Touchez pour voir votre boost.'
      : 'Good news! Your boost is approved and your ad is now running on Facebook and Instagram. Tap to view your boost.',
  };
}

/** A superuser created (and paid) a boost for this business: Rendasua gifts the promotion. */
export function buildBoostGiftedPush(params: {
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const fr = locale(params.preferredLanguage) === 'fr';
  return {
    title: fr ? 'Rendasua vous offre une promotion' : 'Rendasua gifted you a promotion',
    body: fr
      ? 'Rendasua fait la promotion de votre entreprise sur les réseaux sociaux, en cadeau. Touchez pour voir votre boost.'
      : 'Rendasua is promoting your business on social media as a gift. Tap to view your boost.',
  };
}
