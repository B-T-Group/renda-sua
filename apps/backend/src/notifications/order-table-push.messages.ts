/**
 * Client copy for the table a kitchen gives an eat-in cooked-food order.
 * The table and the business name lead the title ("Table 5 is reserved for
 * you at Chez Mama Ngo"). FR uses "vous", the curly apostrophe and a
 * non-breaking space before : ? ! %.
 */

const NBSP = '\u00A0';

function isFr(language?: string | null): boolean {
  return (language || '').toLowerCase().startsWith('fr');
}

/**
 * Table label without a leading "Table" word, so "5", "Table 5" and
 * "table 5" all read "Table 5" / "la table 5". Other labels ("T3",
 * "Terrasse 2") are kept as typed.
 */
export function tableCore(table: string): string {
  const value = table.trim();
  const stripped = value.replace(/^(table|tbl\.?)\s*/i, '').trim();
  return stripped || value;
}

/** "Table 5" (EN, capitalised) / "table 5" (FR, inside a sentence). */
export function tableName(table: string, language?: string | null): string {
  return `${isFr(language) ? 'table' : 'Table'} ${tableCore(table)}`;
}

function cleanBusiness(name?: string | null): string | null {
  const value = name?.trim();
  if (!value || value === 'Unknown Business') return null;
  return value;
}

/** "Table 5 is reserved for you at Chez Mama Ngo" / "La table 5 vous est réservée chez Chez Mama Ngo" */
export function tableReservedTitle(
  table: string,
  businessName?: string | null,
  language?: string | null
): string {
  const biz = cleanBusiness(businessName);
  const core = tableCore(table);
  if (isFr(language)) {
    return biz
      ? `La table ${core} vous est réservée chez ${biz}`
      : `La table ${core} vous est réservée`;
  }
  return biz
    ? `Table ${core} is reserved for you at ${biz}`
    : `Table ${core} is reserved for you`;
}

/** "Your table changed: Table 3 at Chez Mama Ngo" / "Votre table a changé : table 3 chez Chez Mama Ngo" */
export function tableChangedTitle(
  table: string,
  businessName?: string | null,
  language?: string | null
): string {
  const biz = cleanBusiness(businessName);
  const name = tableName(table, language);
  if (isFr(language)) {
    return biz
      ? `Votre table a changé${NBSP}: ${name} chez ${biz}`
      : `Votre table a changé${NBSP}: ${name}`;
  }
  return biz
    ? `Your table changed: ${name} at ${biz}`
    : `Your table changed: ${name}`;
}

/** Push sent when the kitchen assigns or changes a table after confirm. */
export function buildOrderTablePushMessage(params: {
  orderNumber: string;
  table: string;
  changed: boolean;
  previousTable?: string | null;
  businessName?: string | null;
  preferredLanguage?: string | null;
}): { title: string; body: string } {
  const lang = params.preferredLanguage;
  const fr = isFr(lang);
  const previous = params.previousTable?.trim() || null;
  if (params.changed) {
    const title = tableChangedTitle(params.table, params.businessName, lang);
    const now = tableName(params.table, lang);
    if (fr) {
      return {
        title,
        body: previous
          ? `La commande ${params.orderNumber} est maintenant à la ${now} au lieu de la ${tableName(previous, lang)}.`
          : `La commande ${params.orderNumber} est maintenant à la ${now}.`,
      };
    }
    return {
      title,
      body: previous
        ? `Order ${params.orderNumber} is now at ${now} instead of ${tableName(previous, lang)}.`
        : `Order ${params.orderNumber} is now at ${now}.`,
    };
  }
  return {
    title: tableReservedTitle(params.table, params.businessName, lang),
    body: fr
      ? `Pour la commande ${params.orderNumber}. Installez-vous à cette table à votre arrivée.`
      : `For order ${params.orderNumber}. Sit there when you arrive.`,
  };
}

/** One line for the in-app notification feed (user_messages has no title). */
export function inAppTableMessage(title: string, body: string): string {
  return `${title}. ${body}`;
}

export const ORDER_TABLE_ASSIGNED_MESSAGE_TYPE = 'ORDER_TABLE_ASSIGNED';
export const ORDER_TABLE_CHANGED_MESSAGE_TYPE = 'ORDER_TABLE_CHANGED';
