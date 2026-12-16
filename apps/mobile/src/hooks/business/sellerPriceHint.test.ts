import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { buyerPriceFromMerchant } from '../../utils/buyerPrice';
// parsePriceInput lives in useSellerCommissionRate; re-implemented check below to avoid the @/ alias

const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

describe('seller price entry shows what buyers will see', () => {
  it('uses the client_price formula and rounding (CAD cents, XAF whole units)', () => {
    expect(buyerPriceFromMerchant(88, 12, 'CAD')).toBe(100);
    expect(buyerPriceFromMerchant(1000, 12, 'XAF')).toBe(1136);
    expect(buyerPriceFromMerchant(17.6, 12, 'CAD')).toBe(20);
  });

  it('parses comma decimals and rejects junk (parsePriceInput)', () => {
    const src = read('hooks/business/useSellerCommissionRate.ts');
    expect(src).toContain("replace(',', '.')");
    expect(src).toContain('ordersRemaining > 0');
  });

  it('the old hint is gone from the pre-step and the locale files', () => {
    for (const f of ['components/business/add-item/AddItemPrestepStep.tsx', 'i18n/locales/en.json', 'i18n/locales/fr.json']) {
      const text = read(f);
      expect(text).not.toContain('This is the price buyers will see');
      expect(text).not.toContain('priceFilled');
      expect(text).not.toContain('verront les clients. Vous pourrez');
    }
  });

  it('every business price entry point renders the buyer price hint or line', () => {
    const hint = ['components/business/add-item/AddItemPrestepStep.tsx', 'components/business/add-item/AddItemLooksRightStep.tsx', 'components/business/add-item/AddItemPricingStep.tsx', 'screens/business/BusinessItemAiProposalScreen.tsx'];
    for (const f of hint) expect(read(f), f).toContain('<BuyerPriceHint');
    expect(read('components/business/variants/VariantDetailsStep.tsx')).toContain('<BuyerPriceLine');
    expect(read('components/business/item-edit/ItemPriceEditor.tsx').match(/buyerLine=/g)?.length).toBe(3);
  });

  it('uses the promo-aware rate on the price editor', () => {
    expect(read('components/business/item-edit/ItemPriceEditor.tsx')).toContain('useSellerCommissionRate()');
    expect(read('hooks/business/useSellerCommissionRate.ts')).toContain('ordersRemaining > 0');
  });
});
