import {
  resolveItemStripeTaxCode,
  stripeTaxCodeForOrderLine,
} from './cooked-food-tax-code.util';
import {
  STRIPE_TAX_CODE_GENERAL_TANGIBLE,
  STRIPE_TAX_CODE_PREPARED_FOOD,
} from './stripe-tax.constants';

const GENERAL = STRIPE_TAX_CODE_GENERAL_TANGIBLE;
const PREPARED = STRIPE_TAX_CODE_PREPARED_FOOD;
const SELLER = 'txcd_40040000';

describe('resolveItemStripeTaxCode', () => {
  it('uses the prepared-food Stripe code', () => {
    expect(PREPARED).toBe('txcd_40060003');
  });

  it('gives cooked food with no code the prepared-food code on create', () => {
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: true,
        wasCookedFood: false,
        requestedTaxCode: undefined,
        taxCodeProvided: false,
      })
    ).toBe(PREPARED);
  });

  it('gives cooked food sent with the general default the prepared-food code', () => {
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: true,
        wasCookedFood: false,
        requestedTaxCode: GENERAL,
        taxCodeProvided: true,
      })
    ).toBe(PREPARED);
  });

  it('keeps a non-default code the seller chose for cooked food', () => {
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: true,
        wasCookedFood: false,
        requestedTaxCode: SELLER,
        taxCodeProvided: true,
      })
    ).toBeUndefined();
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: true,
        wasCookedFood: true,
        requestedTaxCode: undefined,
        taxCodeProvided: false,
        existingTaxCode: SELLER,
      })
    ).toBeUndefined();
  });

  it('leaves non-cooked items alone on create', () => {
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: false,
        wasCookedFood: false,
        requestedTaxCode: GENERAL,
        taxCodeProvided: true,
      })
    ).toBeUndefined();
  });

  it('upgrades an existing cooked item still on the general default', () => {
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: true,
        wasCookedFood: true,
        requestedTaxCode: undefined,
        taxCodeProvided: false,
        existingTaxCode: GENERAL,
      })
    ).toBe(PREPARED);
  });

  it('reverts to the general default when an item stops being cooked food', () => {
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: false,
        wasCookedFood: true,
        requestedTaxCode: undefined,
        taxCodeProvided: false,
        existingTaxCode: PREPARED,
      })
    ).toBe(GENERAL);
  });

  it('does not revert a non-cooked item that was never cooked food', () => {
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: false,
        wasCookedFood: false,
        requestedTaxCode: undefined,
        taxCodeProvided: false,
        existingTaxCode: PREPARED,
      })
    ).toBeUndefined();
  });

  it('keeps a seller code when an item stops being cooked food', () => {
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: false,
        wasCookedFood: true,
        requestedTaxCode: undefined,
        taxCodeProvided: false,
        existingTaxCode: SELLER,
      })
    ).toBeUndefined();
  });
});

describe('stripeTaxCodeForOrderLine', () => {
  it('taxes a cooked line with no code as prepared food', () => {
    expect(stripeTaxCodeForOrderLine(null, true)).toBe(PREPARED);
    expect(stripeTaxCodeForOrderLine(undefined, true)).toBe(PREPARED);
  });

  it('taxes a cooked line on the general default as prepared food', () => {
    expect(stripeTaxCodeForOrderLine(GENERAL, true)).toBe(PREPARED);
  });

  it('keeps a seller code on a cooked line', () => {
    expect(stripeTaxCodeForOrderLine(SELLER, true)).toBe(SELLER);
  });

  it('falls back to the general default for other lines with no code', () => {
    expect(stripeTaxCodeForOrderLine(null, false)).toBe(GENERAL);
    expect(stripeTaxCodeForOrderLine(SELLER, false)).toBe(SELLER);
  });

  it('treats a padded or blank general code as the default', () => {
    expect(stripeTaxCodeForOrderLine(`  ${GENERAL}  `, true)).toBe(PREPARED);
    expect(stripeTaxCodeForOrderLine('   ', true)).toBe(PREPARED);
    expect(stripeTaxCodeForOrderLine(`  ${SELLER}  `, true)).toBe(SELLER);
    expect(
      resolveItemStripeTaxCode({
        isCookedFood: true,
        wasCookedFood: false,
        requestedTaxCode: ` ${GENERAL} `,
        taxCodeProvided: true,
      })
    ).toBe(PREPARED);
  });
});
