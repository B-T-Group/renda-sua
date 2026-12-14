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

function labels(locale: EmailLocale, isPickup = false) {
  return locale === 'fr'
    ? {
        est: isPickup ? 'Date de retrait :' : 'Livraison estimée :',
        spec: 'Instructions spéciales :',
        notes: 'Raison :',
        agent: 'Agent de livraison :',
      }
    : {
        est: isPickup ? 'Pickup date:' : 'Estimated Delivery:',
        spec: 'Special Instructions:',
        notes: 'Reason:',
        agent: 'Delivery Agent:',
      };
}

export function buildEstimatedDeliverySection(
  value: string | undefined,
  locale: EmailLocale,
  fulfillmentMethod?: string | null
): string {
  if (!value?.trim()) return '';
  const L = labels(locale, fulfillmentMethod === 'pickup');
  return `<p><strong>${L.est}</strong> ${esc(value)}</p>`;
}

export function buildSpecialInstructionsSection(
  value: string | undefined,
  locale: EmailLocale
): string {
  if (!value?.trim()) return '';
  const L = labels(locale);
  return `<p><strong>${L.spec}</strong> ${esc(value)}</p>`;
}

export function buildNotesSection(
  value: string | undefined,
  locale: EmailLocale
): string {
  if (!value?.trim()) return '';
  const L = labels(locale);
  return `<p><strong>${L.notes}</strong> ${esc(value)}</p>`;
}

export function buildAgentNameSection(
  agentName: string | undefined,
  locale: EmailLocale
): string {
  if (!agentName?.trim()) return '';
  const L = labels(locale);
  return `<p><strong>${L.agent}</strong> ${esc(agentName)}</p>`;
}

export function buildBusinessLocationSection(
  name: string | undefined,
  locale: EmailLocale
): string {
  const n = name?.trim();
  if (!n) return '';
  const label = locale === 'fr' ? 'Lieu' : 'Location';
  return `<p><strong>${label} :</strong> ${esc(n)}</p>`;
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
      ? `<p>Votre commande est prête. Un livreur sera bientôt assigné pour la récupérer et vous la livrer.</p>`
      : `<p>Your order is now ready for pickup. A delivery agent will be assigned shortly to collect and deliver your order.</p>`;
  }
  const asap = data.fulfillmentTiming === 'asap';
  if (classicPayAtPickup) {
    return locale === 'fr'
      ? asap
        ? `<p>Votre commande est prête au magasin. Venez dès qu'elle est prête. À votre arrivée, appuyez sur Payer dans l'application et approuvez la demande de paiement mobile sur votre téléphone. Une fois payée, vous pouvez récupérer votre commande.</p>`
        : `<p>Votre commande est prête au magasin. Rendez-vous pendant le créneau prévu. À votre arrivée, appuyez sur Payer dans l'application et approuvez la demande de paiement mobile sur votre téléphone. Une fois payée, vous pouvez récupérer votre commande.</p>`
      : asap
        ? `<p>Your order is ready at the store. Come as soon as it is ready. When you arrive, tap Pay in the app and approve the mobile money request on your phone. Once paid, you can collect your order.</p>`
        : `<p>Your order is ready at the store. Come during your pickup slot. When you arrive, tap Pay in the app and approve the mobile money request on your phone. Once paid, you can collect your order.</p>`;
  }
  return locale === 'fr'
    ? asap
      ? `<p>Votre commande est prête au magasin. Venez dès qu'elle est prête. À votre arrivée, appuyez sur Terminer la commande dans l'application.</p>`
      : `<p>Votre commande est prête au magasin. Rendez-vous pendant le créneau de retrait. À votre arrivée, appuyez sur Terminer la commande dans l'application.</p>`
    : asap
      ? `<p>Your order is ready at the store. Come as soon as it is ready. When you arrive, tap Complete order in the app.</p>`
      : `<p>Your order is ready at the store. Come during your pickup slot. When you arrive, tap Complete order in the app.</p>`;
}

export function buildOrderItemsHtml(
  items: NotificationData['orderItems'],
  currency: string,
  variant: 'default' | 'agentAssigned',
  /** Business emails: net-priced lines show the business's own price. */
  businessView = false
): string {
  if (!items?.length) return '';
  const cur = esc(currency);
  return items
    .map((item) => {
      const name = esc(item.name || '');
      const qty = item.quantity;
      const own = item.merchantUnitPrice;
      const price =
        businessView && own != null && Number.isFinite(Number(own))
          ? Math.round(Number(own) * (Number(qty) || 1) * 100) / 100
          : item.totalPrice;
      if (variant === 'agentAssigned') {
        return `<div style="padding: 5px 0; border-bottom: 1px solid #eee"><strong>${name}</strong> - Qty: ${qty} - ${cur} ${price}</div>`;
      }
      return `<div class="item-row"><span>${name} (Qty: ${qty})</span><span>${cur} ${price}</span></div>`;
    })
    .join('');
}

export function buildProximityVariables(
  agentName: string,
  orderData: {
    orderId: string;
    orderNumber: string;
    businessName: string;
    businessAddress: string;
  },
  message: string
): Record<string, string | number> {
  return {
    recipientName: esc(agentName),
    orderNumber: esc(orderData.orderNumber),
    orderId: esc(orderData.orderId),
    businessName: esc(orderData.businessName),
    businessAddress: esc(orderData.businessAddress),
    message: esc(message),
    currentYear: new Date().getFullYear(),
  };
}

function buildDeliveryFeeRow(data: NotificationData, locale: EmailLocale): string {
  const label = locale === 'fr' ? 'Frais de Livraison' : 'Delivery Fee';
  const cur = esc(data.currency || 'USD');
  return `<div class="item-row"><span>${label}</span><span>${cur} ${data.deliveryFee || 0}</span></div>`;
}

function buildServiceFeeRow(data: NotificationData, locale: EmailLocale): string {
  const fee = Number(data.serviceFee) || 0;
  if (fee <= 0) return '';
  const label = locale === 'fr' ? 'Frais de service' : 'Service fee';
  const cur = esc(data.currency || 'USD');
  return `<div class="item-row"><span>${label}</span><span>${cur} ${fee}</span></div>`;
}

export function buildResendTemplateVariables(
  data: NotificationData,
  userType: string,
  locale: EmailLocale,
  options?: {
    orderItemsVariant?: 'default' | 'agentAssigned';
    /** Client order-created email: tax and total are what the client paid (combined tax, total incl. tax). */
    clientPaidTotals?: boolean;
  }
): Record<string, string | number> {
  const variant = options?.orderItemsVariant ?? 'default';
  const cur = data.currency || 'USD';
  const htmlBlocks: Record<string, string> = {
    ORDER_ITEMS_HTML: buildOrderItemsHtml(
      data.orderItems || [],
      cur,
      variant,
      userType === 'business'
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
    // Needs the business_order_created Resend template to be re-synced; until then
    // the hosted template still renders its fixed delivery-fee row.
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
    orderStatus: esc(data.orderStatus || 'Unknown'),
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
