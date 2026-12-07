/**
 * Client copy for the table a kitchen gives an eat-in cooked-food order.
 * FR uses a non-breaking space before the colon.
 */

const NBSP = '\u00A0';

function isFr(language?: string | null): boolean {
  return (language || '').toLowerCase().startsWith('fr');
}

/** "Your table: T4" / "Votre table : T4" */
export function tableLine(table: string, language?: string | null): string {
  return isFr(language)
    ? `Votre table${NBSP}: ${table}`
    : `Your table: ${table}`;
}

/** Appends the table to the confirm push body (one push, not two). */
export function appendTableToConfirmBody(
  body: string,
  table: string | null | undefined,
  language?: string | null
): string {
  const value = table?.trim();
  if (!value) return body;
  const trimmed = body.trimEnd();
  const sep = /[.!?]$/.test(trimmed) ? ' ' : '. ';
  return `${trimmed}${sep}${tableLine(value, language)}.`;
}

/** Push sent when the kitchen assigns or changes a table after confirm. */
export function buildOrderTablePushMessage(params: {
  orderNumber: string;
  table: string;
  changed: boolean;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const fr = isFr(params.preferredLanguage);
  const title = tableLine(params.table, params.preferredLanguage);
  if (fr) {
    return {
      title,
      body: params.changed
        ? `La table de votre commande ${params.orderNumber} a changé.`
        : `Pour votre commande ${params.orderNumber}.`,
    };
  }
  return {
    title,
    body: params.changed
      ? `Your table for order ${params.orderNumber} changed.`
      : `For your order ${params.orderNumber}.`,
  };
}
