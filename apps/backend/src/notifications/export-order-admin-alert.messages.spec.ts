import { buildExportOrderAdminAlert } from './export-order-admin-alert.messages';

describe('buildExportOrderAdminAlert', () => {
  const base = {
    orderId: 'ord-1',
    bcNumber: 'BC-2026-0007',
    itemName: 'Cocoa <beans>',
    quantity: 40,
    unit: 'kg',
    buyerCountryCode: 'cm',
    sellerBusinessName: 'Blue',
  };
  const url = 'https://rendasua.com/admin/export-orders/ord-1';

  it('names the BC number, item, quantity, market, seller and links the admin page', () => {
    const copy = buildExportOrderAdminAlert(base, url);
    expect(copy.subject).toBe(
      'New export order BC-2026-0007 — Cocoa <beans> ×40'
    );
    expect(copy.pushTitle).toBe('New export order BC-2026-0007');
    expect(copy.pushBody).toContain('buyer CM');
    expect(copy.pushBody).toContain('seller Blue');
    expect(copy.html).toContain('Cocoa &lt;beans&gt;');
    expect(copy.html).toContain('40 kg');
    expect(copy.html).toContain(`href="${url}"`);
  });

  it('says resubmitted and falls back when fields are missing', () => {
    const copy = buildExportOrderAdminAlert(
      {
        ...base,
        bcNumber: null,
        unit: null,
        buyerCountryCode: null,
        sellerBusinessName: null,
        resubmitted: true,
      },
      url
    );
    expect(copy.subject).toMatch(/^Export order resubmitted ord-1/);
    expect(copy.html).toContain('resubmitted');
    expect(copy.html).toContain('40 ea');
    expect(copy.pushBody).toContain('buyer —');
  });

  it('escapes quotes and does not keep a blank item or a padded market', () => {
    const copy = buildExportOrderAdminAlert(
      {
        ...base,
        itemName: '   ',
        quantity: 0,
        unit: '  ',
        buyerCountryCode: ' cm ',
        sellerBusinessName: `O'Hare & "Co"`,
      },
      'https://rendasua.com/admin/export-orders/ord-1?x="1"'
    );
    expect(copy.subject).toContain('Export product ×0');
    expect(copy.html).toContain('Export product');
    expect(copy.html).toContain('0 ea');
    expect(copy.pushBody).toContain('buyer CM');
    expect(copy.html).toContain('O&#39;Hare &amp; &quot;Co&quot;');
    expect(copy.html).toContain(
      'href="https://rendasua.com/admin/export-orders/ord-1?x=&quot;1&quot;"'
    );
  });
});
