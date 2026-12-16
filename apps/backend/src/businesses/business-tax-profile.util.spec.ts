import { checkTaxProfilePatch } from './business-tax-profile.util';

describe('checkTaxProfilePatch', () => {
  it('accepts the exempt toggle and trims numbers, blank becomes null', () => {
    expect(checkTaxProfilePatch({ is_tax_exempt: true, gst_number: ' 123456789RT0001 ', qst_number: '' })).toEqual({
      ok: true,
      patch: { is_tax_exempt: true, gst_number: '123456789RT0001', qst_number: null },
    });
  });

  it('only changes the keys sent', () => {
    expect(checkTaxProfilePatch({ qst_number: '1234567890TQ0001' })).toEqual({
      ok: true,
      patch: { qst_number: '1234567890TQ0001' },
    });
  });

  it('rejects bad input', () => {
    expect(checkTaxProfilePatch({ is_tax_exempt: 'yes' }).ok).toBe(false);
    expect(checkTaxProfilePatch({ gst_number: 'x'.repeat(31) }).ok).toBe(false);
    expect(checkTaxProfilePatch({ gst_number: 123456789 }).ok).toBe(false);
    expect(checkTaxProfilePatch({}).ok).toBe(false);
    expect(checkTaxProfilePatch(null).ok).toBe(false);
    expect(checkTaxProfilePatch([]).ok).toBe(false);
  });

  it('saves an explicit false and a blank or max-length registration', () => {
    expect(checkTaxProfilePatch({ is_tax_exempt: false })).toEqual({
      ok: true,
      patch: { is_tax_exempt: false },
    });
    expect(checkTaxProfilePatch({ gst_number: '   ' })).toEqual({
      ok: true,
      patch: { gst_number: null },
    });
    expect(checkTaxProfilePatch({ qst_number: '1'.repeat(30) })).toEqual({
      ok: true,
      patch: { qst_number: '1'.repeat(30) },
    });
  });
});
