import { normalizeLanguage } from './email-template-data';

export type FailedDeliveryFollowupReason =
  /** Platform refunded the client; the seller keeps what it was paid. */
  | 'platform_refund'
  /** A seller clawback came up short (seller already withdrew). */
  | 'clawback_short'
  /** The seller disputed a return, or never answered it. */
  | 'return_disputed'
  | 'return_no_answer'
  /** The agent has not handed the item back in time. */
  | 'return_not_handed_over'
  /** The agent dropped the item at a hub: ops get it to the seller. */
  | 'return_at_hub'
  /** The item was dropped at a hub and has not reached the seller yet. */
  | 'return_stuck_at_hub';

export interface FailedDeliveryFollowupParams {
  orderNumber: string;
  reason: FailedDeliveryFollowupReason;
  fault?: string | null;
  /** Amount with currency, already formatted (FCFA goes after the amount). */
  amountLabel?: string | null;
  preferredLanguage?: string | null;
}

const EN: Record<FailedDeliveryFollowupReason, string> = {
  platform_refund:
    'The client was refunded from the Rendasua account and the seller was already paid. Get the item back from the agent and settle with the seller.',
  clawback_short:
    'The seller’s earnings could not be fully taken back (already withdrawn). Settle the rest with the seller.',
  return_disputed:
    'The seller disputed the returned item. Review and settle manually.',
  return_no_answer:
    'The seller has not answered the item return. Follow up with the seller.',
  return_not_handed_over:
    'The agent has not handed the item back yet. Contact the agent.',
  return_at_hub:
    'The agent dropped the item at a hub. Get it to the seller and record the handover.',
  return_stuck_at_hub:
    'The item was dropped at a hub and has not reached the seller yet. Get it to the seller and record the handover.',
};

const FR: Record<FailedDeliveryFollowupReason, string> = {
  platform_refund:
    'Le client a été remboursé depuis le compte Rendasua et le vendeur était déjà payé. Récupérez l’article auprès de l’agent et réglez avec le vendeur.',
  clawback_short:
    'Les gains du vendeur n’ont pas pu être entièrement repris (déjà retirés). Réglez le reste avec le vendeur.',
  return_disputed:
    'Le vendeur conteste l’article retourné. Examinez et réglez manuellement.',
  return_no_answer:
    'Le vendeur n’a pas répondu au retour de l’article. Relancez le vendeur.',
  return_not_handed_over:
    'L’agent n’a pas encore remis l’article. Contactez l’agent.',
  return_at_hub:
    'L’agent a déposé l’article dans un point relais. Faites-le parvenir au vendeur et enregistrez la remise.',
  return_stuck_at_hub:
    'L’article a été déposé dans un point relais et n’est pas encore arrivé chez le vendeur. Faites-le parvenir au vendeur et enregistrez la remise.',
};

export function buildFailedDeliveryFollowupPush(
  params: FailedDeliveryFollowupParams
): { title: string; body: string } {
  const fr = normalizeLanguage(params.preferredLanguage) === 'fr';
  const detail = (fr ? FR : EN)[params.reason];
  const amount = params.amountLabel ? ` ${params.amountLabel}.` : '';
  return fr
    ? {
        title: `Suivi livraison échouée\u00a0: commande ${params.orderNumber}`,
        body: `${detail}${amount}`,
      }
    : {
        title: `Failed delivery follow-up: order ${params.orderNumber}`,
        body: `${detail}${amount}`,
      };
}

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function buildFailedDeliveryFollowupEmail(
  params: FailedDeliveryFollowupParams & { adminUrl: string }
): { subject: string; html: string } {
  return {
    subject: `Failed delivery follow-up: order ${params.orderNumber}`,
    html: `
      <p>Order <strong>${escapeHtml(
        params.orderNumber
      )}</strong> needs an ops follow-up.</p>
      <p>${escapeHtml(EN[params.reason])}</p>
      ${
        params.fault
          ? `<p><strong>Resolution:</strong> ${escapeHtml(params.fault)}</p>`
          : ''
      }
      ${
        params.amountLabel
          ? `<p><strong>Amount:</strong> ${escapeHtml(params.amountLabel)}</p>`
          : ''
      }
      <p>Open it in the admin panel (<code>${escapeHtml(
        params.adminUrl
      )}</code>).</p>
    `,
  };
}
