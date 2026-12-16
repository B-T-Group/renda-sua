import { normalizeLanguage } from './email-template-data';

export type FailedDeliveryReturnPersona = 'agent' | 'business';
/** requested = agent must bring the item back; handed_over = seller must accept or dispute. */
export type FailedDeliveryReturnStage = 'requested' | 'handed_over';

export function buildFailedDeliveryReturnPush(params: {
  persona: FailedDeliveryReturnPersona;
  stage: FailedDeliveryReturnStage;
  orderNumber: string;
  /** Accepting takes the order's earnings back (item fault, seller already paid). */
  earningsAtStake?: boolean;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const fr = normalizeLanguage(params.preferredLanguage) === 'fr';
  const n = params.orderNumber;
  if (params.persona === 'agent') {
    return fr
      ? {
          title: 'Rapportez l’article',
          body: `La commande ${n} n’a pas abouti. Rapportez l’article au magasin (ou au point relais indiqué), puis touchez «\u00a0Je l’ai rapporté\u00a0».`,
        }
      : {
          title: 'Bring the item back',
          body: `Order ${n} didn’t go through. Bring the item back to the store (or the hub you were given), then tap “I brought it back”.`,
        };
  }
  const stake = params.earningsAtStake
    ? fr
      ? ' En acceptant, les gains versés pour cette commande seront repris.'
      : ' Accepting takes back the earnings paid for this order.'
    : '';
  return fr
    ? {
        title: 'L’article est-il revenu\u00a0?',
        body: `L’agent indique que l’article de la commande ${n} est revenu à votre magasin. Vérifiez-le, puis acceptez ou contestez le retour.${stake}`,
      }
    : {
        title: 'Is the item back?',
        body: `The agent says the item from order ${n} is back at your store. Check it, then accept or dispute the return.${stake}`,
      };
}
