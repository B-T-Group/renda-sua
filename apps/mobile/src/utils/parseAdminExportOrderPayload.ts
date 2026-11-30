/**
 * Reads an `admin_export_order_submitted` push payload (new or resubmitted
 * export order alert sent to superusers and order managers).
 *
 * Returns the export order id, or `null` when the payload is for another feature.
 */
export function parseAdminExportOrderPayload(
  data: Record<string, unknown> | undefined
): string | null {
  if (!data || data.type !== 'admin_export_order_submitted') return null;
  const raw = data.exportOrderId;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  const url = typeof data.url === 'string' ? data.url : '';
  const match = /\/admin\/export-orders\/([^/?#]+)/.exec(url);
  return match ? decodeURIComponent(match[1]) : null;
}
