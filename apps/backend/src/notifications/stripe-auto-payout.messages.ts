import { normalizeLanguage } from './email-template-data';
import { escapeEmailHtml, renderBrandedEmailHtml } from './email-layout.util';

/** "64.42 CAD" / "64,42 CAD" (currency after the amount, like FCFA). */
export function formatPayoutAmount(amount: number, currency: string, locale: 'en' | 'fr'): string {
  const zeroDecimal = ['XAF', 'XOF'].includes(currency.toUpperCase());
  const text = new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
    minimumFractionDigits: zeroDecimal ? 0 : 2,
    maximumFractionDigits: zeroDecimal ? 0 : 2,
  }).format(amount);
  return text + ' ' + currency.toUpperCase();
}

export interface StripeAutoPayoutAdminAlertParams {
  accountId: string;
  userId: string;
  amount: number;
  currency: string;
  reason: string;
  trigger: string;
  orderNumber?: string;
  message?: string;
  adminUrl?: string;
}

/** Ops alert (English, like the other admin alerts). */
export function buildStripeAutoPayoutAdminAlert(params: StripeAutoPayoutAdminAlertParams): {
  subject: string;
  html: string;
  pushTitle: string;
  pushBody: string;
} {
  const amount = formatPayoutAmount(params.amount, params.currency, 'en');
  const order = params.orderNumber ? ' after order #' + params.orderNumber : '';
  const bodyHtml = [
    '<p style="margin:0 0 14px 0;">A Stripe auto-payout failed' + escapeEmailHtml(order) + '. The funds remain in the wallet; the hourly retry will run once resolved.</p>',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;"><tr><td style="padding:16px 18px;">',
    '<p style="margin:6px 0;font-size:14px;"><strong>Amount:</strong> ' + escapeEmailHtml(amount) + '</p>',
    '<p style="margin:6px 0;font-size:14px;"><strong>Reason:</strong> ' + escapeEmailHtml(params.reason) + '</p>',
    '<p style="margin:6px 0;font-size:14px;"><strong>Trigger:</strong> ' + escapeEmailHtml(params.trigger) + '</p>',
    params.message ? '<p style="margin:6px 0;font-size:14px;"><strong>Detail:</strong> ' + escapeEmailHtml(params.message) + '</p>' : '',
    '</td></tr></table>',
    '<p style="margin:12px 0 0 0;font-size:13px;color:#64748B;">At most one alert is sent per wallet and reason per day.</p>',
  ].join('');
  return {
    subject: 'Stripe auto-payout failed: ' + amount + ' (' + params.reason + ')',
    pushTitle: 'Stripe auto-payout failed',
    pushBody: amount + ' stayed in the wallet' + order + '. Reason: ' + params.reason + '.',
    html: renderBrandedEmailHtml({
      locale: 'en',
      eyebrow: 'Admin payout alert',
      title: 'Stripe auto-payout failed',
      subtitle: amount + ' stayed in the wallet',
      accentColor: '#DC2626',
      bodyHtml,
      ctaLabel: params.adminUrl ? 'Review payouts in Admin' : undefined,
      ctaUrl: params.adminUrl,
    }),
  };
}

/** Merchant / agent notice: Stripe needs more details before we can pay out. EN + FR. */
export function buildStripeVerificationNeededMessage(params: {
  amount: number;
  currency: string;
  preferredLanguage?: string | null;
  walletUrl?: string;
}): { title: string; body: string; subject: string; html: string } {
  const locale = normalizeLanguage(params.preferredLanguage) === 'fr' ? 'fr' : 'en';
  const amount = formatPayoutAmount(params.amount, params.currency, locale);
  if (locale === 'fr') {
    const body = 'Vous avez ' + amount + ' dans votre portefeuille Rendasua. Stripe a besoin de quelques informations supplémentaires avant que nous puissions vous les envoyer. Ouvrez Rendasua pour terminer votre vérification Stripe.';
    return {
      title: 'Terminez votre vérification Stripe',
      body,
      subject: 'Action requise\u00A0: terminez votre vérification Stripe — Rendasua',
      html: renderBrandedEmailHtml({
        locale: 'fr',
        eyebrow: 'Vérification Stripe',
        title: 'Terminez votre vérification Stripe',
        subtitle: 'Débloquez vos versements automatiques',
        bodyHtml: '<p style="margin:0 0 14px 0;">' + escapeEmailHtml(body) + '</p><p style="margin:0;color:#64748B;font-size:14px;">Dès que Stripe aura validé votre compte, le solde de votre portefeuille vous sera versé automatiquement.</p>',
        ctaLabel: params.walletUrl ? 'Ouvrir mon portefeuille' : undefined,
        ctaUrl: params.walletUrl,
      }),
    };
  }
  const body = 'You have ' + amount + ' in your Rendasua wallet. Stripe needs a few more details before we can send it to you. Open Rendasua to finish your Stripe verification.';
  return {
    title: 'Finish your Stripe verification',
    body,
    subject: 'Action needed: finish your Stripe verification — Rendasua',
    html: renderBrandedEmailHtml({
      locale: 'en',
      eyebrow: 'Stripe verification',
      title: 'Finish your Stripe verification',
      subtitle: 'Unlock automatic payouts to your bank',
      bodyHtml: '<p style="margin:0 0 14px 0;">' + escapeEmailHtml(body) + '</p><p style="margin:0;color:#64748B;font-size:14px;">As soon as Stripe approves your account, your wallet balance will be sent automatically.</p>',
      ctaLabel: params.walletUrl ? 'Open my wallet' : undefined,
      ctaUrl: params.walletUrl,
    }),
  };
}
