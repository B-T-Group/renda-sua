/**
 * Business copy for "the client has arrived" on an eat-in order.
 *
 * EN with a table:    "Jean Dupont has arrived" / "Reserved for table T4 · Order #70755812"
 * EN without a table: "Jean Dupont has arrived" / "Eat-in order #70755812"
 * FR with a table:    "Votre client Jean Dupont est là" / "Table réservée : T4 · Commande n° 70755812"
 * FR without a table: "Votre client Jean Dupont est là" / "Commande sur place n° 70755812"
 *
 * Without a client name the title falls back to "Your client has arrived" /
 * "Votre client est là". FR keeps the curly apostrophe and a non-breaking
 * space before : ? ! %. The copy is built once per recipient, in that
 * recipient's own language.
 */
import { tableCore } from './order-table-push.messages';

const NBSP = '\u00A0';

function isFr(language?: string | null): boolean {
  return (language || '').toLowerCase().startsWith('fr');
}

function fullName(first?: string | null, last?: string | null): string {
  return [first, last]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');
}

/** Order number as the other notices print it, minus any leading "#". */
function cleanNumber(orderNumber: string): string {
  return (orderNumber || '').trim().replace(/^#\s*/, '');
}

/** "Jean Dupont has arrived" / "Votre client Jean Dupont est là" */
export function clientArrivedTitle(params: {
  clientFirstName?: string | null;
  clientLastName?: string | null;
  language?: string | null;
}): string {
  const name = fullName(params.clientFirstName, params.clientLastName);
  if (isFr(params.language)) {
    return name ? `Votre client ${name} est là` : 'Votre client est là';
  }
  return name ? `${name} has arrived` : 'Your client has arrived';
}

/** One line under the title: the table (when there is one) and the order. */
export function clientArrivedBody(params: {
  orderNumber: string;
  table?: string | null;
  language?: string | null;
}): string {
  const number = cleanNumber(params.orderNumber);
  const table = params.table?.trim() ? tableCore(params.table) : null;
  if (isFr(params.language)) {
    return table
      ? `Table réservée${NBSP}: ${table} · Commande n° ${number}`
      : `Commande sur place n° ${number}`;
  }
  return table
    ? `Reserved for table ${table} · Order #${number}`
    : `Eat-in order #${number}`;
}

/** One line for the in-app feed (user_messages has no title). */
export function inAppArrivedMessage(title: string, body: string): string {
  return `${title}. ${body}`;
}

export const ORDER_CLIENT_ARRIVED_MESSAGE_TYPE = 'ORDER_CLIENT_ARRIVED';
export const ORDER_CLIENT_ARRIVED_EVENT = 'order_client_arrived';
