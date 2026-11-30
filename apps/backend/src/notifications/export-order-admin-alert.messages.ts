/** Copy for the ops alert sent when a buyer submits (or resubmits) an export order. */
export interface ExportOrderAdminAlertParams {
  orderId: string;
  bcNumber: string | null;
  itemName: string;
  quantity: number;
  unit?: string | null;
  buyerCountryCode: string | null;
  sellerBusinessName: string | null;
  /** True when the buyer resubmitted after changes were requested. */
  resubmitted?: boolean;
}

export interface ExportOrderAdminAlertCopy {
  subject: string;
  html: string;
  pushTitle: string;
  pushBody: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildExportOrderAdminAlert(
  params: ExportOrderAdminAlertParams,
  adminUrl: string
): ExportOrderAdminAlertCopy {
  const bc = params.bcNumber?.trim() || params.orderId;
  const item = params.itemName?.trim() || 'Export product';
  const qty = `${params.quantity} ${params.unit?.trim() || 'ea'}`;
  const market = params.buyerCountryCode?.trim().toUpperCase() || '—';
  const seller = params.sellerBusinessName?.trim() || '—';
  const verb = params.resubmitted ? 'resubmitted' : 'submitted';
  const heading = params.resubmitted
    ? 'Export order resubmitted'
    : 'New export order';
  return {
    subject: `${heading} ${bc} — ${item} ×${params.quantity}`,
    pushTitle: `${heading} ${bc}`,
    pushBody: `${item} ×${params.quantity} · buyer ${market} · seller ${seller}. Review it now.`,
    html: `
        <p>A buyer ${verb} export order <strong>${escapeHtml(
      bc
    )}</strong>. It is waiting for review.</p>
        <ul>
          <li><strong>Item:</strong> ${escapeHtml(item)}</li>
          <li><strong>Quantity:</strong> ${escapeHtml(qty)}</li>
          <li><strong>Buyer market:</strong> ${escapeHtml(market)}</li>
          <li><strong>Seller:</strong> ${escapeHtml(seller)}</li>
        </ul>
        <p><a href="${escapeHtml(adminUrl)}">Open the export order</a></p>
      `,
  };
}
