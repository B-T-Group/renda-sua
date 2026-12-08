import type { AssistantToolResult } from './assistant.types';

/** "je cherche X", "I'm looking for X", "do you have X", "montrez-moi X". */
const LOOKING_FOR =
  /\b(?:je\s+(?:cherche|recherche)|j'aimerais\s+(?:trouver|acheter|louer)|je\s+(?:veux|voudrais)\s+(?:trouver|acheter|louer|un|une|des)|looking\s+for|i\s+(?:want|need)\s+(?:to\s+(?:buy|rent|find)\s+)?(?:a|an|some)|do\s+you\s+have|avez[- ]vous|vous\s+avez|show\s+me|montrez[- ]moi|find\s+me|trouvez[- ]moi)\b/i;

/** Questions about how something works are knowledge questions, not searches. */
const HOW_IT_WORKS =
  /\b(?:comment\s+(?:ca|ça)\s+(?:marche|fonctionne)|how\s+(?:do|does|can|to)|processus|process|fonctionnement)\b/i;

const RENTAL_WORDS = /\b(?:rent|rental|rentals|louer|location|loue)\b/i;

const SEARCH_TOOLS = ['search_catalog', 'search_rentals', 'search_restaurants'];

export function looksLikeItemSearch(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 200) return false;
  return LOOKING_FOR.test(trimmed) && !HOW_IT_WORKS.test(trimmed);
}

/**
 * Which search to run when the model answered without searching, or null when the
 * turn is not an item search, a search already ran, or no search tool is enabled.
 */
export function skippedSearchTool(
  userText: string,
  toolsUsed: ReadonlySet<string>,
  availableTools: ReadonlySet<string>
): 'search_catalog' | 'search_rentals' | null {
  if (!looksLikeItemSearch(userText)) return null;
  if (SEARCH_TOOLS.some((name) => toolsUsed.has(name))) return null;
  if (RENTAL_WORDS.test(userText) && availableTools.has('search_rentals')) return 'search_rentals';
  if (availableTools.has('search_catalog')) return 'search_catalog';
  return null;
}

export function skippedSearchNudge(
  name: string,
  result: Pick<AssistantToolResult, 'content' | 'cards'>
): string {
  const count = result.cards?.length || 0;
  const cardsLine = count
    ? `App cards are attached (${count}). Write one short sentence. Do not list names, prices, dates, or statuses.`
    : 'No app cards are attached to this result. Do not say you found items and do not mention attached cards.';
  return `Search result (${name}) for the customer's request:\n${result.content}\n${cardsLine}\nAnswer only from this result.`;
}
