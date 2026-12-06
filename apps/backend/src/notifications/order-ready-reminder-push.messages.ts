import { normalizeLanguage } from './email-template-data';

export const ORDER_READY_REMINDER_EVENT = 'order_ready_reminder';

const NBSP = '\u00a0';
const MAX_ITEM_NAME_CHARS = 40;
/** Vowels (incl. accented) that take the elided French "d’" in front of them. */
const FR_ELISION_START = /^[aeiouyàâäéèêëîïôöùûüœ]/i;

export interface OrderReadyReminderCopyParams {
  orderNumber: string;
  /** First item's name, already trimmed. May be empty for an order with no named lines. */
  itemName?: string | null;
  /** Total line count; more than one appends " +N" to the item name. */
  itemCount?: number | null;
  preferredLanguage?: string | null;
}

export interface OrderReadyReminderCopy {
  title: string;
  body: string;
}

/** "Jollof Rice", or "Jollof Rice +2" when the order has more lines. */
export function formatReminderItemLabel(
  itemName?: string | null,
  itemCount?: number | null
): string {
  const trimmed = (itemName ?? '').trim();
  if (!trimmed) return '';
  const name =
    trimmed.length > MAX_ITEM_NAME_CHARS
      ? `${trimmed.slice(0, MAX_ITEM_NAME_CHARS - 1).trimEnd()}…`
      : trimmed;
  const extra = Math.max(0, Math.floor(Number(itemCount) || 0) - 1);
  return extra > 0 ? `${name} +${extra}` : name;
}

/**
 * "Is order ABC123 of Jollof Rice ready?" (EN) / "La commande ABC123 de Jollof
 * Rice est-elle prête ?" (FR, non-breaking space before the question mark).
 */
export function buildOrderReadyReminderCopy(
  params: OrderReadyReminderCopyParams
): OrderReadyReminderCopy {
  const isFr = normalizeLanguage(params.preferredLanguage) === 'fr';
  const label = formatReminderItemLabel(params.itemName, params.itemCount);
  if (isFr) {
    const elide = FR_ELISION_START.test(label);
    const of = label ? ` ${elide ? 'd’' : 'de '}${label}` : '';
    return {
      title: `Commande prête${NBSP}?`,
      body: `La commande ${params.orderNumber}${of} est-elle prête${NBSP}?`,
    };
  }
  return {
    title: 'Order ready?',
    body: `Is order ${params.orderNumber}${label ? ` of ${label}` : ''} ready?`,
  };
}
