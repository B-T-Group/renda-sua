import { formatCashAmount } from './cashAtDelivery';
/** Localized user-facing messages for Pay on delivery error codes. Keep mobile and web in sync. */
export const CASH_AT_DELIVERY_ERROR_MESSAGES: Record<string, [string, string]> = {
  "CASH_AT_DELIVERY_MOBILE_MONEY_UNAVAILABLE": [
    "Mobile Money is not active in this market. Collect cash from the customer.",
    "Mobile Money n’est pas actif dans ce marché. Encaissez le paiement en espèces auprès du client."
  ],
  "CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED": [
    "The customer already paid by Mobile Money. Do not collect cash from the customer.",
    "Le client a déjà payé par Mobile Money. N’encaissez pas d’espèces auprès du client."
  ],
  "CASH_AT_DELIVERY_CASH_CONFIRMATION_REQUIRED": [
    "Confirm that you received the exact cash amount from the customer to complete this order.",
    "Confirmez que vous avez reçu le montant exact en espèces du client pour terminer cette commande."
  ],
  "MERCHANT_CASH_PAYMENT_REQUIRED": [
    "Confirm that you have paid the merchant in cash before picking up this order.",
    "Confirmez que vous avez payé le commerçant en espèces avant de récupérer cette commande."
  ],
  "CASH_AT_DELIVERY_INTERNAL_AGENT_REQUIRED": [
    "Only internal delivery agents can handle Pay on delivery orders.",
    "Seuls les livreurs internes peuvent traiter les commandes avec paiement à la livraison."
  ],
  "CASH_AT_DELIVERY_INVALID_ORDER": [
    "This action is only available for Pay on delivery orders.",
    "Cette action est réservée aux commandes avec paiement à la livraison."
  ],
  "CASH_AT_DELIVERY_NOT_AUTHORIZED": [
    "You are not authorized to perform this action on this Pay on delivery order.",
    "Vous n’êtes pas autorisé à effectuer cette action sur cette commande avec paiement à la livraison."
  ],
  "CASH_AT_DELIVERY_INVALID_STATUS": [
    "This cash action is not possible at the current stage of the order. Refresh the order and try again.",
    "Cette action sur le paiement en espèces n’est pas possible à l’étape actuelle de la commande. Actualisez la commande et réessayez."
  ],
  "CASH_AT_DELIVERY_ONLINE_PAYMENT_NOT_ALLOWED": [
    "Pay the courier in cash or Mobile Money on delivery. This order cannot be paid online at checkout.",
    "Payez le livreur en espèces ou par Mobile Money à la livraison. Cette commande ne peut pas être payée en ligne au moment de la commande."
  ],
  "CASH_AT_DELIVERY_NO_INTERNAL_AGENT": [
    "Pay on delivery is currently unavailable because no eligible delivery agent is available nearby.",
    "Le paiement à la livraison est indisponible pour le moment, car aucun livreur disponible ne se trouve à proximité."
  ],
  "AGENT_CASH_OWED_LIMIT_EXCEEDED": [
    "Pay on delivery orders are paused until you remit your outstanding cash balance.",
    "Les commandes avec paiement à la livraison sont suspendues jusqu’à ce que vous remettiez les espèces que vous devez."
  ],
  "CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED": [
    "This order exceeds the limit for Pay on delivery. Choose another payment method or reduce your order.",
    "Cette commande dépasse le montant maximal autorisé pour le paiement à la livraison. Choisissez un autre mode de paiement ou réduisez votre commande."
  ],
  "CASH_AT_DELIVERY_DELIVERY_ONLY": [
    "Pay on delivery is only available for delivery orders.",
    "Le paiement à la livraison est disponible uniquement pour les commandes livrées."
  ],
  "CASH_AT_DELIVERY_DIASPORA_NOT_SUPPORTED": [
    "Pay on delivery is not available for diaspora orders paid from abroad.",
    "Le paiement à la livraison n’est pas disponible pour les commandes de la diaspora payées depuis l’étranger."
  ],
  "CASH_AT_DELIVERY_BLOCKED": [
    "Pay on delivery is not available for your account.",
    "Le paiement à la livraison n’est pas disponible pour votre compte."
  ],
  "PAY_AT_DELIVERY_UNAVAILABLE": [
    "Pay on delivery is not available for one or more items in this order. Choose another payment method.",
    "Le paiement à la livraison n’est pas disponible pour un ou plusieurs articles de cette commande. Choisissez un autre mode de paiement."
  ],
  "PAY_AT_DELIVERY_UNPAID": [
    "The payment for this order has not been received yet.",
    "Le paiement de cette commande n’a pas encore été reçu."
  ],
  "PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED": [
    "Pay at delivery is not supported for card payment sellers.",
    "Le paiement à la livraison n’est pas disponible pour les vendeurs qui acceptent le paiement par carte."
  ],
  "CASH_PICKUP_MAX_OPEN_ORDERS": [
    "You already have the maximum number of open cash orders.",
    "Vous avez déjà atteint le nombre maximal de commandes en cours avec paiement en espèces."
  ],
  "CASH_PICKUP_COOLDOWN": [
    "Cash payment is temporarily paused on your account due to missed pickups or deliveries.",
    "Le paiement en espèces est temporairement suspendu sur votre compte en raison de retraits ou de livraisons manqués."
  ],
  "CASH_PICKUP_DISABLED": [
    "Cash payment is disabled on your account after repeated no-shows. You can still pay online where available.",
    "Le paiement en espèces est désactivé sur votre compte après plusieurs absences. Vous pouvez toujours payer en ligne si cette option est disponible."
  ],
  "CASH_REMITTANCE_INVALID_AMOUNT": [
    "The remittance amount must be greater than zero.",
    "Le montant de la remise doit être supérieur à zéro."
  ],
  "CASH_REIMBURSEMENT_INVALID_AMOUNT": [
    "The reimbursement amount must be greater than zero.",
    "Le montant du remboursement doit être supérieur à zéro."
  ],
  "CASH_REIMBURSEMENT_NONE_DUE": [
    "The agent does not have a reimbursement due balance.",
    "Aucun remboursement n’est dû à ce livreur."
  ],
  "CASH_REIMBURSEMENT_EXCEEDS_DUE": [
    "The reimbursement amount exceeds the amount due to the agent.",
    "Le montant du remboursement dépasse le montant dû au livreur."
  ]
};

