/**
 * Detects platform headcount questions that should use get_admin_growth_summary.
 */
export function asksPlatformHeadcount(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return false;
  return HEADCOUNT.test(normalized);
}

const HEADCOUNT =
  /\b(?:how many\s+|combien\s+(?:de\s+|d['’])?)(merchants?|businesses|business|sellers?|stores?|shops?|clients?|customers?|agents?|livreurs?|vendeurs?|commerces?|boutiques?|marchands?)\b/i;
