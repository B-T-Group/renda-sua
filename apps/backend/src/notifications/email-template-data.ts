import { businessOrderItemsAmount } from '../orders/business-order-amount.util';
import type { NotificationData } from './notification-types';

export type EmailLocale = 'en' | 'fr';

export function normalizeLanguage(lang?: string | null): EmailLocale {
  if (!lang?.trim()) return 'fr';
  return lang.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
}

const ORDER_STATUS_LABELS: Record<string, { en: string; fr: string }> = {
  pending: { en: 'Pending', fr: 'En attente' },
  pending_payment: { en: 'Awaiting payment', fr: 'En attente de paiement' },
  confirmed: { en: 'Confirmed', fr: 'Confirmée' },
  preparing: { en: 'Preparing', fr: 'En préparation' },
  ready_for_pickup: { en: 'Ready for pickup', fr: 'Prête pour le retrait' },
  assigned_to_agent: { en: 'Assigned to agent', fr: 'Assignée à un agent' },
  picked_up: { en: 'Picked up', fr: 'Récupérée' },
  in_transit: { en: 'In transit', fr: 'En transit' },
  out_for_delivery: { en: 'Out for delivery', fr: 'En cours de livraison' },
  delivered: { en: 'Delivered', fr: 'Livrée' },
  complete: { en: 'Completed', fr: 'Terminée' },
  cancelled: { en: 'Cancelled', fr: 'Annulée' },
  failed: { en: 'Delivery failed', fr: 'Livraison échouée' },
  refunded: { en: 'Refunded', fr: 'Remboursée' },
};

