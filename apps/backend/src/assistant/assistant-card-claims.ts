import type { AssistantLocale } from './assistant.types';

/** Tools a reply can sit next to when "I found..." has to be backed by cards. */
const SEARCH_ONLY_TOOLS = new Set([
  'search_catalog',
  'search_rentals',
  'search_restaurants',
  'get_rental_listing_details',
  'quote_rental',
  'get_knowledge',
  'list_supported_country_states',
  'list_supported_payment_systems',
  'request_human_support',
]);

/** The reply points at app cards ("see the attached cards"). */
const CARD_POINTER = new RegExp(
  [
    // "cartes attachées", "cartes jointes", "cartes ci-dessous"
    String.raw`\b(?:cartes?|cards?)\s+(?:attach[eé]e?s?|jointes?|ci[- ]dessous|ci[- ]dessus|below|above|attached)\b`,
    // "attached cards", "the cards below", "app cards"
    String.raw`\b(?:attached|below|above)\s+(?:app\s+)?cards?\b`,
    String.raw`\b(?:app|in-app)\s+cards\b`,
    // "consultez les cartes", "check the cards", "see the cards"
    String.raw`\b(?:consultez|consulter|voyez|voir|regardez|check|see|view|tap|browse)\s+(?:les|the)\s+(?:cartes|cards)\b`,
  ].join('|')
);

/** The reply says it found something ("je vous ai trouvé une échelle", "I found two perfumes"). */
const FOUND_CLAIM =
  /\b(?:i(?:'ve| have)?\s+found|here\s+(?:is|are)\s+what\s+i\s+found|je\s+(?:vous\s+)?(?:l'|les\s+)?ai\s+trouve|j'ai\s+trouve|nous\s+avons\s+trouve|voici\s+ce\s+que\s+j'ai\s+trouve)\b/;

const COULD_NOT_FIND: Record<AssistantLocale, string> = {
  en: 'I couldn’t find that right now. Try another word, or tell me a bit more about what you’re looking for.',
  fr: 'Je n’ai rien trouvé pour cette recherche. Essayez un autre mot, ou dites-moi en plus sur ce que vous cherchez.',
};

function fold(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'");
}

/** True when the text promises cards or found items that the app has nothing to show for. */
export function claimsItemsWithoutCards(text: string, toolsUsed: ReadonlySet<string>): boolean {
  const folded = fold(text);
  if (CARD_POINTER.test(folded)) return true;
  if (!FOUND_CLAIM.test(folded)) return false;
  return [...toolsUsed].every((name) => SEARCH_ONLY_TOOLS.has(name));
}

export function couldNotFindReply(locale: AssistantLocale): string {
  return COULD_NOT_FIND[locale];
}
