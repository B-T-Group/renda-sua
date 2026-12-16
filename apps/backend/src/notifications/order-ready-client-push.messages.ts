import { tableCore } from './order-table-push.messages';

const isFr = (language?: string | null): boolean =>
  (language || '').toLowerCase().startsWith('fr');

export interface ClientReadyPushInput {
  orderNumber: string;
  language?: string | null;
  /** orders.eat_in: cooked-food order the client eats at the restaurant. */
  eatIn?: boolean | null;
  /** orders.table_label, when the restaurant set a table. */
  tableLabel?: string | null;
}

/**
 * Client push when the business marks an order ready (ready_for_pickup).
 *
 * - Pickup: "Your order is ready" / ready to collect.
 * - Eat-in: "Your food is ready", plus the table when one is set.
 *
 * Rendered in the client's own preferred language.
 */
export function buildClientReadyPushMessage(
  input: ClientReadyPushInput
): { title: string; body: string } {
  const fr = isFr(input.language);
  const n = input.orderNumber;
  if (input.eatIn) {
    const table = input.tableLabel?.trim();
    if (fr) {
      return {
        title: 'Votre plat est prêt',
        body: table
          ? `Votre commande ${n} est prête. Elle sera servie à la table ${tableCore(table)}.`
          : `Votre commande ${n} est prête. Elle sera servie à votre table.`,
      };
    }
    return {
      title: 'Your food is ready',
      body: table
        ? `Your order ${n} is ready. It will be served at Table ${tableCore(table)}.`
        : `Your order ${n} is ready. It will be served at your table.`,
    };
  }
  if (fr) {
    return {
      title: 'Votre commande est prête',
      body: `Votre commande ${n} est prête à être récupérée.`,
    };
  }
  return {
    title: 'Your order is ready',
    body: `Your order ${n} is ready to collect.`,
  };
}