export function formatOrderStatusLabel(
  status: string | undefined,
  locale: EmailLocale
): string {
  const key = (status || '').trim().toLowerCase();
  const entry = ORDER_STATUS_LABELS[key];
  if (entry) return entry[locale];
  if (!key) return locale === 'fr' ? 'Mise à jour' : 'Updated';
  return key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function labels(locale: EmailLocale, isPickup = false) {
  return locale === 'fr'
    ? {
        est: isPickup ? 'Date de retrait&nbsp;:' : 'Livraison estimée&nbsp;:',
        spec: 'Instructions spéciales&nbsp;:',
        notes: 'Motif&nbsp;:',
        agent: 'Agent de livraison&nbsp;:',
      }
    : {
        est: isPickup ? 'Pickup date:' : 'Estimated delivery:',
        spec: 'Special instructions:',
        notes: 'Reason:',
        agent: 'Delivery agent:',
      };
}

export function buildEstimatedDeliverySection(
  value: string | undefined,
  locale: EmailLocale,
  fulfillmentMethod?: string | null
): string {
  if (!value?.trim()) return '';
  const L = labels(locale, fulfillmentMethod === 'pickup');
  return '<p style="margin:6px 0;font-size:14px;color:#0F172A;"><strong>' + L.est + '</strong> ' + esc(value) + '</p>';
}

export function buildSpecialInstructionsSection(
  value: string | undefined,
  locale: EmailLocale
): string {
  if (!value?.trim()) return '';
  const L = labels(locale);
  return '<p style="margin:6px 0;font-size:14px;color:#0F172A;"><strong>' + L.spec + '</strong> ' + esc(value) + '</p>';
}

export function buildNotesSection(
  value: string | undefined,
  locale: EmailLocale
): string {
  if (!value?.trim()) return '';
  const L = labels(locale);
  return '<p style="margin:6px 0;font-size:14px;color:#0F172A;"><strong>' + L.notes + '</strong> ' + esc(value) + '</p>';
}

export function buildAgentNameSection(
  agentName: string | undefined,
  locale: EmailLocale
): string {
  if (!agentName?.trim()) return '';
  const L = labels(locale);
  return '<p style="margin:6px 0;font-size:14px;color:#0F172A;"><strong>' + L.agent + '</strong> ' + esc(agentName) + '</p>';
}

export function buildBusinessLocationSection(
  name: string | undefined,
  locale: EmailLocale
): string {
  const n = name?.trim();
  if (!n) return '';
  const label = locale === 'fr' ? 'Point de vente&nbsp;:' : 'Location:';
  return '<p style="margin:6px 0;font-size:14px;color:#0F172A;"><strong>' + label + '</strong> ' + esc(n) + '</p>';
}

export function buildReadyNextStepHtml(
  data: NotificationData,
  locale: EmailLocale
): string {
  const isPickup = data.fulfillmentMethod === 'pickup';
  const classicPayAtPickup =
    data.paymentTiming === 'pay_at_pickup' &&
    data.payAfterMerchantConfirm !== true;
  if (!isPickup) {
    return locale === 'fr'
      ? '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Votre commande est prête. Un livreur sera bientôt assigné pour la récupérer et vous la livrer.</p>'
      : '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Your order is now ready for pickup. A delivery agent will be assigned shortly to collect and deliver your order.</p>';
  }
  const asap = data.fulfillmentTiming === 'asap';
  if (classicPayAtPickup) {
    return locale === 'fr'
      ? asap
        ? '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Votre commande est prête au magasin. Venez dès qu’elle est prête. À votre arrivée, appuyez sur Payer dans l’application et approuvez la demande de paiement mobile sur votre téléphone. Une fois payée, vous pouvez récupérer votre commande.</p>'
        : '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Votre commande est prête au magasin. Rendez-vous pendant le créneau prévu. À votre arrivée, appuyez sur Payer dans l’application et approuvez la demande de paiement mobile sur votre téléphone. Une fois payée, vous pouvez récupérer votre commande.</p>'
      : asap
        ? '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Your order is ready at the store. Come as soon as it is ready. When you arrive, tap Pay in the app and approve the mobile money request on your phone. Once paid, you can collect your order.</p>'
        : '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Your order is ready at the store. Come during your pickup slot. When you arrive, tap Pay in the app and approve the mobile money request on your phone. Once paid, you can collect your order.</p>';
  }
  return locale === 'fr'
    ? asap
      ? '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Votre commande est prête au magasin. Venez dès qu’elle est prête. À votre arrivée, appuyez sur Terminer la commande dans l’application.</p>'
      : '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Votre commande est prête au magasin. Rendez-vous pendant le créneau de retrait. À votre arrivée, appuyez sur Terminer la commande dans l’application.</p>'
    : asap
      ? '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Your order is ready at the store. Come as soon as it is ready. When you arrive, tap Complete order in the app.</p>'
      : '<p style="margin:12px 0;font-size:15px;color:#0F172A;">Your order is ready at the store. Come during your pickup slot. When you arrive, tap Complete order in the app.</p>';
}

export function buildOrderItemsHtml(
  items: NotificationData['orderItems'],
  currency: string,
  variant: 'default' | 'agentAssigned',
  /** Business emails: net-priced lines show the business's own price. */
  businessView = false,
  locale: EmailLocale = 'en'
): string {
  if (!items?.length) return '';
  const cur = esc(currency);
  const qtyLabel = locale === 'fr' ? 'Qté' : 'Qty';
  const rows = items
    .map((item) => {
      const name = esc(item.name || '');
      const qty = item.quantity;
      const own = item.merchantUnitPrice;
      const price =
        businessView && own != null && Number.isFinite(Number(own))
          ? Math.round(Number(own) * (Number(qty) || 1) * 100) / 100
          : item.totalPrice;
      const nameHtml = variant === 'agentAssigned' ? '<strong>' + name + '</strong>' : name;
      return '<tr><td style="padding:8px 0;border-bottom:1px solid #E2E8F0;font-size:14px;color:#0F172A;">' + nameHtml + ' <span style="color:#64748B;">(' + qtyLabel + '&nbsp;' + qty + ')</span></td><td align="right" style="padding:8px 0;border-bottom:1px solid #E2E8F0;font-size:14px;color:#0F172A;white-space:nowrap;">' + cur + ' ' + price + '</td></tr>';
    })
    .join('');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">' + rows + '</table>';
}

export function buildProximityVariables(
  agentName: string,
  orderData: {
    orderId: string;
    orderNumber: string;
    businessName: string;
    businessAddress: string;
  },
  message: string,
  actionUrl?: string
): Record<string, string | number> {
  return {
    recipientName: esc(agentName),
    orderNumber: esc(orderData.orderNumber),
    orderId: esc(orderData.orderId),
    businessName: esc(orderData.businessName),
    businessAddress: esc(orderData.businessAddress),
    message: esc(message),
    ...(actionUrl ? { actionUrl } : {}),
    currentYear: new Date().getFullYear(),
  };
}

function buildDeliveryFeeRow(data: NotificationData, locale: EmailLocale): string {
  const label = locale === 'fr' ? 'Frais de livraison' : 'Delivery Fee';
  const cur = esc(data.currency || 'USD');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td style="padding:8px 0;border-bottom:1px solid #E2E8F0;font-size:14px;color:#64748B;">' + label + '</td><td align="right" style="padding:8px 0;border-bottom:1px solid #E2E8F0;font-size:14px;color:#0F172A;white-space:nowrap;">' + cur + ' ' + (data.deliveryFee || 0) + '</td></tr></table>';
}

function buildServiceFeeRow(data: NotificationData, locale: EmailLocale): string {
  const fee = Number(data.serviceFee) || 0;
  if (fee <= 0) return '';
  const label = locale === 'fr' ? 'Frais de service' : 'Service fee';
  const cur = esc(data.currency || 'USD');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td style="padding:8px 0;border-bottom:1px solid #E2E8F0;font-size:14px;color:#64748B;">' + label + '</td><td align="right" style="padding:8px 0;border-bottom:1px solid #E2E8F0;font-size:14px;color:#0F172A;white-space:nowrap;">' + cur + ' ' + fee + '</td></tr></table>';
}

export function buildResendTemplateVariables(
  data: NotificationData,
  userType: string,
  locale: EmailLocale,
  options?: {
    orderItemsVariant?: 'default' | 'agentAssigned';
    /** Client order-created email: tax and total are what the client paid (combined tax, total incl. tax). */
    clientPaidTotals?: boolean;
    /** Env-based deep/web link to the order screen for the recipient. */
    actionUrl?: string;
  }
): Record<string, string | number> {
  const variant = options?.orderItemsVariant ?? 'default';
  const cur = data.currency || 'USD';
  const htmlBlocks: Record<string, string> = {
    ORDER_ITEMS_HTML: buildOrderItemsHtml(
      data.orderItems || [],
      cur,
      variant,
      userType === 'business',
      locale
    ),
    ESTIMATED_DELIVERY_SECTION_HTML: buildEstimatedDeliverySection(
      data.estimatedDeliveryTime,
      locale,
      data.fulfillmentMethod
    ),
    SPECIAL_INSTRUCTIONS_SECTION_HTML: buildSpecialInstructionsSection(
      data.specialInstructions,
      locale
    ),
    NOTES_SECTION_HTML: buildNotesSection(data.notes, locale),
    AGENT_NAME_SECTION_HTML: buildAgentNameSection(data.agentName, locale),
    BUSINESS_LOCATION_SECTION_HTML:
      userType === 'client'
        ? buildBusinessLocationSection(data.businessLocationName, locale)
        : '',
    READY_NEXT_STEP_HTML: buildReadyNextStepHtml(data, locale),
    // Business emails never show the client's service fee (Samuel, 2026-12-13).
    SERVICE_FEE_ROW_HTML:
      userType === 'business' ? '' : buildServiceFeeRow(data, locale),
    DELIVERY_FEE_ROW_HTML:
      userType === 'business' ? '' : buildDeliveryFeeRow(data, locale),
  };
  const estRaw = data.estimatedDeliveryTime;
  const est =
    estRaw !== null &&
    estRaw !== undefined &&
    String(estRaw).trim() !== ''
      ? esc(String(estRaw).trim())
      : '';

  const businessVerified =
    typeof data.businessVerified === 'boolean'
      ? String(data.businessVerified)
      : '';

  const base: Record<string, string | number> = {
    orderId: esc(data.orderId || 'Unknown'),
    orderNumber: esc(data.orderNumber || 'Unknown'),
    orderStatus: esc(formatOrderStatusLabel(data.orderStatus, locale)),
    subtotal: data.subtotal || 0,
    deliveryFee: data.deliveryFee || 0,
    taxAmount: data.taxAmount || 0,
    totalAmount: data.totalAmount || 0,
    currency: esc(cur),
    deliveryAddress: esc(data.deliveryAddress || 'Unknown Address'),
    specialInstructions: data.specialInstructions?.trim()
      ? esc(data.specialInstructions.trim())
      : '',
    notes: data.notes?.trim() ? esc(data.notes.trim()) : '',
    estimatedDeliveryTime: est,
    deliveryTimeWindow: est,
    businessVerified,
    ...(options?.actionUrl ? { actionUrl: options.actionUrl } : {}),
    currentYear: new Date().getFullYear(),
    ...htmlBlocks,
  };

  switch (userType) {
    case 'client':
      return {
        ...base,
        recipientName: esc(data.clientName || ''),
        businessName: esc(data.businessName || ''),
        agentName: esc(data.agentName || 'Delivery Agent'),
        ...(options?.clientPaidTotals && data.clientTotals
          ? {
              taxAmount: data.clientTotals.taxTotal,
              totalAmount: data.clientTotals.totalPaid,
            }
          : {}),
      };
    case 'business': {
      const items = businessEmailItemsAmount(data);
      const net = Number(data.pricingVersion) >= 2;
      return {
        ...base,
        subtotal: items,
        // The business does not receive the delivery fee.
        deliveryFee: 0,
        // Legacy: item tax stayed with Rendasua. Net pricing: item tax is paid to the business.
        taxAmount: net ? Number(data.itemTaxAmount) || 0 : 0,
        totalAmount: net
          ? Math.round((items + (Number(data.itemTaxAmount) || 0)) * 100) / 100
          : items,
        recipientName: esc(data.businessName || ''),
        clientName: esc(data.clientName || ''),
        agentName: esc(data.agentName || 'Delivery Agent'),
      };
    }
    case 'agent':
      return {
        ...base,
        recipientName: esc(data.agentName || ''),
        clientName: esc(data.clientName || ''),
        businessName: esc(data.businessName || ''),
      };
    default:
      return base;
  }
}

function businessEmailItemsAmount(data: NotificationData): number {
  return businessOrderItemsAmount({
    pricing_version: data.pricingVersion,
    merchant_items_subtotal: data.merchantItemsSubtotal,
    subtotal: data.subtotal,
    order_items: (data.orderItems || []).map((i) => ({
      total_price: i.totalPrice,
      unit_price: i.unitPrice,
      merchant_unit_price: i.merchantUnitPrice,
      quantity: i.quantity,
    })),
  });
}
