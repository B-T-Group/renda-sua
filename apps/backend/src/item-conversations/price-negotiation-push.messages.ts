export interface NegotiationPushCopy {
  title: string;
  body: string;
}

function isFrench(lang?: string | null): boolean {
  return (lang ?? '').toLowerCase().startsWith('fr');
}

export function formatOfferPrice(amount: number, currency: string): string {
  const cur = (currency || '').trim().toUpperCase();
  const isZeroDecimal = cur === 'XAF' || cur === 'XOF' || cur === 'CDF';
  const formatted = isZeroDecimal
    ? Math.round(amount).toLocaleString('en-US')
    : amount.toFixed(2);
  return cur ? `${formatted} ${cur}` : formatted;
}

export function buildOfferProposedPushCopy(params: {
  clientFirstName: string;
  itemName: string;
  amount: number;
  currency: string;
  preferredLanguage?: string | null;
}): NegotiationPushCopy {
  const price = formatOfferPrice(params.amount, params.currency);
  if (isFrench(params.preferredLanguage)) {
    return {
      title: `Nouvelle offre pour ${params.itemName}`,
      body: `${params.clientFirstName} propose ${price}. Acceptez, contre-proposez ou refusez.`,
    };
  }
  return {
    title: `New price offer for ${params.itemName}`,
    body: `${params.clientFirstName} offered ${price}. Accept, counter, or decline.`,
  };
}

export function buildOfferCounteredPushCopy(params: {
  actorName: string;
  itemName: string;
  amount: number;
  currency: string;
  preferredLanguage?: string | null;
}): NegotiationPushCopy {
  const price = formatOfferPrice(params.amount, params.currency);
  if (isFrench(params.preferredLanguage)) {
    return {
      title: `Contre-offre pour ${params.itemName}`,
      body: `${params.actorName} propose ${price}. Répondez dans la conversation.`,
    };
  }
  return {
    title: `Counter-offer for ${params.itemName}`,
    body: `${params.actorName} countered with ${price}. Reply in the conversation.`,
  };
}

export function buildOfferAcceptedPushCopy(params: {
  actorName: string;
  itemName: string;
  amount: number;
  currency: string;
  recipientRole: 'client' | 'merchant';
  preferredLanguage?: string | null;
}): NegotiationPushCopy {
  const price = formatOfferPrice(params.amount, params.currency);
  if (isFrench(params.preferredLanguage)) {
    if (params.recipientRole === 'client') {
      return {
        title: `Offre acceptée\u00a0! ${params.itemName}`,
        body: `${params.actorName} a accepté ${price}. Ce prix est réservé pour vous pendant 24\u00a0h.`,
      };
    }
    return {
      title: `Offre acceptée pour ${params.itemName}`,
      body: `${params.actorName} a accepté votre offre de ${price}. Le prix est réservé pendant 24\u00a0h.`,
    };
  }
  if (params.recipientRole === 'client') {
    return {
      title: `Offer accepted! ${params.itemName}`,
      body: `${params.actorName} accepted ${price}. This price is reserved for you for 24 hours.`,
    };
  }
  return {
    title: `Offer accepted for ${params.itemName}`,
    body: `${params.actorName} accepted your offer of ${price}. Reserved for 24 hours.`,
  };
}

export function buildOfferDeclinedPushCopy(params: {
  actorName: string;
  itemName: string;
  amount: number;
  currency: string;
  preferredLanguage?: string | null;
}): NegotiationPushCopy {
  const price = formatOfferPrice(params.amount, params.currency);
  if (isFrench(params.preferredLanguage)) {
    return {
      title: `Offre refusée pour ${params.itemName}`,
      body: `${params.actorName} a refusé l’offre de ${price}.`,
    };
  }
  return {
    title: `Offer declined for ${params.itemName}`,
    body: `${params.actorName} declined the offer of ${price}.`,
  };
}

/**
 * Polite system message when a client's offer is below the merchant's private minimum.
 * NEVER reveals the minimum price.
 */
export function buildAutoDeclinedSystemMessage(params: {
  amount: number;
  currency: string;
  preferredLanguage?: string | null;
}): string {
  const price = formatOfferPrice(params.amount, params.currency);
  if (isFrench(params.preferredLanguage)) {
    return `Votre offre de ${price} n’a pas pu être acceptée automatiquement car elle est trop basse. Vous pouvez proposer un montant plus élevé.`;
  }
  return `Your offer of ${price} was automatically declined because it is below the seller's acceptable range. Feel free to submit a higher offer.`;
}

export function buildOfferExpiredSystemMessage(params: {
  amount: number;
  currency: string;
  preferredLanguage?: string | null;
}): string {
  const price = formatOfferPrice(params.amount, params.currency);
  if (isFrench(params.preferredLanguage)) {
    return `L’offre de ${price} a expiré sans réponse.`;
  }
  return `The offer of ${price} expired without a response.`;
}
