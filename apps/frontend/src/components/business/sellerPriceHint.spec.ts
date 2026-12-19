import { readFileSync } from 'fs';
import { join } from 'path';
import { buyerPriceFromMerchant } from '../../utils/buyerPrice';

const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');

describe('seller price entry shows what buyers will see (web)', () => {
  it('uses the client_price formula and rounding', () => {
    expect(buyerPriceFromMerchant(100, 12, 'CAD')).toBe(112);
    expect(buyerPriceFromMerchant(1000, 12, 'XAF')).toBe(1120);
  });

  it('the old "price customers will see" hint is gone', () => {
    const text = read('onboarding/first-sale-item/FirstSaleItemDescriptionStep.tsx');
    expect(text).not.toContain('This is the price customers will see');
    expect(text).not.toContain('description.priceHint');
  });

  it('every business price entry point renders the buyer price hint or line', () => {
    for (const f of [
      'onboarding/first-sale-item/FirstSaleItemDescriptionStep.tsx',
      'onboarding/first-sale-item/FirstSaleItemReviewStep.tsx',
      'onboarding/first-sale-item/FirstSaleItemCreateStep.tsx',
      'UpdateInventoryDialog.tsx',
    ]) {
      expect(read(f)).toContain('<BuyerPriceHint');
    }
    expect(read('variants/VariantDetailsStep.tsx')).toContain('<BuyerPriceLine');
    expect(read('item-edit/ItemPriceDrawer.tsx').match(/buyerLine=/g)?.length).toBe(3);
    expect(read('item-edit/ItemPriceDrawer.tsx')).toContain('useSellerCommissionRate()');
  });
});
