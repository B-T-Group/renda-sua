export const BUSINESS_NAME_MIN_LENGTH = 2;
export const BUSINESS_NAME_MAX_LENGTH = 80;

export type BusinessNameProblem = 'name_required' | 'name_too_short' | 'name_too_long';

export type BusinessNameCheck =
  | { ok: true; name: string }
  | { ok: false; problem: BusinessNameProblem };

/** Same rule as the server: trimmed, 2–80 characters. */
export function checkBusinessName(raw: string): BusinessNameCheck {
  const name = raw.trim();
  if (!name) return { ok: false, problem: 'name_required' };
  const length = Array.from(name).length;
  if (length < BUSINESS_NAME_MIN_LENGTH) return { ok: false, problem: 'name_too_short' };
  if (length > BUSINESS_NAME_MAX_LENGTH) return { ok: false, problem: 'name_too_long' };
  return { ok: true, name };
}
