export const BUSINESS_NAME_MIN_LENGTH = 2;
export const BUSINESS_NAME_MAX_LENGTH = 80;

export type BusinessNameCheck =
  | { ok: true; name: string }
  | { ok: false; error: 'name_required' | 'name_too_short' | 'name_too_long' };

/** Trims the name and checks it is 2–80 characters. */
export function checkBusinessName(raw: unknown): BusinessNameCheck {
  if (typeof raw !== 'string') return { ok: false, error: 'name_required' };
  const name = raw.trim();
  if (!name) return { ok: false, error: 'name_required' };
  const length = Array.from(name).length;
  if (length < BUSINESS_NAME_MIN_LENGTH) {
    return { ok: false, error: 'name_too_short' };
  }
  if (length > BUSINESS_NAME_MAX_LENGTH) {
    return { ok: false, error: 'name_too_long' };
  }
  return { ok: true, name };
}
