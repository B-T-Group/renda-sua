/**
 * Broader catalog search terms for the assistant's search_catalog tool.
 *
 * Catalog search matches the whole phrase (semantic similarity, or one ILIKE of
 * the phrase), so "parfum pour homme" finds nothing in Canada while "parfum"
 * finds many perfumes. When the full phrase has no product, the assistant tries
 * these shorter terms, most specific first, before saying nothing was found.
 */

const STOP = new Set([
  // EN
  'i', 'am', 'looking', 'look', 'for', 'want', 'need', 'buy', 'purchase', 'find', 'show', 'me', 'some', 'any',
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'please', 'do', 'you', 'have', 'is', 'there', 'get', 'my',
  // FR
  'je', 'cherche', 'recherche', 'veux', 'voudrais', 'aimerais', 'besoin', 'acheter', 'trouver', 'montrez',
  'montre', 'un', 'une', 'des', 'de', 'du', 'la', 'le', 'les', 'pour', 'en', 'au', 'aux', 'avez', 'vous',
  'svp', 'stp', 'quelque', 'quelques',
]);

/** Audience / rental words that narrow a phrase without naming the product. */
const QUALIFIER = new Set([
  'homme', 'hommes', 'femme', 'femmes', 'men', 'mens', 'man', 'women', 'womens', 'woman', 'kids', 'enfant',
  'enfants', 'location', 'louer', 'rent', 'rental', 'rentals',
]);

const MAX_TERMS = 4;

/**
 * Common FR/EN product words. Catalog text is stored in one language per listing,
 * so "perfume" finds nothing in Canada while "parfum" finds the perfume store.
 */
const SYNONYMS: Record<string, string[]> = {
  perfume: ['parfum'],
  perfumes: ['parfum'],
  fragrance: ['parfum'],
  fragrances: ['parfum'],
  cologne: ['parfum'],
  parfum: ['perfume'],
  parfums: ['parfum'],
  ladder: ['échelle'],
  ladders: ['échelle'],
  echelle: ['échelle'],
};

function fold(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '');
}

function tokensOf(value: string): string[] {
  return value
    .split(/[^\p{L}\p{N}'’-]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !/^\d+$/.test(token));
}

/**
 * Shorter terms to try after `query` found no product. Never includes `query`
 * itself. Empty when the query is already a single content word.
 */
export function broaderCatalogTerms(query: string): string[] {
  const tokens = tokensOf(query);
  const content = tokens.filter((token) => !STOP.has(fold(token)));
  const core = content.filter((token) => !QUALIFIER.has(fold(token)));
  const candidates: string[] = [];
  if (core.length && core.length < content.length) candidates.push(core.join(' '));
  if (content.length > 1 && core.length === content.length) candidates.push(content.join(' '));
  const byLength = [...(core.length ? core : content)].sort((a, b) => b.length - a.length);
  candidates.push(...byLength);
  for (const token of [query.trim(), ...byLength]) {
    candidates.push(...(SYNONYMS[fold(token)] || []));
  }
  const seen = new Set([fold(query.trim())]);
  const terms: string[] = [];
  for (const candidate of candidates) {
    const key = fold(candidate.trim());
    if (!key || key.length < 2 || seen.has(key)) continue;
    seen.add(key);
    terms.push(candidate.trim());
    if (terms.length >= MAX_TERMS) break;
  }
  return terms;
}
