import { normalizeLanguage } from './email-template-data';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** "64.42 CAD" / "64,42 CAD" (currency after the amount, like FCFA). */
export function formatPayoutAmount(amount: number, currency: string, locale: 'en' | 'fr'): string {
  const zeroDecimal = ['XAF', 'XOF'].includes(currency.toUpperCase());
  const text = new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
    minimumFractionDigits: zeroDecimal ? 0 : 2,
    maximumFractionDigits: zeroDecimal ? 0 : 2,
  }).format(amount);
  return `${text} ${currency.toUpperCase()}`;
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
}

/** Ops alert (English, like the other admin alerts). */
export function buildStripeAutoPayoutAdminAlert(params: StripeAutoPayoutAdminAlertParams): {
  subject: string;
  html: string;
  pushTitle: string;
  pushBody: string;
} {
  const amount = formatPayoutAmount(params.amount, params.currency, 'en');
  const order = params.orderNumber ? ` after order ${params.orderNumber}` : '';
  return {
    subject: `Stripe auto-payout failed: ${amount} (${params.reason})`,
    pushTitle: 'Stripe auto-payout failed',
    pushBody: `${amount} stayed in the wallet${order}. Reason: ${params.reason}.`,
    html: `
        <p>A Stripe auto-payout failed${escapeHtml(order)}. The money stays in the wallet; the hourly retry tries again when the cause is fixed.</p>
        <ul>
          <li><strong>Amount:</strong> ${escapeHtml(amount)}</li>
          <li><strong>Reason:</strong> ${escapeHtml(params.reason)}</li>
          <li><strong>Trigger:</strong> ${escapeHtml(params.trigger)}</li>
          <li><strong>Wallet (account id):</strong> ${escapeHtml(params.accountId)}</li>
          <li><strong>Owner user id:</strong> ${escapeHtml(params.userId)}</li>
          ${params.message ? `<li><strong>Detail:</strong> ${escapeHtml(params.message)}</li>` : ''}
        </ul>
        <p>You get at most one alert per wallet and reason per day.</p>
      `,
  };
}

/** Merchant / agent notice: Stripe needs more details before we can pay out. EN + FR. */
export function buildStripeVerificationNeededMessage(params: {
  amount: number;
  currency: string;
  preferredLanguage?: string | null;
}): { title: string; body: string; subject: string; html: string } {
  const locale = normalizeLanguage(params.preferredLanguage) === 'fr' ? 'fr' : 'en';
  const amount = formatPayoutAmount(params.amount, params.currency, locale);
  if (locale === 'fr') {
    const body = `Vous avez ${amount} dans votre portefeuille Rendasua. Stripe a besoin de quelques informations de plus avant que nous puissions vous les envoyer. Ouvrez Rendasua pour terminer votre vérification Stripe.`;
    return {
      title: 'Terminez votre vérification Stripe',
      body,
      subject: 'Action requise : terminez votre vérification Stripe',
      html: `<p>${escapeHtml(body)}</p><p>Dès que Stripe aura validé votre compte, nous vous enverrons automatiquement le solde de votre portefeuille.</p>`,
    };
  }
  const body = `You have ${amount} in your Rendasua wallet. Stripe needs a few more details before we can send it to you. Open Rendasua to finish your Stripe verification.`;
  return {
    title: 'Finish your Stripe verification',
    body,
    subject: 'Action needed: finish your Stripe verification',
    html: `<p>${escapeHtml(body)}</p><p>As soon as Stripe approves your account, we send your wallet balance to you automatically.</p>`,
  };
}
