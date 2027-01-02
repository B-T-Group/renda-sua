/**
 * Agent "Complete delivery" sheet for pay-on-delivery (cash_at_delivery) orders.
 * Pure helpers shared by the sheet's steps; copy is inline EN/FR like cashCollectionCopy.
 */
import {
  type CashAtDeliveryOrderLike,
  formatCashAmount,
  resolveClientCashToCollect,
} from './cashAtDelivery';

export type CompleteDeliveryStep =
  | 'choose'
  | 'confirmCash'
  | 'otherPhone'
  | 'waiting'
  | 'completed';

export type CompleteDeliveryOrderLike = CashAtDeliveryOrderLike & {
  id?: string;
  order_number?: string | null;
  current_status?: string | null;
  payment_status?: string | null;
  actual_delivery_time?: string | null;
  updated_at?: string | null;
  cash_delivery_pending_mobile_payment?: {
    initiated_by?: 'client' | 'agent' | string | null;
    status?: string | null;
  } | null;
  client?: { user?: { first_name?: string | null; last_name?: string | null; phone_number?: string | null } | null } | null;
};

const isFrLang = (language?: string | null) =>
  !(language || 'fr').toLowerCase().startsWith('en');

/** The order is finished and paid (cash confirmed, or the doorstep Mobile Money payment succeeded). */
export function isCompleteDeliveryDone(order: CompleteDeliveryOrderLike | null | undefined): boolean {
  if (!order) return false;
  const status = order.current_status ?? '';
  if (status === 'failed' || status === 'cancelled') return false;
  return (
    status === 'complete' ||
    status === 'delivered' ||
    order.payment_status === 'paid' ||
    Boolean(order.cash_collected_at)
  );
}

/** A doorstep Mobile Money request is waiting for the client. */
export function hasPendingDoorstepRequest(order: CompleteDeliveryOrderLike | null | undefined): boolean {
  if (!order || isCompleteDeliveryDone(order)) return false;
  return Boolean(order.cash_delivery_pending_mobile_payment);
}

/** How the client paid, for the completed state. */
export function completeDeliveryPaidBy(
  order: CompleteDeliveryOrderLike | null | undefined,
  cashConfirmedHere = false
): 'cash' | 'mobileMoney' {
  if (cashConfirmedHere) return 'cash';
  return order?.cash_collected_at ? 'cash' : 'mobileMoney';
}

/** Mask a phone for display, keeping the country code and last four digits. */
export function maskDoorstepPhone(phone: string | null | undefined): string | null {
  const raw = (phone ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 6) return null;
  const cc = raw.startsWith('+') ? '+' + digits.slice(0, Math.max(1, digits.length - 9)) : '';
  return (cc ? cc + ' ' : '') + '••• •• ' + digits.slice(-4);
}

export function completeDeliveryAmount(
  order: CompleteDeliveryOrderLike | null | undefined,
  language?: string | null
): string {
  return formatCashAmount(resolveClientCashToCollect(order), order?.currency || 'XAF', isFrLang(language));
}

export function completeDeliveryClientName(order: CompleteDeliveryOrderLike | null | undefined): string {
  const u = order?.client?.user;
  if (!u) return '';
  return [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
}

export function completeDeliveryCopy(language?: string | null) {
  const fr = isFrLang(language);
  const nb = '\u00A0';
  return {
    fr,
    button: fr ? 'Terminer la livraison' : 'Complete delivery',
    title: fr ? 'Terminer la livraison' : 'Complete delivery',
    howPaying: fr ? 'Comment le client paie-t-il' + nb + '?' : 'How is the client paying?',
    amountToCollect: fr ? 'Montant à encaisser' : 'Amount to collect',
    cashTitle: fr ? 'J’ai reçu le paiement en espèces' : 'I received the payment in cash',
    cashHint: fr
      ? 'Appuyez après avoir reçu le montant total. La livraison sera terminée.'
      : 'Tap after receiving the full amount. This completes the delivery.',
    requestTitle: fr ? 'Envoyer une demande de paiement' : 'Send a payment request',
    requestTo: (phone: string) => (fr ? 'Mobile Money au ' : 'Mobile Money to ') + phone,
    requestHint: fr
      ? 'Le client approuve la demande sur son téléphone.'
      : 'The client approves the request on their phone.',
    otherPhone: fr ? 'Utiliser un autre numéro de téléphone' : 'Use a different phone number',
    notNow: fr ? 'Pas maintenant' : 'Not now',
    close: fr ? 'Fermer' : 'Close',
    confirmCashTitle: (amount: string) =>
      fr ? 'Confirmer la réception de ' + amount + nb + '?' : 'Confirm ' + amount + ' received?',
    confirmCashHint: fr
      ? 'Confirmez uniquement si vous avez reçu le montant total en espèces.'
      : 'Only confirm if you received the full amount in cash.',
    confirm: fr ? 'Confirmer' : 'Confirm',
    back: fr ? 'Retour' : 'Back',
    otherPhoneTitle: fr ? 'Autre numéro de téléphone' : 'Different phone number',
    otherPhoneHint: fr
      ? 'La demande de paiement sera envoyée à ce numéro.'
      : 'The payment request will be sent to this number.',
    phoneInvalid: fr
      ? 'Saisissez un numéro de téléphone valide pour le pays sélectionné.'
      : 'Enter a valid phone number for the selected country.',
    sendRequest: fr ? 'Envoyer la demande' : 'Send request',
    waitingTitle: fr ? 'En attente du paiement' : 'Waiting for payment',
    checkPhone: fr ? 'Demandez au client de vérifier son téléphone' : 'Ask the client to check their phone',
    waitingForNamed: (name: string) =>
      fr
        ? 'En attente de l’approbation du paiement Mobile Money par ' + name + '.'
        : 'Waiting for ' + name + ' to approve the Mobile Money payment.',
    waitingFor: fr
      ? 'En attente de l’approbation du paiement Mobile Money par le client.'
      : 'Waiting for the client to approve the Mobile Money payment.',
    requestSentTo: fr ? 'Demande envoyée au' : 'Request sent to',
    autoComplete: fr
      ? 'La livraison se termine automatiquement lorsque le client paie.'
      : 'The delivery completes automatically when the client pays.',
    resend: fr ? 'Renvoyer la demande' : 'Resend request',
    resent: fr ? 'Demande renvoyée.' : 'Request sent again.',
    switchToCash: fr ? 'Passer aux espèces' : 'Switch to cash',
    completedTitle: fr ? 'Livraison terminée' : 'Delivery completed',
    completedMobile: fr
      ? 'Paiement Mobile Money reçu. Vous pouvez remettre la commande au client.'
      : 'Mobile Money payment received. You can hand over the order to the client.',
    completedCash: fr
      ? 'Espèces reçues. Vous pouvez remettre la commande au client.'
      : 'Cash received. You can hand over the order to the client.',
    amountReceived: fr ? 'Montant reçu' : 'Amount received',
    paymentMethod: fr ? 'Mode de paiement' : 'Payment method',
    cash: fr ? 'Espèces' : 'Cash',
    mobileMoney: 'Mobile Money',
    order: fr ? 'Commande' : 'Order',
    completedAt: fr ? 'Terminée à' : 'Completed at',
    backToOrders: fr ? 'Retour à mes commandes' : 'Back to my orders',
    viewOrder: fr ? 'Voir la commande' : 'View order',
    pendingCardTitle: fr ? 'En attente du paiement' : 'Waiting for payment',
    pendingCardAction: fr ? 'Voir la demande' : 'View request',
    error: fr ? 'Erreur lors de la finalisation.' : 'Failed to complete delivery.',
  };
}
