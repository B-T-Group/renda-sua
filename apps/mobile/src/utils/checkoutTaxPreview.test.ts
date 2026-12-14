import { describe, expect, it } from 'vitest';
import type { CheckoutGroup, CheckoutTaxPreviewLine } from '../types/checkout';
import { afterTaxParts, findTaxPreviewLine } from './checkoutTaxPreview';

function previewLine(over: Partial<CheckoutTaxPreviewLine> = {}): CheckoutTaxPreviewLine {
  return {
    business_inventory_id: 'inv-1',
    quantity: 2,
    unit_price: 10.75,
    line_total: 21.5,
    line_tax: 2.8,
    line_total_after_tax: 24.3,
    unit_price_after_tax: 12.15,
    ...over,
  };
}

function group(items: CheckoutTaxPreviewLine[] | null): Pick<CheckoutGroup, 'tax_preview'> {
  return {
    tax_preview: items
      ? { currency: 'CAD', items, service_fee_tax: 0.13, total_tax: 2.93 }
      : undefined,
  };
}

describe('findTaxPreviewLine', () => {
  it('returns null when the server sent no preview (non-Canada, pay at delivery, unavailable)', () => {
    expect(findTaxPreviewLine(group(null), { inventoryItemId: 'inv-1' }, 0, 1)).toBeNull();
    expect(findTaxPreviewLine(undefined, { inventoryItemId: 'inv-1' }, 0, 1)).toBeNull();
    expect(findTaxPreviewLine(group([]), { inventoryItemId: 'inv-1' }, 0, 1)).toBeNull();
  });

  it('matches by inventory id and option', () => {
    const g = group([
      previewLine({ item_variant_id: 'v-a', line_total_after_tax: 10 }),
      previewLine({ item_variant_id: 'v-b', line_total_after_tax: 20 }),
    ]);
    expect(
      findTaxPreviewLine(g, { inventoryItemId: 'inv-1', variantId: 'v-b' }, 1, 2)?.line_total_after_tax
    ).toBe(20);
  });

  it('takes a server-assigned option when the cart line has none', () => {
    const g = group([previewLine({ item_variant_id: 'v-default' })]);
    expect(findTaxPreviewLine(g, { inventoryItemId: 'inv-1' }, 0, 1)).not.toBeNull();
  });

  it('falls back to the same position when the server retargeted the stock row', () => {
    const g = group([
      previewLine({ business_inventory_id: 'inv-9', line_total_after_tax: 11 }),
      previewLine({ business_inventory_id: 'inv-8', line_total_after_tax: 22 }),
    ]);
    expect(
      findTaxPreviewLine(g, { inventoryItemId: 'inv-1', variantId: 'v-x' }, 1, 2)?.line_total_after_tax
    ).toBe(22);
  });

  it('does not guess when ids differ and the line counts differ', () => {
    const g = group([previewLine({ business_inventory_id: 'inv-9' })]);
    expect(findTaxPreviewLine(g, { inventoryItemId: 'inv-1' }, 0, 2)).toBeNull();
  });

  it('ignores a stale preview computed for another quantity', () => {
    expect(
      findTaxPreviewLine(group([previewLine()]), { inventoryItemId: 'inv-1', quantity: 3 }, 0, 1)
    ).toBeNull();
    expect(
      findTaxPreviewLine(group([previewLine()]), { inventoryItemId: 'inv-1', quantity: 2 }, 0, 1)
    ).not.toBeNull();
  });

  it('ignores a preview priced for another fulfillment (different buyer unit price)', () => {
    const g = group([previewLine()]);
    expect(
      findTaxPreviewLine(g, { inventoryItemId: 'inv-1', unitPrice: 10.64 }, 0, 1)
    ).toBeNull();
    expect(
      findTaxPreviewLine(g, { inventoryItemId: 'inv-1', unitPrice: 10.75 }, 0, 1)
    ).not.toBeNull();
  });
});

describe('afterTaxParts', () => {
  it('shows the line total, plus the unit price when the quantity is more than one', () => {
    expect(afterTaxParts(previewLine())).toEqual({ total: 24.3, each: 12.15 });
  });

  it('shows only the total for a single unit', () => {
    expect(
      afterTaxParts(previewLine({ quantity: 1, line_total_after_tax: 12.43, unit_price_after_tax: 12.43 }))
    ).toEqual({ total: 12.43, each: null });
  });

  it('shows nothing without a line or for a free line', () => {
    expect(afterTaxParts(null)).toBeNull();
    expect(afterTaxParts(previewLine({ line_total_after_tax: 0 }))).toBeNull();
  });
});