function knownCode(value: unknown): string | null {
  return typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(CASH_AT_DELIVERY_ERROR_MESSAGES, value)
    ? value
    : null;
}

/** Reads the error code from a Nest response body or a thrown client error. */
export function cashAtDeliveryErrorCode(source: unknown): string | null {
  if (!source || typeof source !== 'object') return null;
  const s = source as Record<string, any>;
  const bodies = [s, s.response?.data, s.data];
  for (const b of bodies) {
    if (!b || typeof b !== 'object') continue;
    const nested = b.message && typeof b.message === 'object' ? b.message : null;
    for (const candidate of [b.code, b.error, nested?.code, nested?.error]) {
      const code = knownCode(candidate);
      if (code) return code;
    }
  }
  return null;
}

export function translateCashAtDeliveryError(
  source: unknown,
  language: string | null | undefined
): string | null {
  const code = cashAtDeliveryErrorCode(source);
  if (!code) return null;
  const isFr = !(language || 'fr').toLowerCase().startsWith('en');
  const [en, fr] = CASH_AT_DELIVERY_ERROR_MESSAGES[code];
  const s = source as Record<string, any>;
  let text = isFr ? fr : en;
  const bodies = [s, s.response?.data, s.data].filter((b) => b && typeof b === 'object');
  const body = bodies.find((b) => b.max_order_amount != null || b.owed_balance != null);
  if (body) {
    const currency = String(body.currency || 'XAF');
    const fmt = (v: unknown) => formatCashAmount(Number(v), currency, isFr);
    if (code === 'CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED' && body.max_order_amount != null) {
      text = isFr
        ? `Le paiement à la livraison est disponible pour les commandes jusqu’à ${fmt(body.max_order_amount)}.`
        : `Pay on delivery is available for orders up to ${fmt(body.max_order_amount)}.`;
    }
    if (code === 'AGENT_CASH_OWED_LIMIT_EXCEEDED' && body.owed_balance != null) {
      text = isFr
        ? `Les commandes avec paiement à la livraison sont suspendues jusqu’à ce que vous remettiez les espèces que vous devez (${fmt(body.owed_balance)}).`
        : `Pay on delivery orders are paused until you remit your outstanding cash balance (${fmt(body.owed_balance)}).`;
    }
  }
  return text;
}

/** Web order actions display the error field; show the translated message for Pay on delivery. */
export function webOrderErrorField(err: any): any {
  const data = err?.response?.data;
  return cashAtDeliveryErrorCode(data) && typeof data?.message === 'string'
    ? data.message
    : data?.error;
}

/** Translates Pay on delivery errors embedded in successful claim and batch responses. */
export function translateEmbeddedCashAtDeliveryErrors<T>(endpoint: string | undefined, data: T, language: string | null | undefined): T {
  if (!endpoint || !data || typeof data !== 'object') return data;
  const path = endpoint.split('?')[0];
  const body = data as Record<string, any>;
  if (/\/orders\/[^/]+\/claim-availability$/.test(path)) {
    const translated = translateCashAtDeliveryError(body, language);
    return (translated ? { ...body, message: translated } : data) as T;
  }
  if (/\/orders\/batch\/[^/]+$/.test(path) && Array.isArray(body.results)) {
    return {
      ...body,
      results: body.results.map((item: any) => {
        if (!item || item.success !== false) return item;
        const translated = translateCashAtDeliveryError(item, language);
        return translated ? { ...item, message: translated } : item;
      }),
    } as T;
  }
  return data;
}
