import { describe, expect, it } from 'vitest';
import { formatTaxRate, itemTaxLines, orderTaxLines, orderTaxTotal } from './orderTaxLines';

describe('orderTaxLines', () => {
  const qc = {
    currency: 'CAD',
    tax_jurisdiction: 'CA-QC',
    pricing_version: 2,
    item_tax_amount: 13.18,
    commission_tax_amount: 1.8,
    service_fee_tax_amount: 0.15,
    client_charged_total: 117.13,
  };

  it('adds item, commission and service fee tax on net-pricing orders', () => {
    expect(orderTaxTotal(qc)).toBe(15.13);
  });

  it('shows one GST and one QST line for Quebec that add up to the total', () => {
    const lines = orderTaxLines(qc);
    expect(lines.map((l) => l.key)).toEqual(['gst', 'qst']);
    expect(lines[0].amount + lines[1].amount).toBeCloseTo(15.13, 2);
    expect(lines[0].amount).toBe(5.05);
  });

  it('uses HST in Ontario and no lines for XAF', () => {
    expect(orderTaxLines({ ...qc, tax_jurisdiction: 'ON' })).toEqual([{ key: 'hst', rate: 13, amount: 15.13 }]);
    expect(orderTaxLines({ ...qc, currency: 'XAF' })).toEqual([]);
  });

  it('falls back to tax_amount on older orders', () => {
    expect(orderTaxTotal({ currency: 'CAD', tax_amount: 3.5 })).toBe(3.5);
  });

  it('formats rates per language', () => {
    expect(formatTaxRate(9.975, 'fr')).toBe('9,975\u00A0%');
    expect(formatTaxRate(5, 'en')).toBe('5%');
  });

  it('splits only the item tax for the business view', () => {
    const lines = itemTaxLines({ ...qc, item_tax_amount: 13.18 });
    expect(lines.map((l) => [l.key, l.amount])).toEqual([['gst', 4.4], ['qst', 8.78]]);
    expect(itemTaxLines({ ...qc, item_tax_amount: 0 })).toEqual([]);
  });
});

describe('client paid totals from GET /orders/:id', () => {
  it('legacy order: uses the receipt tax and total (order 50935049)', async () => {
    const m = await import('./orderTaxLines');
    const o = { currency: 'CAD', tax_jurisdiction: 'CA-QC', pricing_version: 1, tax_amount: 0, client_tax_total: 6.02, client_total_paid: 46.21 };
    expect(m.orderTaxTotal(o)).toBe(6.02);
    expect(m.orderTotalPaid(o, 40.19)).toBe(46.21);
    expect(m.orderTaxLines(o).map((l) => l.key)).toEqual(['gst', 'qst']);
  });
  it('without the client fields: falls back to client_charged_total, then the ledger total', async () => {
    const m = await import('./orderTaxLines');
    expect(m.orderTotalPaid({ pricing_version: 2, client_charged_total: 60.36 }, 52.5)).toBe(60.36);
    expect(m.orderTotalPaid({ pricing_version: 1 }, 40.19)).toBe(40.19);
  });
});
