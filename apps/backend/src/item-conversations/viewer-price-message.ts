import { formatOfferPrice } from './price-negotiation-push.messages';

type PriceMessage = {
  message_type: string;
  body: string;
  metadata: Record<string, unknown> | null;
};

function amountOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function prefixes(type: string): string[] {
  switch (type) {
    case 'price_offer':
      return ['Offered '];
    case 'price_counter':
      return ['Counter-offered '];
    case 'price_accepted':
      return ['Accepted '];
    case 'price_rejected':
      return [
        'Declined offer of ',
        'Declined ',
        'Your offer of ',
        'Votre offre de ',
      ];
    case 'price_expired':
      return ['The offer of ', 'L’offre de '];
    default:
      return [];
  }
}

/** Render price messages in the viewer's own price terms. Never touches user notes. */
export function viewerPriceBody(
  message: PriceMessage,
  viewerRole: 'client' | 'merchant' | undefined,
  text: string = message.body
): string {
  if (!viewerRole) return text;
  const meta = message.metadata ?? {};
  const target =
    viewerRole === 'merchant'
      ? amountOf(meta.merchantAmount) ?? amountOf(meta.merchantAgreedUnitPrice)
      : amountOf(meta.amount) ?? amountOf(meta.agreedUnitPrice);
  if (target == null) return text;
  const currency = typeof meta.currency === 'string' ? meta.currency : '';
  const formatted = formatOfferPrice(target, currency);
  const candidates = [
    amountOf(meta.amount),
    amountOf(meta.agreedUnitPrice),
    amountOf(meta.merchantAmount),
    amountOf(meta.merchantAgreedUnitPrice),
  ].filter((v): v is number => v != null);

  for (const prefix of prefixes(message.message_type)) {
    if (!text.startsWith(prefix)) continue;
    const rest = text.slice(prefix.length);
    const matches = candidates
      .map((v) => formatOfferPrice(v, currency))
      .sort((a, b) => b.length - a.length);
    for (const original of matches) {
      if (
        rest.startsWith(original) &&
        !/[0-9.,]/.test(rest.charAt(original.length))
      ) {
        return prefix + formatted + rest.slice(original.length);
      }
    }
  }
  return text;
}
