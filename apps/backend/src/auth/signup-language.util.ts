export type SignupLanguage = 'en' | 'fr';

/** Active UI language sent by a client when creating an account. */
export function normalizeSignupLanguage(value: unknown): SignupLanguage | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  if (/^en([-_][a-z0-9]+)*$/.test(normalized)) return 'en';
  if (/^fr([-_][a-z0-9]+)*$/.test(normalized)) return 'fr';
  return undefined;
}

export function firstSignupLanguage(
  ...values: unknown[]
): SignupLanguage | undefined {
  for (const value of values) {
    const language = normalizeSignupLanguage(value);
    if (language) return language;
  }
  return undefined;
}
