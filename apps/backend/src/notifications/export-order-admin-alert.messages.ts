import { escapeEmailHtml, renderBrandedEmailHtml } from './email-layout.util';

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

export function buildExportOrderAdminAlert(
  params: ExportOrderAdminAlertParams,
  adminUrl: string
): ExportOrderAdminAlertCopy {
  const bc = params.bcNumber?.trim() || params.orderId;
  const displayRef = params.bcNumber?.trim() ? 'export order <strong>' + escapeEmailHtml(params.bcNumber.trim()) + '</strong>' : 'an export order';
  const item = params.itemName?.trim() || 'Export product';
  const qty = params.quantity + ' ' + (params.unit?.trim() || 'ea');
  const market = params.buyerCountryCode?.trim().toUpperCase() || '—';
  const seller = params.sellerBusinessName?.trim() || '—';
  const verb = params.resubmitted ? 'resubmitted' : 'submitted';
  const heading = params.resubmitted
    ? 'Export order resubmitted'
    : 'New export order';
  const bodyHtml = [
    '<p style="margin:0 0 14px 0;">A buyer ' + verb + ' ' + displayRef + '. It is waiting for review.</p>',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;"><tr><td style="padding:16px 18px;">',
    '<p style="margin:6px 0;font-size:14px;"><strong>Item:</strong> ' + escapeEmailHtml(item) + '</p>',
    '<p style="margin:6px 0;font-size:14px;"><strong>Quantity:</strong> ' + escapeEmailHtml(qty) + '</p>',
    '<p style="margin:6px 0;font-size:14px;"><strong>Buyer market:</strong> ' + escapeEmailHtml(market) + '</p>',
    '<p style="margin:6px 0;font-size:14px;"><strong>Seller:</strong> ' + escapeEmailHtml(seller) + '</p>',
    '</td></tr></table>',
  ].join('');
  return {
    subject: heading + ' ' + bc + ' — ' + item + ' ×' + params.quantity,
    pushTitle: heading + ' ' + bc,
    pushBody: item + ' ×' + params.quantity + ' · buyer ' + market + ' · seller ' + seller + '. Review it now.',
    html: renderBrandedEmailHtml({
      locale: 'en',
      eyebrow: 'Admin alert',
      title: heading,
      subtitle: 'Waiting for export team review',
      bodyHtml,
      ctaLabel: 'Open the export order',
      ctaUrl: adminUrl,
    }),
  };
}
