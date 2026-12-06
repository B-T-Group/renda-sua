import { normalizeLanguage } from './email-template-data';

export type DeliveryOverduePersona = 'agent' | 'business' | 'client';
/** initial = first notice, reminder = daily reminders, escalated = ops took over. */
export type DeliveryOverdueStage = 'initial' | 'reminder' | 'escalated';

export interface DeliveryOverduePush {
  title: string;
  body: string;
}

/**
 * EN/FR copy for an overdue delivery. Buyer copy never mentions agent pay or
 * says funds are "held" / "protected".
 */
export function buildDeliveryOverduePush(params: {
  persona: DeliveryOverduePersona;
  stage: DeliveryOverdueStage;
  orderNumber: string;
  preferredLanguage?: string | null;
}): DeliveryOverduePush {
  const fr = normalizeLanguage(params.preferredLanguage) === 'fr';
  const n = params.orderNumber;
  if (params.persona === 'agent') {
    if (params.stage === 'initial') {
      return fr
        ? {
            title: 'Livraison en retard',
            body: `La commande ${n} a dépassé son créneau de livraison. Livrez-la et marquez-la livrée, ou contactez le magasin.`,
          }
        : {
            title: 'Delivery overdue',
            body: `Order ${n} is past its delivery window. Deliver it and mark it delivered, or contact the store.`,
          };
    }
    return fr
      ? {
          title: 'Rappel\u00a0: livraison en retard',
          body: `La commande ${n} n’est toujours pas livrée. Livrez-la et marquez-la livrée, ou contactez le magasin.`,
        }
      : {
          title: 'Reminder: delivery overdue',
          body: `Order ${n} still isn’t delivered. Deliver it and mark it delivered, or contact the store.`,
        };
  }
  if (params.persona === 'business') {
    if (params.stage === 'initial') {
      return fr
        ? {
            title: `Commande ${n} pas encore livrée`,
            body: 'Son créneau de livraison est passé et l’agent l’a toujours. Contactez l’agent ou le client depuis la commande.',
          }
        : {
            title: `Order ${n} isn’t delivered yet`,
            body: 'It’s past its delivery window and the agent still has it. Contact the agent or the client from the order.',
          };
    }
    return fr
      ? {
          title: `Rappel\u00a0: commande ${n} pas encore livrée`,
          body: 'L’agent a toujours la commande. Contactez l’agent ou le client depuis la commande.',
        }
      : {
          title: `Reminder: order ${n} isn’t delivered yet`,
          body: 'The agent still has the order. Contact the agent or the client from the order.',
        };
  }
  if (params.stage === 'escalated') {
    return fr
      ? {
          title: `Commande ${n}`,
          body: 'Notre équipe s’occupe de votre commande et va vous contacter.',
        }
      : {
          title: `Order ${n}`,
          body: 'Our team is looking into your order and will contact you.',
        };
  }
  return fr
    ? {
        title: `Votre commande ${n} est en retard`,
        body: 'Votre livraison est en retard. Nous relançons l’agent et le magasin.',
      }
    : {
        title: `Your order ${n} is running late`,
        body: 'Your delivery is late. We’re following up with the agent and the store.',
      };
}
