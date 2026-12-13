export const TAX_NUMBER_MAX_LENGTH = 30;

export interface BusinessTaxProfile {
  is_tax_exempt: boolean;
  gst_number: string | null;
  qst_number: string | null;
}

export type TaxProfilePatch = Partial<BusinessTaxProfile>;

/**
 * Validates a tax-profile update. Only the keys present are changed;
 * blank registration numbers are saved as null.
 */
export function checkTaxProfilePatch(
  body: unknown
): { ok: true; patch: TaxProfilePatch } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Nothing to update' };
  const input = body as Record<string, unknown>;
  const patch: TaxProfilePatch = {};
  if ('is_tax_exempt' in input) {
    if (typeof input.is_tax_exempt !== 'boolean') {
      return { ok: false, error: 'is_tax_exempt must be true or false' };
    }
    patch.is_tax_exempt = input.is_tax_exempt;
  }
  for (const key of ['gst_number', 'qst_number'] as const) {
    if (!(key in input)) continue;
    const raw = input[key];
    if (raw != null && typeof raw !== 'string') return { ok: false, error: `${key} must be text` };
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (value.length > TAX_NUMBER_MAX_LENGTH) {
      return { ok: false, error: `${key} is too long` };
    }
    patch[key] = value ? value : null;
  }
  if (Object.keys(patch).length === 0) return { ok: false, error: 'Nothing to update' };
  return { ok: true, patch };
}
