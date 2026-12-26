import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { localizeCheckoutErrorMessage } from './checkoutPreflightBlocker';

const readJson = (p: string) =>
  JSON.parse(readFileSync(join(__dirname, '..', p), 'utf8')) as Record<string, unknown>;

describe('dual commission pricing i18n and checkout error guard', () => {
  it('maps MIXED_COMMISSION_PRICING_MODES to localized copy', () => {
    const calls: string[] = [];
    const msg = localizeCheckoutErrorMessage(
      'MIXED_COMMISSION_PRICING_MODES',
      'raw server error',
      (key, def) => {
        calls.push(key);
        return def;
      }
    );
    expect(calls).toEqual(['client.placeOrder.mixedCommissionPricingModes']);
    expect(msg).toContain('different pricing models');
  });

  it('passes through other error codes unchanged', () => {
    const msg = localizeCheckoutErrorMessage('MERCHANT_CLOSED', 'Store is closed', (_, d) => d);
    expect(msg).toBe('Store is closed');
  });

  it('has complete EN/FR keys and uses French typographic apostrophe (’) in FR copy', () => {
    const en = readJson('i18n/locales/en.json') as {
      business: {
        locations: { commissionMode: Record<string, string> };
        itemEdit: { price: Record<string, string> };
        orderEarnings: Record<string, string>;
      };
      client: { placeOrder: Record<string, string> };
    };
    const fr = readJson('i18n/locales/fr.json') as typeof en;

    expect(Object.keys(fr.business.locations.commissionMode).sort()).toEqual(
      Object.keys(en.business.locations.commissionMode).sort()
    );
    expect(en.client.placeOrder.mixedCommissionPricingModes).toBeTruthy();
    expect(fr.client.placeOrder.mixedCommissionPricingModes).toBeTruthy();

    const frStrings = [
      ...Object.values(fr.business.locations.commissionMode),
      fr.business.itemEdit.price.includedPriceHint,
      fr.business.itemEdit.price.includedPriceHintWithRate,
      fr.business.itemEdit.price.includedBreakdownA11y,
      fr.business.itemEdit.price.buyerSeesLabel,
      fr.business.itemEdit.price.rendasuaCommissionLabel,
      fr.business.itemEdit.price.youReceive,
      fr.business.itemEdit.price.includedLine,
      fr.business.orderEarnings.listedSubtotal,
      fr.business.orderEarnings.rendasuaCommission,
      fr.business.orderEarnings.rendasuaCommissionWithRate,
      fr.business.orderEarnings.yourPayout,
      fr.business.orderEarnings.includedPayoutSub,
      fr.business.orderEarnings.includedPayoutSubWithTax,
      fr.business.orderEarnings.includedFootnote,
      fr.client.placeOrder.mixedCommissionPricingModes,
    ];
    for (const s of frStrings) {
      expect(s).toBeTruthy();
      expect(s).not.toContain("'");
    }
  });
});
