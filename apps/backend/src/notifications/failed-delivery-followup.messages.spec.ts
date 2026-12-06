import {
  buildFailedDeliveryFollowupEmail,
  buildFailedDeliveryFollowupPush,
  type FailedDeliveryFollowupReason,
} from './failed-delivery-followup.messages';

const reasons: FailedDeliveryFollowupReason[] = [
  'platform_refund',
  'clawback_short',
  'return_disputed',
  'return_no_answer',
  'return_not_handed_over',
  'return_at_hub',
  'return_stuck_at_hub',
];

describe('failed delivery follow-up copy', () => {
  it('has EN and FR push copy for every reason, with the order number', () => {
    for (const reason of reasons) {
      for (const lang of ['en', 'fr']) {
        const m = buildFailedDeliveryFollowupPush({
          orderNumber: 'R-9',
          reason,
          preferredLanguage: lang,
        });
        expect(`${m.title} ${m.body}`).toContain('R-9');
        expect(m.body.length).toBeGreaterThan(20);
      }
    }
  });

  it('FR uses a non-breaking space before colons and curly apostrophes', () => {
    for (const reason of reasons) {
      const m = buildFailedDeliveryFollowupPush({
        orderNumber: 'R-9',
        reason,
        preferredLanguage: 'fr',
      });
      const text = `${m.title} ${m.body}`;
      expect(text).not.toMatch(/[^\u00a0][:?!]/u);
      expect(text).not.toContain("'");
    }
  });

  it('email escapes html and links the admin page', () => {
    const e = buildFailedDeliveryFollowupEmail({
      orderNumber: '<b>1</b>',
      reason: 'platform_refund',
      amountLabel: '1000 XAF',
      adminUrl: 'https://x/admin/orders/1',
    });
    expect(e.html).not.toContain('<b>1</b>');
    expect(e.html).toContain('https://x/admin/orders/1');
  });
});
