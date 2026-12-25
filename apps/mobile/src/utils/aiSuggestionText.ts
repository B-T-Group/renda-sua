/**
 * AI suggestions sometimes echo the current title/description back unchanged.
 * Compare the way the backend does (trim, collapse whitespace, ignore case)
 * so a "suggestion" identical to the current copy is never shown.
 */
export function normalizeSuggestionText(
  value: string | null | undefined
): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** True when `proposed` is non-empty and differs from `current`. */
export function isDifferentSuggestion(
  proposed: string | null | undefined,
  current: string | null | undefined
): boolean {
  const p = normalizeSuggestionText(proposed);
  if (!p) return false;
  return p !== normalizeSuggestionText(current);
}
