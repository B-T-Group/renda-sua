import {
  buildStripeAutoPayoutAdminAlert,
  buildStripeVerificationNeededMessage,
  formatPayoutAmount,
} from './stripe-auto-payout.messages';

describe('stripe auto-payout messages', () => {
  it('formats amounts with the currency after the number', () => {
    expect(formatPayoutAmount(64.42, 'CAD', 'en')).toBe('64.42 CAD');
    expect(formatPayoutAmount(64.42, 'CAD', 'fr')).toBe('64,42 CAD');
    expect(formatPayoutAmount(1500, 'XAF', 'en')).toBe('1,500 XAF');
  });

  it('builds EN and FR merchant copy (vous, curly apostrophe, space before colon)', () => {
    const en = buildStripeVerificationNeededMessage({ amount: 64.42, currency: 'CAD', preferredLanguage: 'en' });
    expect(en.title).toBe('Finish your Stripe verification');
    expect(en.body).toContain('64.42 CAD');
    const fr = buildStripeVerificationNeededMessage({ amount: 64.42, currency: 'CAD', preferredLanguage: 'fr' });
    expect(fr.title).toBe('Terminez votre vérification Stripe');
    expect(fr.body).toContain('64,42 CAD');
    expect(fr.body).toContain('Vous avez');
    expect(fr.subject).toBe('Action requise\u00A0: terminez votre vérification Stripe — Rendasua');
    expect(fr.body).not.toMatch(/'/);
  });

  it('escapes the admin alert html', () => {
    const copy = buildStripeAutoPayoutAdminAlert({
      accountId: 'a', userId: 'u', amount: 5.91, currency: 'CAD', reason: 'TRANSFER_FAILED:x', trigger: 'retry', message: '<b>',
    });
    expect(copy.subject).toBe('Stripe auto-payout failed: 5.91 CAD (TRANSFER_FAILED:x)');
    expect(copy.html).toContain('&lt;b&gt;');
  });
});
