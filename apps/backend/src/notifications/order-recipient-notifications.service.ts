import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { SmsService } from '../sms/sms.service';
import { normalizeLanguage, type EmailLocale } from './email-template-data';
import {
  smsRecipientConfirmDelivery,
  smsRecipientDeliveryPin,
  smsRecipientOrderCancelled,
  smsRecipientOrderComplete,
  smsRecipientOrderConfirmed,
  smsRecipientOrderPlaced,
  smsRecipientOrderReady,
  smsRecipientOutForDelivery,
  type RecipientSmsContext,
} from './order-recipient-sms.messages';
import { RECIPIENT_CONFIRM_NOTIFICATION_TYPE } from '../client-confirm-delivery/client-confirm-delivery.constants';
import { normalizeAlertPhone } from './merchant-order-notify.util';
import { WhatsAppChannel } from './orchestration/channels/whatsapp.channel';
import { NotificationOrchestrator } from './orchestration/notification-orchestrator.service';

/** Order fields needed to reach a recipient who has no Rendasua account. */
export interface OrderRecipientContact {
  orderId: string;
  orderNumber: string;
  recipientName: string | null;
  recipientPhone: string | null;
  recipientNotifyWhatsapp: boolean;
  isThirdPartyRecipient: boolean;
  payerName: string | null;
  payerPhone: string | null;
  businessName: string | null;
  fulfillmentCountry: string | null;
  fulfillmentMethod: string | null;
  isDiasporaOrder: boolean;
  paymentStatus: string | null;
  /** Paying client's user id, used to warn the payer when the recipient is unreachable. */
  payerUserId: string | null;
  payerLanguage: string | null;
  payerEmail: string | null;
}

/** Statuses a recipient is told about. Anything else stays payer-only. */
const NOTIFIED_STATUSES = new Set([
  'pending',
  'confirmed',
  'ready_for_pickup',
  'out_for_delivery',
  'delivered',
  'complete',
  'cancelled',
]);

/** French-first markets; recipients have no profile language to read. */
const FRENCH_COUNTRIES = new Set(['GA', 'CM', 'CI', 'SN', 'CD', 'CG', 'BJ', 'TG']);

/**
 * An order can reach the same milestone from two directions (the payment
 * finalize path and the queued status-change path), so each recipient send is
 * claimed in `notification_events.dedupe_key` to avoid messaging twice. The
 * claim lives in the database, so it also holds across backend instances and
 * restarts, unlike the in-memory map it replaces.
 */
const RECIPIENT_SEND_DEDUPE_PREFIX = 'order.recipient.send:';

/** Once per order: the payer is told we could not reach the recipient. */
export const RECIPIENT_UNREACHABLE_TYPE = 'order.recipient.unreachable';

const INSERT_PAYER_NOTICE_MUTATION = `
  mutation InsertRecipientUnreachableNotice($object: user_messages_insert_input!) {
    insert_user_messages_one(
      object: $object
      on_conflict: { constraint: user_messages_notice_idempotency_key_key, update_columns: [] }
    ) { id }
  }
`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function recipientUnreachableCopy(
  locale: EmailLocale,
  recipientName: string | null,
  orderNumber: string
): { title: string; body: string } {
  const name = recipientName?.trim();
  if (locale === 'fr') {
    const who = name || 'le destinataire';
    return {
      title: `Nous n’avons pas pu joindre ${who}`,
      body: `Nous n’avons pas pu envoyer les mises à jour de la commande ${orderNumber} à ${who}. Contactez cette personne pour l’informer de sa commande.`,
    };
  }
  const who = name || 'the recipient';
  return {
    title: `We couldn’t reach ${who}`,
    body: `We couldn’t send order updates for order ${orderNumber} to ${who}. Please contact them so they know about their order.`,
  };
}

const BIND_COMPLETE_MUTATION = `
  mutation BindRecipientComplete($object: notification_events_insert_input!) {
    insert_notification_events_one(object: $object) { id }
  }
`;

function completeBindObject(
  wamid: string,
  orderId: string,
  phone: string,
  notificationType = 'order.recipient.complete_pickup'
) {
  const normalized = normalizeAlertPhone(phone);
  return {
    notification_type: notificationType,
    category: 'actionable',
    channel: 'whatsapp',
    status: 'sent',
    provider_message_id: wamid,
    entity_type: 'order',
    entity_id: orderId,
    meta: normalized ? { phone: normalized } : null,
  };
}

