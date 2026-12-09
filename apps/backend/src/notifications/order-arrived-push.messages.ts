/**
 * Business copy for "the client has arrived" on an eat-in order.
 * Title: "Client has arrived · Table T4" (the table part is left out when the
 * order has none). FR keeps the curly apostrophe
 * and a non-breaking space before : ? ! %.
 */
import { tableCore } from './order-table-push.messages';

const NBSP = '\u00A0';

function isFr(language?: string | null): boolean {
  return (language || '').toLowerCase().startsWith('fr');
}

/** "Client has arrived · Table T4" / "Le client est arrivé · Table T4" */
export function clientArrivedTitle(
  table?: string | null,
  language?: string | null
): string {
  const core = table?.trim() ? tableCore(table) : null;
  const base = isFr(language) ? 'Le client est arrivé' : 'Client has arrived';
  return core ? `${base} · Table ${core}` : base;
}

/** One line under the title: which order, and what to do. */
export function clientArrivedBody(params: {
  orderNumber: string;
  table?: string | null;
  language?: string | null;
}): string {
  const { orderNumber, language } = params;
  const hasTable = !!params.table?.trim();
  if (isFr(language)) {
    return hasTable
      ? `Commande ${orderNumber}${NBSP}: le client est à sa table.`
      : `Commande ${orderNumber}${NBSP}: le client est sur place.`;
  }
  return hasTable
    ? `Order ${orderNumber}: the client is at their table.`
    : `Order ${orderNumber}: the client is here.`;
}

/** One line for the in-app feed (user_messages has no title). */
export function inAppArrivedMessage(title: string, body: string): string {
  return `${title}. ${body}`;
}

export const ORDER_CLIENT_ARRIVED_MESSAGE_TYPE = 'ORDER_CLIENT_ARRIVED';
export const ORDER_CLIENT_ARRIVED_EVENT = 'order_client_arrived';
