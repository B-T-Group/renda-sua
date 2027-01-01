import { normalizeLanguage, type EmailLocale } from './email-template-data';

export type WalletCreditCommissionType =
  | 'base_delivery_fee'
  | 'per_km_delivery_fee'
  | 'item_sale'
  | 'order_subtotal';

function formatAmount(amount: number, currency: string, locale: EmailLocale): string {
  try {
    return new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

function sourceLabel(
  locale: EmailLocale,
  commissionType: WalletCreditCommissionType
): string {
  const en: Record<WalletCreditCommissionType, string> = {
    order_subtotal: 'sale',
    item_sale: 'sale commission',
    base_delivery_fee: 'delivery',
    per_km_delivery_fee: 'distance delivery',
  };
  const fr: Record<WalletCreditCommissionType, string> = {
    order_subtotal: 'vente',
    item_sale: 'commission sur vente',
    base_delivery_fee: 'livraison',
    per_km_delivery_fee: 'livraison (distance)',
  };
  return locale === 'fr' ? fr[commissionType] : en[commissionType];
}

export function buildWalletCreditPushMessage(params: {
  amount: number;
  currency: string;
  commissionType: WalletCreditCommissionType;
  orderNumber: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const formatted = formatAmount(params.amount, params.currency, locale);
  const source = sourceLabel(locale, params.commissionType);
  const orderRef = params.orderNumber;

  if (locale === 'fr') {
    return {
      title: 'Crédit reçu',
      body: `+${formatted} — ${source} (commande ${orderRef})`,
    };
  }
  return {
    title: 'Funds received',
    body: `+${formatted} — ${source} (order ${orderRef})`,
  };
}

export function buildNewOrderMessagePushMessage(params: {
  orderNumber: string;
  senderName: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const sender =
    params.senderName?.trim() || (locale === 'fr' ? 'Quelqu’un' : 'Someone');
  if (locale === 'fr') {
    return {
      title: `Nouveau message · Commande ${params.orderNumber}`,
      body: `${sender} vous a envoyé un message`,
    };
  }
  return {
    title: `New message · Order ${params.orderNumber}`,
    body: `${sender} sent you a message`,
  };
}

export function buildNewRentalBookingMessagePushMessage(params: {
  bookingNumber: string;
  senderName: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const sender =
    params.senderName?.trim() || (locale === 'fr' ? 'Quelqu’un' : 'Someone');
  const ref = params.bookingNumber?.trim() || '';
  if (locale === 'fr') {
    return {
      title: ref
        ? `Nouveau message · Location ${ref}`
        : 'Nouveau message · Location',
      body: `${sender} vous a envoyé un message`,
    };
  }
  return {
    title: ref
      ? `New message · Rental ${ref}`
      : 'New message · Rental',
    body: `${sender} sent you a message`,
  };
}

export function buildRentalStartPinSharedPushMessage(params: {
  bookingNumber: string;
  senderName: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const sender =
    params.senderName?.trim() || (locale === 'fr' ? 'le client' : 'the client');
  const ref = params.bookingNumber?.trim() || '';
  if (locale === 'fr') {
    return {
      title: ref ? `Code PIN · Location ${ref}` : 'Code PIN · Location',
      body: `${sender} a partagé le code PIN de démarrage`,
    };
  }
  return {
    title: ref ? `Start PIN · Rental ${ref}` : 'Start PIN · Rental',
    body: `${sender} shared the rental start PIN`,
  };
}

function formatAcceptWindow(
  seconds: number,
  locale: ReturnType<typeof normalizeLanguage>
): string {
  if (seconds >= 60 && seconds % 60 === 0) {
    const mins = seconds / 60;
    if (locale === 'fr') {
      return mins === 1 ? '1 minute' : `${mins} minutes`;
    }
    return mins === 1 ? '1 minute' : `${mins} minutes`;
  }
  if (locale === 'fr') {
    return seconds === 1 ? '1 seconde' : `${seconds} secondes`;
  }
  return seconds === 1 ? '1 second' : `${seconds} seconds`;
}

export function buildBusinessOrderCreatedPushMessage(params: {
  orderNumber: string;
  clientName: string;
  preferredLanguage?: string | null;
  acceptanceTimeoutSeconds?: number | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const client =
    params.clientName?.trim() || (locale === 'fr' ? 'un client' : 'a customer');
  const timeoutSec =
    typeof params.acceptanceTimeoutSeconds === 'number' &&
    params.acceptanceTimeoutSeconds > 0
      ? params.acceptanceTimeoutSeconds
      : null;
  const windowLabel = timeoutSec ? formatAcceptWindow(timeoutSec, locale) : null;
  if (locale === 'fr') {
    return {
      title: 'Nouvelle commande',
      body: windowLabel
        ? `Commande ${params.orderNumber} de ${client} — confirmez dans les ${windowLabel}`
        : `Commande ${params.orderNumber} de ${client}`,
    };
  }
  return {
    title: 'New order',
    body: windowLabel
      ? `Order ${params.orderNumber} from ${client} — confirm within ${windowLabel}`
      : `Order ${params.orderNumber} from ${client}`,
  };
}

export function buildBusinessOrderScheduledPushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  if (locale === 'fr') {
    return {
      title: 'Commande planifiée',
      body: `Commande ${params.orderNumber} enregistrée — vous pourrez confirmer plus tard, ou dès maintenant.`,
    };
  }
  return {
    title: 'Scheduled order',
    body: `Order ${params.orderNumber} saved — confirm early anytime, or when it becomes active.`,
  };
}

export function buildOrderAcceptanceEscalationPushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
  graceSeconds?: number | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const graceSec =
    typeof params.graceSeconds === 'number' && params.graceSeconds > 0
      ? params.graceSeconds
      : null;
  const windowLabel = graceSec ? formatAcceptWindow(graceSec, locale) : null;
  if (locale === 'fr') {
    return {
      title: 'Commande en attente !',
      body: windowLabel
        ? `Répondez maintenant à la commande ${params.orderNumber} — il vous reste ${windowLabel}`
        : `Répondez maintenant à la commande ${params.orderNumber} — délai dépassé`,
    };
  }
  return {
    title: 'Order waiting!',
    body: windowLabel
      ? `Respond now to order ${params.orderNumber} — ${windowLabel} left`
      : `Respond now to order ${params.orderNumber} — acceptance timer expired`,
  };
}

export function buildOrderAcceptanceReminderPushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
  remainingSeconds: number;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const windowLabel = formatAcceptWindow(
    Math.max(1, params.remainingSeconds),
    locale
  );
  if (locale === 'fr') {
    return {
      title: 'Toujours en attente',
      body: `Confirmez la commande ${params.orderNumber} — il vous reste ${windowLabel}`,
    };
  }
  return {
    title: 'Still waiting',
    body: `Confirm order ${params.orderNumber} — ${windowLabel} left`,
  };
}

/**
 * `statusLabel` for the rs_order_status WhatsApp template when a merchant has
 * blown the confirm deadline. Carries the remaining grace so the merchant knows
 * this is the last call before the order is auto-cancelled.
 */
export function buildOrderAcceptanceEscalationStatusLabel(params: {
  preferredLanguage?: string | null;
  graceSeconds?: number | null;
}): string {
  const locale = normalizeLanguage(params.preferredLanguage);
  const graceSec =
    typeof params.graceSeconds === 'number' && params.graceSeconds > 0
      ? params.graceSeconds
      : null;
  const windowLabel = graceSec ? formatAcceptWindow(graceSec, locale) : null;
  if (locale === 'fr') {
    return windowLabel
      ? `en attente de votre confirmation — ${windowLabel} avant annulation`
      : 'en attente de votre confirmation — annulation imminente';
  }
  return windowLabel
    ? `waiting for your confirmation — ${windowLabel} before cancellation`
    : 'waiting for your confirmation — cancellation imminent';
}

export function buildOrderAutoDeclinedPushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  if (locale === 'fr') {
    return {
      title: 'Commande annulée',
      body: `Le commerçant n'était pas disponible pour accepter la commande ${params.orderNumber}.`,
    };
  }
  return {
    title: 'Order cancelled',
    body: `The merchant was unavailable to accept your order ${params.orderNumber}.`,
  };
}

export function buildPendingPaymentCleanupDigestPushMessage(params: {
  orderNumbers: string[];
  preferredLanguage?: string | null;
  persona: 'client' | 'business';
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const list = params.orderNumbers.join(', ');
  const count = params.orderNumbers.length;
  if (locale === 'fr') {
    const title =
      count === 1 ? 'Commande annulée' : `${count} commandes annulées`;
    const body =
      params.persona === 'business'
        ? `Commande(s) non payée(s) annulée(s) : ${list}.`
        : `Votre/vos commande(s) en attente de paiement a/ont été annulée(s) : ${list}.`;
    return { title, body };
  }
  const title = count === 1 ? 'Order cancelled' : `${count} orders cancelled`;
  const body =
    params.persona === 'business'
      ? `Unpaid order(s) cancelled: ${list}.`
      : `Your unpaid order(s) were cancelled: ${list}.`;
  return { title, body };
}

export function buildEatInUnavailablePushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
  awaitingPayment: boolean;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  if (locale === 'fr') {
    return {
      title: 'Pas de table',
      body: params.awaitingPayment
        ? `Pas de table pour la commande ${params.orderNumber}. Approuvez la demande de paiement pour emporter, ou refusez-la pour annuler.`
        : `Pas de table pour la commande ${params.orderNumber}. Elle sera préparée à emporter. Vous pouvez annuler si vous ne la voulez plus.`,
    };
  }
  return {
    title: 'No table',
    body: params.awaitingPayment
      ? `There is no table for order ${params.orderNumber}. Approve the payment request to take it out, or reject it to cancel.`
      : `There is no table for order ${params.orderNumber}. It will be prepared for take out. You can cancel if you do not want it.`,
  };
}

export function buildOrderBusyPushMessage(params: {
  orderNumber: string;
  estimatedPrepMinutes: number;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  if (locale === 'fr') {
    return {
      title: 'Demande élevée',
      body: `Le commerçant a une demande plus élevée. Préparation estimée : ${params.estimatedPrepMinutes} min (commande ${params.orderNumber}).`,
    };
  }
  return {
    title: 'Higher demand',
    body: `The merchant is experiencing higher demand. Estimated preparation: ${params.estimatedPrepMinutes} min (order ${params.orderNumber}).`,
  };
}

export function buildOrderNoAgentPushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
  canSwitchToPickup?: boolean;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const canPickup = params.canSwitchToPickup !== false;
  if (locale === 'fr') {
    return {
      title: 'Aucun livreur disponible',
      body: canPickup
        ? `Votre commande ${params.orderNumber} est prête\u00A0! Malheureusement, nous n’avons trouvé aucun livreur disponible dans votre zone. Vous pouvez choisir de récupérer votre commande directement en magasin.`
        : `Votre commande ${params.orderNumber} est prête, mais nous n’avons trouvé aucun livreur disponible dans votre zone. Touchez pour voir vos options.`,
    };
  }
  return {
    title: 'No delivery agent available',
    body: canPickup
      ? `Your order ${params.orderNumber} is ready! Unfortunately, we couldn't find an available delivery agent in your area. You can choose to pick up your order directly from the store instead.`
      : `Your order ${params.orderNumber} is ready, but we couldn't find an available delivery agent in your area. Tap to see your options.`,
  };
}

export function buildDeliveryAgentAssignedPushMessage(params: {
  orderNumber: string;
  agentName: string;
  preferredLanguage?: string | null;
  isReassignment?: boolean;
  paymentRequested?: boolean;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const name = params.agentName.trim() || (locale === 'fr' ? 'Votre livreur' : 'A delivery agent');
  if (locale === 'fr') {
    const title = params.isReassignment
      ? 'Nouveau livreur assigné\u00A0!'
      : 'Livreur assigné\u00A0!';
    const base = params.isReassignment
      ? `${name} a été assigné pour livrer votre commande ${params.orderNumber}.`
      : `${name} a été assigné pour livrer votre commande ${params.orderNumber}.`;
    const paySuffix = params.paymentRequested
      ? ' Veuillez effectuer votre paiement pour lancer la livraison.'
      : '';
    return { title, body: `${base}${paySuffix}` };
  }
  const title = params.isReassignment
    ? 'New delivery agent assigned!'
    : 'Delivery agent assigned!';
  const base = `${name} has been assigned to deliver your order ${params.orderNumber}.`;
  const paySuffix = params.paymentRequested
    ? ' Please complete your payment to start the delivery.'
    : '';
  return { title, body: `${base}${paySuffix}` };
}

export function buildAgentOrderPaidPushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  if (locale === 'fr') {
    return {
      title: 'Paiement reçu\u00A0— prêt pour le retrait',
      body: `Le client a payé la commande ${params.orderNumber}. Vous pouvez vous rendre en magasin pour la récupérer.`,
    };
  }
  return {
    title: 'Payment received — ready for pickup',
    body: `The client has paid for order ${params.orderNumber}. You can head to the store to pick it up.`,
  };
}

export function buildMerchantSwitchedToPickupPushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  if (locale === 'fr') {
    return {
      title: `Commande ${params.orderNumber} passée en retrait en magasin`,
      body: `Le client a choisi de récupérer la commande ${params.orderNumber} directement en magasin.`,
    };
  }
  return {
    title: `Order ${params.orderNumber} switched to store pickup`,
    body: `The client chose to pick up order ${params.orderNumber} directly from your store.`,
  };
}

export function buildMerchantMissedOrderReminderPushMessage(params: {
  orderNumber: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  if (locale === 'fr') {
    return {
      title: 'Commande manquée',
      body: `Vous avez manqué la commande ${params.orderNumber}. Vérifiez que les notifications sont activées.`,
    };
  }
  return {
    title: 'Missed order',
    body: `You missed order ${params.orderNumber}. Make sure notifications are enabled.`,
  };
}

export function buildMentionPushMessage(params: {
  orderNumber: string;
  senderName: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const sender =
    params.senderName?.trim() || (locale === 'fr' ? "Quelqu'un" : 'Someone');
  if (locale === 'fr') {
    return {
      title: `Vous avez été mentionné · Commande ${params.orderNumber}`,
      body: `${sender} vous a mentionné dans la commande ${params.orderNumber}`,
    };
  }
  return {
    title: `You were mentioned · Order ${params.orderNumber}`,
    body: `${sender} mentioned you in Order ${params.orderNumber}`,
  };
}

export function buildQuickMessagePushMessage(params: {
  orderNumber: string;
  senderName: string;
  templateId?: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const sender =
    params.senderName?.trim() || (locale === 'fr' ? "Quelqu'un" : 'Someone');
  const bodies: Record<string, { en: string; fr: string }> = {
    agent_arrived: {
      en: `${sender}: I've arrived at your location`,
      fr: `${sender} : Je suis arrivé à votre adresse`,
    },
    client_unreachable: {
      en: `${sender}: Unable to reach the client`,
      fr: `${sender} : Impossible de joindre le client`,
    },
    on_my_way: {
      en: `${sender}: I'm on my way with your order`,
      fr: `${sender} : Je suis en route avec votre commande`,
    },
    running_late_to_client: {
      en: `${sender}: Running a few minutes late`,
      fr: `${sender} : Je suis en retard de quelques minutes`,
    },
    client_coming_down: {
      en: `${sender}: I'm coming down / will meet you shortly`,
      fr: `${sender} : Je descends / je vous rejoins sous peu`,
    },
    client_call_me: {
      en: `${sender}: Please call me when you arrive`,
      fr: `${sender} : Appelez-moi à votre arrivée`,
    },
    order_ready_for_pickup: {
      en: `${sender}: Order is ready for pickup`,
      fr: `${sender} : La commande est prête à être récupérée`,
    },
    need_client_contact: {
      en: `${sender}: Please help us reach the client`,
      fr: `${sender} : Aidez-nous à joindre le client`,
    },
  };
  const bodyEntry = params.templateId
    ? bodies[params.templateId]
    : undefined;
  const body =
    locale === 'fr'
      ? bodyEntry?.fr ?? `${sender} a envoyé un message rapide pour la commande ${params.orderNumber}`
      : bodyEntry?.en ?? `${sender} sent a quick message for order ${params.orderNumber}`;
  if (locale === 'fr') {
    return {
      title: `Message rapide · Commande ${params.orderNumber}`,
      body,
    };
  }
  return {
    title: `Quick message · Order ${params.orderNumber}`,
    body,
  };
}

export function buildDeliveryPinSharedPushMessage(params: {
  orderNumber: string;
  senderName: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const sender =
    params.senderName?.trim() || (locale === 'fr' ? 'Le client' : 'The client');
  if (locale === 'fr') {
    return {
      title: 'Code PIN de livraison partagé',
      body: `${sender} a partagé le code PIN de livraison pour la commande ${params.orderNumber}`,
    };
  }
  return {
    title: 'Delivery PIN shared',
    body: `${sender} shared the delivery PIN for order ${params.orderNumber}`,
  };
}

export function buildStockAvailabilityCheckPushMessage(params: {
  itemName: string;
  clientName: string;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const item = params.itemName?.trim() || (locale === 'fr' ? 'un article' : 'an item');
  const client =
    params.clientName?.trim() || (locale === 'fr' ? 'Un client' : 'A shopper');
  if (locale === 'fr') {
    return {
      title: 'Vérifier la disponibilité',
      body: `${client} demande si « ${item} » est encore disponible`,
    };
  }
  return {
    title: 'Check stock availability',
    body: `${client} wants to know if “${item}” is still available`,
  };
}

export function buildStockAvailabilityResultPushMessage(params: {
  itemName: string;
  status: 'confirmed' | 'adjusted' | 'unavailable';
  quantity?: number;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const locale = normalizeLanguage(params.preferredLanguage);
  const item = params.itemName?.trim() || (locale === 'fr' ? 'cet article' : 'this item');
  if (locale === 'fr') {
    if (params.status === 'unavailable') {
      return {
        title: 'Indisponible',
        body: `Le magasin a indiqué que « ${item} » n’est plus disponible`,
      };
    }
    if (params.status === 'adjusted' && params.quantity != null) {
      return {
        title: 'Stock mis à jour',
        body: `« ${item} » est disponible — ${params.quantity} en stock`,
      };
    }
    return {
      title: 'Toujours disponible',
      body: `Le magasin a confirmé que « ${item} » est encore disponible`,
    };
  }
  if (params.status === 'unavailable') {
    return {
      title: 'Not available',
      body: `The store said “${item}” is no longer available`,
    };
  }
  if (params.status === 'adjusted' && params.quantity != null) {
    return {
      title: 'Stock updated',
      body: `“${item}” is available — ${params.quantity} in stock`,
    };
  }
  return {
    title: 'Still available',
    body: `The store confirmed “${item}” is still available`,
  };
}