const ORDER_RECIPIENT_QUERY = `
  query GetOrderRecipientContact($orderId: uuid!) {
    orders_by_pk(id: $orderId) {
      id
      order_number
      recipient_name
      recipient_phone
      recipient_notify_whatsapp
      is_third_party_recipient
      payer_name
      payer_phone
      fulfillment_country
      fulfillment_method
      is_diaspora_order
      payment_status
      business { name }
      client { user_id user { preferred_language email } }
    }
  }
`;

/**
 * Delivers order updates straight to the local recipient of a diaspora order.
 *
 * The regular fan-out in NotificationsService is keyed on `users.id` and reads
 * per-user preferences, which a recipient without an account cannot have. This
 * service therefore talks to the phone number on the order directly: WhatsApp
 * when opted in, Orange SMS otherwise. Every send is best effort — a failed
 * message must never fail or roll back an order.
 */
@Injectable()
export class OrderRecipientNotificationsService {
  private readonly logger = new Logger(OrderRecipientNotificationsService.name);
  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly smsService: SmsService,
    private readonly whatsAppChannel: WhatsAppChannel,
    private readonly configService: ConfigService,
    private readonly orchestrator: NotificationOrchestrator
  ) {}

  /** Notifies the recipient about a status change, if this order has one. */
  async notifyStatusChange(orderId: string, status: string): Promise<void> {
    if (!NOTIFIED_STATUSES.has(status)) return;
    const contact = await this.loadContact(orderId);
    if (!contact) return;
    const locale = this.localeFor(contact);
    const body = this.smsBodyForStatus(status, this.smsContext(contact, locale));
    if (!body) return;
    if (await this.alreadySent(`status:${orderId}:${status}`)) return;
    await this.deliver(contact, {
      locale,
      smsBody: body,
      whatsapp: this.whatsAppPayloadForStatus(status, contact, locale),
    });
  }

  /** Gift recipient: confirm receipt after the agent marks delivered. */
  async notifyDeliveryConfirm(orderId: string): Promise<void> {
    const contact = await this.loadContact(orderId);
    if (!contact) return;
    if (await this.alreadySent(`confirm-delivery:${orderId}`)) return;
    const locale = this.localeFor(contact);
    await this.deliver(contact, {
      locale,
      smsBody: smsRecipientConfirmDelivery(this.smsContext(contact, locale)),
      whatsapp: {
        templateKey: 'recipient_confirm_delivery',
        variables: {
          recipientName: (contact.recipientName || '').trim() || '-',
          payerName: (contact.payerName || '').trim() || '-',
        },
      },
    });
  }

  /** Sends the delivery PIN to the recipient so the agent can be verified. */
  async notifyDeliveryPin(orderId: string, pin: string): Promise<void> {
    const trimmedPin = pin?.trim();
    if (!trimmedPin) return;
    const contact = await this.loadContact(orderId);
    if (!contact) return;
    if (await this.alreadySent(`pin:${orderId}:${trimmedPin}`)) return;
    const locale = this.localeFor(contact);
    await this.deliver(contact, {
      locale,
      smsBody: smsRecipientDeliveryPin(
        this.smsContext(contact, locale),
        trimmedPin
      ),
      whatsapp: {
        templateKey: 'delivery_pin',
        variables: { pin: trimmedPin },
      },
    });
  }

  /**
   * Loads the recipient contact, returning null whenever the recipient is the
   * payer (then the normal notification path already covers them) or when the
   * recipient phone duplicates the payer's.
   */
  private async loadContact(
    orderId: string
  ): Promise<OrderRecipientContact | null> {
    let order: any;
    try {
      const result = await this.hasuraSystemService.executeQuery(
        ORDER_RECIPIENT_QUERY,
        { orderId }
      );
      order = result?.orders_by_pk;
    } catch (error: any) {
      this.logger.warn(
        `Recipient contact lookup failed for order ${orderId}: ${error?.message ?? error}`
      );
      return null;
    }
    if (!order?.is_third_party_recipient) return null;

    const recipientPhone = order.recipient_phone?.trim() || null;
    if (!recipientPhone) return null;
    if (this.samePhone(recipientPhone, order.payer_phone)) return null;

    return {
      orderId: order.id,
      orderNumber: order.order_number,
      recipientName: order.recipient_name ?? null,
      recipientPhone,
      recipientNotifyWhatsapp: order.recipient_notify_whatsapp === true,
      isThirdPartyRecipient: true,
      payerName: order.payer_name ?? null,
      payerPhone: order.payer_phone ?? null,
      businessName: order.business?.name ?? null,
      fulfillmentCountry: order.fulfillment_country ?? null,
      fulfillmentMethod: order.fulfillment_method ?? null,
      isDiasporaOrder: order.is_diaspora_order === true,
      paymentStatus: order.payment_status ?? null,
      payerUserId: order.client?.user_id ?? null,
      payerLanguage: order.client?.user?.preferred_language ?? null,
      payerEmail: order.client?.user?.email ?? null,
    };
  }

  /**
   * WhatsApp first when opted in, then SMS. Failures are logged, not thrown.
   * When neither channel reached the recipient, the payer is warned once.
   */
  private async deliver(
    contact: OrderRecipientContact,
    message: {
      locale: EmailLocale;
      smsBody: string;
      whatsapp: { templateKey: string; variables: Record<string, string> } | null;
    }
  ): Promise<void> {
    const phone = contact.recipientPhone as string;
    if (contact.recipientNotifyWhatsapp && message.whatsapp) {
      const sent = await this.sendWhatsApp(contact, phone, message);
      if (sent) return;
    }
    const smsSent = await this.sendSms(phone, message.smsBody, contact.orderNumber);
    if (!smsSent) await this.warnPayerUnreachable(contact);
  }

  /**
   * Tells the payer once per order that the recipient could not be reached:
   * an in-app notice (unique idempotency key) plus push, and email on the
   * payer's usual order-update channels when push is not available.
   */
  private async warnPayerUnreachable(
    contact: OrderRecipientContact
  ): Promise<void> {
    const userId = contact.payerUserId;
    if (!userId) return;
    const locale = normalizeLanguage(contact.payerLanguage);
    const { title, body } = recipientUnreachableCopy(
      locale,
      contact.recipientName,
      contact.orderNumber
    );
    const dedupeKey = `${RECIPIENT_UNREACHABLE_TYPE}:${contact.orderId}`;
    try {
      const inserted = await this.hasuraSystemService.executeMutation<{
        insert_user_messages_one: { id: string } | null;
      }>(INSERT_PAYER_NOTICE_MUTATION, {
        object: {
          user_id: userId,
          entity_type: 'order',
          entity_id: contact.orderId,
          message_type: 'SYSTEM',
          message: `${title}. ${body}`,
          message_payload: {
            path: `/orders/${contact.orderId}`,
            event: RECIPIENT_UNREACHABLE_TYPE,
            persona: 'client',
            orderId: contact.orderId,
          },
          notice_idempotency_key: dedupeKey,
        },
      });
      // Null = the payer was already warned about this order.
      if (!inserted?.insert_user_messages_one?.id) return;

      const pushEnabled =
        this.configService.get<Configuration['push']>('push')?.enabled === true;
      const email = contact.payerEmail?.trim();
      await this.orchestrator.notify({
        type: RECIPIENT_UNREACHABLE_TYPE,
        category: 'actionable',
        recipientUserId: userId,
        locale,
        preferenceCategory: 'order_updates',
        entityType: 'order',
        entityId: contact.orderId,
        dedupeKey,
        channels: {
          ...(pushEnabled
            ? {
                push: {
                  title,
                  body,
                  data: {
                    url: `/orders/${contact.orderId}`,
                    orderId: contact.orderId,
                    orderNumber: contact.orderNumber,
                  },
                },
              }
            : {}),
          ...(email
            ? {
                email: {
                  to: email,
                  subject: title,
                  html: `<p>${escapeHtml(body)}</p>`,
                  preferredLanguage: contact.payerLanguage,
                },
              }
            : {}),
        },
      });
    } catch (error: any) {
      this.logger.warn(
        `Payer unreachable-recipient notice failed for order ${contact.orderNumber}: ${
          error?.message ?? error
        }`
      );
    }
  }

  private async sendWhatsApp(
    contact: OrderRecipientContact,
    phone: string,
    message: {
      locale: EmailLocale;
      whatsapp: { templateKey: string; variables: Record<string, string> } | null;
    }
  ): Promise<boolean> {
    if (!message.whatsapp) return false;
    try {
      const result = await this.whatsAppChannel.send({
        to: phone,
        locale: message.locale,
        entityType: 'order',
        entityId: contact.orderId,
        payload: {
          templateKey: message.whatsapp.templateKey,
          variables: message.whatsapp.variables,
        },
      });
      if (result.status === 'sent') {
        await this.bindIfComplete(
          message.whatsapp.templateKey,
          result.providerMessageId,
          contact,
          phone
        );
      }
      return result.status === 'sent';
    } catch (error: any) {
      this.logger.warn(
        `Recipient WhatsApp failed for order ${contact.orderNumber}: ${error?.message ?? error}`
      );
      return false;
    }
  }

  private async sendSms(
    to: string,
    message: string,
    orderNumber: string
  ): Promise<boolean> {
    const smsEnabled =
      this.configService.get<Configuration['sms']>('sms')?.enabled === true;
    if (!smsEnabled) {
      this.logger.log(
        `Recipient SMS skipped for order ${orderNumber}: SMS_ENABLED is off`
      );
      return false;
    }
    try {
      const result = await this.smsService.sendSms({ to, message });
      if (!result.success) {
        this.logger.warn(
          `Recipient SMS failed for order ${orderNumber}: ${result.error ?? 'unknown'}`
        );
      }
      return result.success === true;
    } catch (error: any) {
      this.logger.warn(
        `Recipient SMS error for order ${orderNumber}: ${error?.message ?? error}`
      );
      return false;
    }
  }

  private smsContext(
    contact: OrderRecipientContact,
    locale: EmailLocale
  ): RecipientSmsContext {
    return {
      fulfillmentMethod: contact.fulfillmentMethod,
      orderNumber: contact.orderNumber,
      businessName: contact.businessName,
      payerName: contact.payerName,
      locale,
    };
  }

  private smsBodyForStatus(
    status: string,
    ctx: RecipientSmsContext
  ): string | null {
    switch (status) {
      case 'pending':
        return smsRecipientOrderPlaced(ctx);
      case 'confirmed':
        return smsRecipientOrderConfirmed(ctx);
      case 'ready_for_pickup':
        return smsRecipientOrderReady(ctx);
      case 'out_for_delivery':
        return smsRecipientOutForDelivery(ctx);
      case 'delivered':
      case 'complete':
        return smsRecipientOrderComplete(ctx);
      case 'cancelled':
        return smsRecipientOrderCancelled(ctx);
      default:
        return null;
    }
  }

  /**
   * Dedicated appealed Meta templates for key milestones; other statuses use
   * approved `rs_recipient_order_update`. WhatsApp only when
   * `recipient_notify_whatsapp` is true.
   */
  private whatsAppPayloadForStatus(
    status: string,
    contact: OrderRecipientContact,
    locale: EmailLocale
  ): { templateKey: string; variables: Record<string, string> } | null {
    const orderNumber = contact.orderNumber;
    const payerName = (contact.payerName || '').trim() || '-';
    const storeName = (contact.businessName || '').trim() || '-';

    switch (status) {
      case 'pending':
        return {
          templateKey: 'recipient_order_placed',
          variables: { payerName, storeName, orderNumber },
        };
      case 'out_for_delivery':
        return {
          templateKey: 'recipient_out_for_delivery',
          variables: { orderNumber },
        };
      case 'ready_for_pickup':
        return this.readyWhatsAppPayload(contact, orderNumber, storeName);
      case 'confirmed':
      case 'delivered':
      case 'complete':
      case 'cancelled':
        return {
          templateKey: 'recipient_order_update',
          variables: {
            orderNumber,
            statusLabel: this.statusLabel(status, locale),
          },
        };
      default:
        return null;
    }
  }

  private readyWhatsAppPayload(
    contact: OrderRecipientContact,
    orderNumber: string,
    storeName: string
  ): { templateKey: string; variables: Record<string, string> } {
    const templateKey = this.offersRecipientComplete(contact)
      ? 'recipient_complete_pickup'
      : 'recipient_order_ready';
    return { templateKey, variables: { orderNumber, storeName } };
  }

  private offersRecipientComplete(contact: OrderRecipientContact): boolean {
    if (!contact.isDiasporaOrder || contact.fulfillmentMethod !== 'pickup') {
      return false;
    }
    return (
      contact.paymentStatus === 'paid' || contact.paymentStatus === 'authorized'
    );
  }

  private async bindIfComplete(
    templateKey: string,
    wamid: string | undefined,
    contact: OrderRecipientContact,
    phone: string
  ): Promise<void> {
    if (
      templateKey !== 'recipient_complete_pickup' &&
      templateKey !== 'recipient_confirm_delivery'
    ) {
      return;
    }
    const type =
      templateKey === 'recipient_confirm_delivery'
        ? RECIPIENT_CONFIRM_NOTIFICATION_TYPE
        : 'order.recipient.complete_pickup';
    await this.bindCompleteMessage(wamid, contact.orderId, phone, type);
  }

  private async bindCompleteMessage(
    wamid: string | undefined,
    orderId: string,
    phone: string,
    notificationType = 'order.recipient.complete_pickup'
  ): Promise<void> {
    if (!wamid) return;
    try {
      await this.hasuraSystemService.executeMutation(BIND_COMPLETE_MUTATION, {
        object: completeBindObject(wamid, orderId, phone, notificationType),
      });
    } catch (error: any) {
      this.logger.warn(
        `Recipient complete bind failed for ${orderId}: ${error?.message ?? error}`
      );
    }
  }

  private statusLabel(status: string, locale: EmailLocale): string {
    const en: Record<string, string> = {
      confirmed: 'confirmed',
      delivered: 'delivered',
      complete: 'delivered',
      cancelled: 'cancelled',
    };
    const fr: Record<string, string> = {
      confirmed: 'confirmée',
      delivered: 'livrée',
      complete: 'livrée',
      cancelled: 'annulée',
    };
    const map = locale === 'fr' ? fr : en;
    return map[status] ?? status.replace(/_/g, ' ');
  }

  private localeFor(contact: OrderRecipientContact): EmailLocale {
    const country = contact.fulfillmentCountry?.trim().toUpperCase();
    if (country && FRENCH_COUNTRIES.has(country)) return 'fr';
    if (country) return 'en';
    return normalizeLanguage(null);
  }

  /**
   * Claims the send in `notification_events` and reports whether it was
   * already claimed. If the lookup or insert fails, the send goes ahead: a
   * duplicate message is less harmful than a recipient who hears nothing.
   */
  private async alreadySent(key: string): Promise<boolean> {
    const dedupeKey = `${RECIPIENT_SEND_DEDUPE_PREFIX}${key}`;
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        notification_events?: Array<{ id: string }>;
      }>(
        `query RecipientSendDedupe($key: String!) {
          notification_events(where: { dedupe_key: { _eq: $key } }, limit: 1) { id }
        }`,
        { key: dedupeKey }
      );
      if ((res.notification_events?.length ?? 0) > 0) return true;
      await this.hasuraSystemService.executeMutation(
        `mutation RecordRecipientSend($object: notification_events_insert_input!) {
          insert_notification_events_one(object: $object) { id }
        }`,
        {
          object: {
            notification_type: 'order.recipient.send',
            category: 'informational',
            channel: 'sms',
            status: 'requested',
            dedupe_key: dedupeKey,
            entity_type: 'order',
            entity_id: key.split(':')[1] ?? null,
          },
        }
      );
      return false;
    } catch (error: any) {
      this.logger.warn(
        `Recipient send dedupe failed for ${key}: ${error?.message ?? error}`
      );
      return false;
    }
  }

  /** Compares phones on digits so `+241 07…` and `24107…` match. */
  private samePhone(a?: string | null, b?: string | null): boolean {
    const digitsA = (a ?? '').replace(/\D/g, '');
    const digitsB = (b ?? '').replace(/\D/g, '');
    if (!digitsA || !digitsB) return false;
    return digitsA === digitsB;
  }
}
