import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';
import { deliveryConfirmPushData } from './delivery-confirm-link.util';
import { ConfigService } from '@nestjs/config';
import { Expo, ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';
import { sanitizePublicPushImageUrl } from '../orders/pay-after-agent-assigned.util';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { Resend } from 'resend';
import * as webPush from 'web-push';
import { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { PlatformRoles } from '../rbac/platform-permissions';
import { RbacService } from '../rbac/rbac.service';
import { GeoScopeService } from '../rbac/geo-scope.service';
import { SmsService } from '../sms/sms.service';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { DeepLinkService } from './deep-link.service';
import { priceChangeCopy } from '../rentals/rental-price-change';
import { failedDeliveries } from '../rentals/rental-request-expiry';
import {
  MERCHANT_INCOMING_ORDER_PUSH,
  ORDER_OFFER_CANCELLED_PUSH,
  orderOfferPushOptions,
} from './order-alert-push.options';
import { NotificationOrchestrator } from './orchestration/notification-orchestrator.service';
import { WhatsAppTemplateService } from './orchestration/whatsapp-template.service';
import { userHasRegisteredPushChannels } from './push-delivery-channel.util';
import {
  isExpiredExpoPushError,
  isExpiredWebPushError,
} from './stale-push-subscription.util';
import { renderBrandedEmailHtml } from './email-layout.util';
import {
  buildProximityVariables,
  buildResendTemplateVariables,
  normalizeLanguage,
  type EmailLocale,
} from './email-template-data';
import { buildActivationStepsHtml } from '../business-referrals/business-referral-email.util';
import type {
  AgentBusinessReferredEmailPayload,
  AgentOrderPaymentFailedEmailPayload,
  BusinessProductInterestNotificationPayload,
  BusinessRentalBookingRequestEmailPayload,
  ClientOrderPaymentFailedEmailPayload,
  ClientRentalRequestAcceptedEmailPayload,
  ClientRentalRequestRejectedEmailPayload,
  FirstOrderCompletedEmailPayload,
  NotificationData,
  ReferralRewardEmailPayload,
  RentalListingModerationEmailPayload,
  RentalListingRejectedEmailPayload,
  RentalListingAiProposalEmailPayload,
  RentalPeriodEndedEmailPayload,
  SaleItemModerationEmailPayload,
  SaleItemRejectedEmailPayload,
  SaleItemAiProposalEmailPayload,
} from './notification-types';
import {
  acceptanceDigestDedupeKey,
  merchantOrderCreatedSmsBody,
  merchantOrderReminderSmsBody,
  merchantOrderWhatsAppBurstSince,
  merchantPushSmsChannels,
  normalizeAlertPhone,
  pendingOrdersDigestPushMessage,
  phonesEqual,
  recentOrderWhatsAppMatch,
} from './merchant-order-notify.util';
import {
  smsFirstOrderShareCode,
  smsOrderCancelled,
  smsOrderComplete,
  smsOrderDelivered,
  smsPaymentFailed,
} from './order-notification-sms.messages';
import {
  buildOrderRiskRecipients,
  type OrderRiskRecipient,
} from './order-risk-recipients.util';
import {
  WHATSAPP_INBOX_STAFF_ROLES,
  buildWhatsAppInboxPushCopy,
} from './whatsapp-inbox-push.util';
import {
  excludeActorFromOrderStatusRecipients,
  keepClientWhenActor,
  type OrderStatusRecipient,
} from './order-status-recipients.util';
import {
  buildPickupAtRiskAgentPushMessage,
  buildPickupAtRiskBusinessPushMessage,
  buildPickupEscalationPushMessage,
  buildPickupOverdueAgentPushMessage,
  buildPickupOverdueCustomerPushMessage,
  buildPickupReassignedAgentPushMessage,
  buildPickupReassignedBusinessPushMessage,
  buildPickupReassignedCustomerPushMessage,
  buildPickupReminderPushMessage,
} from './pickup-push.messages';
import {
  buildOrderReadyReminderCopy,
  ORDER_READY_REMINDER_EVENT,
} from './order-ready-reminder-push.messages';
import { buildStorePickupReminderNotify } from './store-pickup-reminder-push';
import {
  buildBusinessOrderCreatedPushMessage,
  buildBusinessOrderScheduledPushMessage,
  buildMentionPushMessage,
  buildMerchantMissedOrderReminderPushMessage,
  buildNewOrderMessagePushMessage,
  buildNewRentalBookingMessagePushMessage,
  buildOrderAcceptanceEscalationPushMessage,
  buildOrderAcceptanceEscalationStatusLabel,
  buildOrderAcceptanceReminderPushMessage,
  buildOrderAutoDeclinedPushMessage,
  buildOrderBusyPushMessage,
  buildEatInUnavailablePushMessage,
  buildOrderNoAgentPushMessage,
  buildDeliveryAgentAssignedPushMessage,
  buildAgentOrderPaidPushMessage,
  buildMerchantSwitchedToPickupPushMessage,
  buildPendingPaymentCleanupDigestPushMessage,
  buildRentalStartPinSharedPushMessage,
  buildDeliveryPinSharedPushMessage,
  buildQuickMessagePushMessage,
  buildStockAvailabilityCheckPushMessage,
  buildStockAvailabilityResultPushMessage,
  buildWalletCreditPushMessage,
  type WalletCreditCommissionType,
} from './wallet-credit-push.messages';
import {
  clientArrivedBody,
  clientArrivedTitle,
  inAppArrivedMessage,
  ORDER_CLIENT_ARRIVED_EVENT,
  ORDER_CLIENT_ARRIVED_MESSAGE_TYPE,
} from './order-arrived-push.messages';
import {
  buildOrderTablePushMessage,
  inAppTableMessage,
  ORDER_TABLE_ASSIGNED_MESSAGE_TYPE,
  ORDER_TABLE_CHANGED_MESSAGE_TYPE,
  tableReservedTitle,
} from './order-table-push.messages';
import { buildClientReadyPushMessage } from './order-ready-client-push.messages';
import {
  buildAgentRatedClientMessage,
  buildRatePromptPushMessage,
  buildRatingReceivedPushMessage,
  type RatePromptKind,
} from './rating-push.messages';
import {
  buildRentalBookingCancelledPush,
  buildRentalBookingConfirmedPush,
  buildRentalBookingRequestPush,
  buildRentalRequestUpdatedPush,
  buildRentalBookingReservedPush,
  buildRentalEndingSoonPush,
  buildRentalInspectionNotice,
  buildItemNotCollectedSupport,
  buildRentalNoShowNotice,
  buildRentalPastGracePush,
  buildRentalPickupClosingPush,
  buildRentalStartDayReminder,
  buildRentalStartedBusinessNotice,
  buildRentalStartedClientPush,
  buildReturnAcceptedPush,
  buildReportSentInApp,
  formatRentalNoticeDue,
  rentalNoticeZone,
  buildRentalNotReceivedNotice,
  buildRenterReturnedNotice,
  type RenterReturnedEarly,
  buildRenterReturnEscalationNotice,
  buildRentalNotReceivedSupportNotice,
  buildRentalPeriodEndedPush,
  buildBusinessRentalRequestExpiredPush,
  buildRentalRequestAcceptedPush,
  buildRentalRequestNoResponsePush,
  buildRentalRequestRejectedPush,
  buildConditionDeclinedNotice,
  buildConditionRefundRenterNotice,
  buildConditionRefundSupportNotice,
  type RentalPickupDeadlineNotice,
} from './rental-push.messages';

interface RentalBufferNoticeParams {
  recipientUserId: string;
  rentalItemName: string;
  bookingId: string;
  persona: 'client' | 'business';
  timeZone: string | null;
  /** Hourly listing: late fees apply after the grace. Daily-only listings never bill overtime. */
  lateFees?: boolean;
}
import {
  buildItemAiProposalPushMessage,
  buildRentalListingAiProposalPushMessage,
} from './ai-proposal-push.messages';
import {
  buildOrderRiskActionSummary,
  buildOrderRiskSuperuserEmail,
  buildOrderRiskSuperuserPushMessage,
  orderRiskLabel,
} from './order-risk-push.messages';
import { buildFailedDeliveryReturnPush } from './failed-delivery-return-push.messages';
import type {
  FailedDeliveryReturnPersona,
  FailedDeliveryReturnStage,
} from './failed-delivery-return-push.messages';
import {
  buildFailedDeliveryFollowupEmail,
  buildFailedDeliveryFollowupPush,
  type FailedDeliveryFollowupReason,
} from './failed-delivery-followup.messages';
import type {
  OrderRiskActionContext,
  OrderRiskSeverity,
  OrderRiskType,
} from '../orders/order-risk.types';
import type {
  ChannelAttemptResult,
  NotifyRequest,
} from './orchestration/notification.types';
import type { RatingType } from '../ratings/dto/create-rating.dto';
import { maskEmailForLog, maskPhoneForLog } from '../common/utils/safe-error-log.util';
import {
  buildDeliveryOverduePush,
  type DeliveryOverduePersona,
  type DeliveryOverdueStage,
} from './delivery-overdue-push.messages';
import {
  buildStripeAutoPayoutAdminAlert,
  buildStripeVerificationNeededMessage,
  type StripeAutoPayoutAdminAlertParams,
} from './stripe-auto-payout.messages';
import {
  buildExportOrderAdminAlert,
  type ExportOrderAdminAlertParams,
} from './export-order-admin-alert.messages';

/** Merchant "mark ready" notifications; the WhatsApp Yes/No reply path keys off these. */
export type MerchantMarkReadyNotificationType =
  | 'order.mark_ready.prompt'
  | 'order.ready.nudge'
  | 'order.ready.reminder';

export type {
  AgentOrderPaymentFailedEmailPayload,
  BusinessRentalBookingRequestEmailPayload,
  ClientOrderPaymentFailedEmailPayload,
  ClientRentalRequestAcceptedEmailPayload,
  ClientRentalRequestRejectedEmailPayload,
  FirstOrderCompletedEmailPayload,
  NotificationData,
  ReferralRewardEmailPayload,
  RentalListingModerationEmailPayload,
  RentalListingRejectedEmailPayload,
  RentalPeriodEndedEmailPayload,
  SaleItemModerationEmailPayload,
  SaleItemRejectedEmailPayload,
  SaleItemAiProposalEmailPayload,
} from './notification-types';

/**
 * Optional Expo push delivery options applied per message (high-priority offers,
 * custom sound, Android channel routing, TTL).
 */
export interface ExpoPushOptions {
  priority?: 'default' | 'normal' | 'high';
  sound?: string | null;
  channelId?: string;
  ttlSeconds?: number;
  richContent?: { image?: string };
  mutableContent?: boolean;
}

/** One at-risk order, addressed to everyone who can intervene on it. */
export interface OrderRiskAlertParams {
  orderId: string;
  orderNumber: string;
  riskType: OrderRiskType;
  severity: OrderRiskSeverity;
  reason: string;
  incidentId: string;
  /** Contact and timing facts so the alert is actionable on its own. */
  action?: OrderRiskActionContext;
}

function escapeHtmlForEmail(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatIdDocumentTypeLabel(
  documentType: string,
  locale: EmailLocale = 'en'
): string {
  const labels: Record<EmailLocale, Record<string, string>> = {
    en: {
      id_card: 'ID card',
      passport: 'passport',
      driver_license: "driver's license",
    },
    fr: {
      id_card: "carte d'identité",
      passport: 'passeport',
      driver_license: 'permis de conduire',
    },
  };
  return labels[locale][documentType] ?? documentType.replace(/_/g, ' ');
}

const RENTAL_REJECTION_REASONS: Record<
  EmailLocale,
  Record<string, string>
> = {
  en: {
    fully_booked: 'This listing is fully booked for the dates you requested.',
    dates_not_available: 'Those dates are not available from this business.',
    item_unavailable: 'The item is not available.',
    no_response: 'The business did not respond in time. You can send a new request from the listing.',
    pricing_mismatch: 'The business could not match the requested pricing.',
  },
  fr: {
    fully_booked: 'Cette annonce est complète pour les dates demandées.',
    dates_not_available: 'Ces dates ne sont pas disponibles chez ce professionnel.',
    item_unavailable: "L'article n'est pas disponible.",
    no_response: "Le commerce n'a pas répondu à temps. Vous pouvez envoyer une nouvelle demande depuis l'annonce.",
    pricing_mismatch: "Le professionnel n'a pas pu confirmer le tarif demandé.",
  },
};

function clientRentalRejectionReasonHtml(
  code: string,
  note: string | null | undefined,
  locale: EmailLocale
): string {
  const map = RENTAL_REJECTION_REASONS[locale] ?? RENTAL_REJECTION_REASONS.en;
  const n = note?.trim() ?? '';
  if (code === 'other') {
    return escapeHtmlForEmail(
      n ||
        (locale === 'fr' ? 'Aucun détail fourni.' : 'No details provided.')
    );
  }
  const head = map[code] ?? escapeHtmlForEmail(code);
  if (!n) return head;
  return `${head}<br><br>${escapeHtmlForEmail(n)}`;
}

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  html: string;
}

const RENTAL_NOTICE_INSERT = `mutation InsertRentalNotice($object: user_messages_insert_input!) {
  insert_user_messages_one(
    object: $object
    on_conflict: { constraint: user_messages_notice_idempotency_key_key, update_columns: [] }
  ) { id }
}`;

/** A delegate who manages orders at a location, with their own language. */
interface OrderManagerDelegate {
  userId: string;
  preferredLanguage: string | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private resendClient: Resend | null = null;
  private resendTemplateIds: Record<string, string> = {};
  private fromEmail = 'Rendasua <noreply@rendasua.com>';
  private expoClient: Expo | null = null;

  constructor(
    private readonly configService: ConfigService<Configuration>,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly smsService: SmsService,
    private readonly rbacService: RbacService,
    private readonly geoScope: GeoScopeService,
    @Inject(forwardRef(() => NotificationOrchestrator))
    private readonly orchestrator: NotificationOrchestrator,
    private readonly deepLinkService: DeepLinkService,
    @Inject(forwardRef(() => WhatsAppService))
    private readonly whatsappService: WhatsAppService,
    private readonly whatsAppTemplateService: WhatsAppTemplateService
  ) {
    this.loadResendTemplateIds();
  }

  private loadResendTemplateIds(): void {
    const candidates = [
      join(__dirname, 'resend-template-ids.json'),
      join(
        process.cwd(),
        'apps/backend/src/notifications/resend-template-ids.json'
      ),
    ];
    for (const p of candidates) {
      if (existsSync(p)) {
        try {
          this.resendTemplateIds = JSON.parse(
            readFileSync(p, 'utf-8')
          ) as Record<string, string>;
          return;
        } catch (error: any) {
          this.logger.warn(`Could not read ${p}: ${error?.message ?? error}`);
        }
      }
    }
    this.logger.warn(
      'resend-template-ids.json not found — run npm run sync:resend-templates'
    );
  }

  private initializeResend(): void {
    if (this.resendClient) return;
    const emailConfig = this.configService.get('email');
    const key = emailConfig?.resendApiKey || '';
    this.fromEmail =
      emailConfig?.resendFromEmail || 'Rendasua <noreply@rendasua.com>';
    if (!key) {
      this.logger.warn(
        'RESEND_API_KEY not set — email notifications are disabled'
      );
      return;
    }
    try {
      this.resendClient = new Resend(key);
      this.logger.log('Resend client initialized');
    } catch (error: any) {
      this.logger.error('Failed to initialize Resend', error);
    }
  }

  private languageForRecipient(
    data: NotificationData,
    type: string
  ): EmailLocale {
    if (type === 'client') return normalizeLanguage(data.clientPreferredLanguage);
    if (type === 'business')
      return normalizeLanguage(data.businessPreferredLanguage);
    if (type === 'agent') return normalizeLanguage(data.agentPreferredLanguage);
    return 'fr';
  }

  private mapKeyForLanguage(baseKey: string, locale: EmailLocale): string {
    return locale === 'fr' ? `${baseKey}_fr` : baseKey;
  }

  /**
   * Send order creation notifications
   */
  async sendOrderCreatedNotifications(data: NotificationData): Promise<void> {
    const clientWaOk = await this.orchestrateOrderCreatedClient(data);
    const businessWaOk = await this.orchestrateOrderCreatedBusiness(data);
    await this.sendOrderCreatedEmailsUnlessWhatsApp(
      data,
      clientWaOk,
      businessWaOk
    );
    this.logger.log(
      `Order creation notification(s) processed for order ${data.orderNumber}`
    );
    if (data.acceptanceMode === 'scheduled') {
      await this.fanOutOrderCreatedToDelegates(data);
    }
  }

  /**
   * Expo + web push to an order participant when a new order message is posted.
   * No-ops safely when push is disabled or the recipient has no registered token.
   */
  async sendNewOrderMessagePush(params: {
    recipientUserId: string;
    orderId: string;
    orderNumber: string;
    senderName: string;
    messageId?: string;
    persona?: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const recipient = await this.getUserRowForEmail(recipientUserId);
    const { title, body } = buildNewOrderMessagePushMessage({
      orderNumber: params.orderNumber,
      senderName: params.senderName,
      preferredLanguage: recipient?.preferred_language,
    });

    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        messageId: params.messageId,
        type: 'order_message',
        ...(params.persona ? { persona: params.persona } : {}),
      });
    } catch (error: any) {
      this.logger.warn(
        `sendNewOrderMessagePush failed for order ${params.orderNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendNewRentalBookingMessagePush(params: {
    recipientUserId: string;
    bookingId: string;
    bookingNumber: string;
    senderName: string;
    messageId?: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const recipient = await this.getUserRowForEmail(recipientUserId);
    const { title, body } = buildNewRentalBookingMessagePushMessage({
      bookingNumber: params.bookingNumber,
      senderName: params.senderName,
      preferredLanguage: recipient?.preferred_language,
    });

    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: `/rentals/bookings/${params.bookingId}`,
        bookingId: params.bookingId,
        rentalBookingId: params.bookingId,
        bookingNumber: params.bookingNumber,
        messageId: params.messageId,
        type: 'rental_booking_message',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendNewRentalBookingMessagePush failed for booking ${params.bookingNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendUserThreadMessagePush(params: {
    recipientUserId: string;
    senderUserId: string;
    threadId: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const [recipient, senderRow] = await Promise.all([
      this.getUserRowForEmail(recipientUserId),
      this.hasuraSystemService.executeQuery<{
        users_by_pk: { first_name?: string; last_name?: string } | null;
      }>(`query U($id: uuid!) { users_by_pk(id: $id) { first_name last_name } }`, {
        id: params.senderUserId,
      }),
    ]);
    const senderData = senderRow?.users_by_pk;
    const senderName = senderData
      ? `${senderData.first_name ?? ''} ${senderData.last_name ?? ''}`.trim() || 'Rendasua'
      : 'Rendasua';
    const lang = recipient?.preferred_language;
    const title = lang === 'fr' ? 'Nouveau message' : 'New message';
    const body = lang === 'fr' ? `Message de ${senderName}` : `Message from ${senderName}`;

    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: '/messages',
        threadId: params.threadId,
        type: 'user_thread_message',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendUserThreadMessagePush failed for thread ${params.threadId}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendRentalStartPinSharedPush(params: {
    recipientUserId: string;
    bookingId: string;
    bookingNumber: string;
    senderName: string;
    messageId?: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const recipient = await this.getUserRowForEmail(recipientUserId);
    const { title, body } = buildRentalStartPinSharedPushMessage({
      bookingNumber: params.bookingNumber,
      senderName: params.senderName,
      preferredLanguage: recipient?.preferred_language,
    });

    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: `/rentals/bookings/${params.bookingId}`,
        bookingId: params.bookingId,
        rentalBookingId: params.bookingId,
        bookingNumber: params.bookingNumber,
        messageId: params.messageId,
        type: 'rental_start_pin_shared',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendRentalStartPinSharedPush failed for booking ${params.bookingNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendMentionPush(params: {
    recipientUserId: string;
    orderId: string;
    orderNumber: string;
    senderName: string;
    messageId?: string;
    persona?: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const recipient = await this.getUserRowForEmail(recipientUserId);
    const { title, body } = buildMentionPushMessage({
      orderNumber: params.orderNumber,
      senderName: params.senderName,
      preferredLanguage: recipient?.preferred_language,
    });

    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        messageId: params.messageId,
        type: 'order_message_mention',
        ...(params.persona ? { persona: params.persona } : {}),
      });
    } catch (error: any) {
      this.logger.warn(
        `sendMentionPush failed for order ${params.orderNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendQuickMessagePush(params: {
    recipientUserId: string;
    orderId: string;
    orderNumber: string;
    senderName: string;
    messageId?: string;
    templateId?: string;
    persona?: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const recipient = await this.getUserRowForEmail(recipientUserId);
    const { title, body } = buildQuickMessagePushMessage({
      orderNumber: params.orderNumber,
      senderName: params.senderName,
      templateId: params.templateId,
      preferredLanguage: recipient?.preferred_language,
    });

    const highlight = params.messageId ?? '';
    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: `/orders/${params.orderId}/messages${
          highlight ? `?highlight=${highlight}` : ''
        }`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        messageId: params.messageId,
        type: 'order_quick_message',
        templateId: params.templateId,
        ...(params.persona ? { persona: params.persona } : {}),
      });
    } catch (error: any) {
      this.logger.warn(
        `sendQuickMessagePush failed for order ${params.orderNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendDeliveryPinSharedPush(params: {
    recipientUserId: string;
    orderId: string;
    orderNumber: string;
    senderName: string;
    messageId?: string;
    fulfillmentMethod?: string | null;
    persona?: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    // Pickup: the business no longer enters a pickup PIN, so no push is sent.
    // The chat message itself is unchanged.
    if (params.fulfillmentMethod === 'pickup') return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const recipient = await this.getUserRowForEmail(recipientUserId);
    const { title, body } = buildDeliveryPinSharedPushMessage({
      orderNumber: params.orderNumber,
      senderName: params.senderName,
      preferredLanguage: recipient?.preferred_language,
    });

    const highlight = params.messageId ?? '';
    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: `/orders/${params.orderId}/messages${
          highlight ? `?highlight=${highlight}` : ''
        }`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        messageId: params.messageId,
        type: 'order_delivery_pin_shared',
        ...(params.persona ? { persona: params.persona } : {}),
      });
    } catch (error: any) {
      this.logger.warn(
        `sendDeliveryPinSharedPush failed for order ${params.orderNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendStockAvailabilityCheckPush(params: {
    recipientUserId: string;
    inventoryId: string;
    itemId: string;
    messageId: string;
    itemName: string;
    clientName: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const recipient = await this.getUserRowForEmail(recipientUserId);
    const { title, body } = buildStockAvailabilityCheckPushMessage({
      itemName: params.itemName,
      clientName: params.clientName,
      preferredLanguage: recipient?.preferred_language,
    });

    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: `/stock-availability/${params.messageId}`,
        inventoryId: params.inventoryId,
        itemId: params.itemId,
        messageId: params.messageId,
        type: 'stock_availability_check',
        persona: 'business',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendStockAvailabilityCheckPush failed for inventory ${params.inventoryId}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendStockAvailabilityResultPush(params: {
    recipientUserId: string;
    inventoryId: string;
    messageId: string;
    itemName: string;
    status: 'confirmed' | 'adjusted' | 'unavailable';
    quantity?: number;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const recipient = await this.getUserRowForEmail(recipientUserId);
    const { title, body } = buildStockAvailabilityResultPushMessage({
      itemName: params.itemName,
      status: params.status,
      quantity: params.quantity,
      preferredLanguage: recipient?.preferred_language,
    });

    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: `/inventory-items/${params.inventoryId}`,
        inventoryId: params.inventoryId,
        messageId: params.messageId,
        status: params.status,
        quantity: params.quantity != null ? String(params.quantity) : undefined,
        type: 'stock_availability_result',
        persona: 'client',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendStockAvailabilityResultPush failed for inventory ${params.inventoryId}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }


  async sendItemConversationNotification(params: {
    recipientUserId: string;
    conversationId: string;
    messageType:
      | 'ITEM_AVAILABILITY_INQUIRY'
      | 'ITEM_AVAILABILITY_CONFIRMED'
      | 'ITEM_AVAILABILITY_UNAVAILABLE'
      | 'ITEM_AVAILABILITY_REMINDER'
      | 'ITEM_AVAILABILITY_CLOSED'
      | 'ITEM_CONVERSATION_MESSAGE'
      | 'ITEM_PRICE_OFFER'
      | 'ITEM_PRICE_COUNTER'
      | 'ITEM_PRICE_ACCEPTED'
      | 'ITEM_PRICE_DECLINED';
    title: string;
    body: string;
    persona: 'client' | 'business';
    event: string;
    idempotencyKey?: string;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;

    const path = `/item-conversations/${params.conversationId}`;

    // 1. In-app notification row (best effort, idempotent)
    try {
      await this.hasuraSystemService.executeMutation(
        `
          mutation InsertItemConvInAppNotice($object: user_messages_insert_input!) {
            insert_user_messages_one(
              object: $object
              on_conflict: { constraint: user_messages_notice_idempotency_key_key, update_columns: [] }
            ) { id }
          }
        `,
        {
          object: {
            user_id: recipientUserId,
            entity_type: 'item_conversation',
            entity_id: params.conversationId,
            message_type: params.messageType,
            message: `${params.title}: ${params.body}`,
            message_payload: {
              path,
              url: path,
              conversationId: params.conversationId,
              event: params.event,
              persona: params.persona,
            },
            ...(params.idempotencyKey
              ? { notice_idempotency_key: params.idempotencyKey }
              : {}),
          },
        }
      );
    } catch (error: unknown) {
      this.logger.warn(
        `item conversation in-app notice failed for ${params.conversationId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    // 2. Push notification (when push is enabled)
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(
        recipientUserId,
        params.title,
        params.body,
        {
          url: path,
          conversationId: params.conversationId,
          type: params.messageType.toLowerCase(),
          event: params.event,
          persona: params.persona,
        }
      );
    } catch (error: unknown) {
      this.logger.warn(
        `item conversation push failed for ${params.conversationId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }


  async sendLocationDelegationInviteEmail(params: {
    to: string;
    inviterName: string;
    businessName: string;
    locationName: string;
    roleName: string;
    acceptUrl: string;
    expiresAt: string;
  }): Promise<void> {
    try {
      await this.sendEmail({
        to: params.to,
        templateKey: 'location_delegation_invite',
        variables: {
          inviterName: params.inviterName,
          businessName: params.businessName,
          locationName: params.locationName,
          roleName: params.roleName,
          acceptUrl: params.acceptUrl,
          expiresAt: params.expiresAt,
        },
      });
    } catch (error: any) {
      this.logger.warn(
        `sendLocationDelegationInviteEmail failed: ${error?.message ?? error}`
      );
    }
  }

  /** Last call for the merchant: push and WhatsApp, plus the location delegates. */
  async sendOrderAcceptanceEscalation(params: {
    businessUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    graceSeconds?: number | null;
    businessLocationId?: string | null;
  }): Promise<void> {
    const userId = params.businessUserId?.trim();
    const graceSeconds =
      params.graceSeconds ??
      this.configService.get<Configuration['order']>('order')
        ?.acceptanceGraceSeconds;
    const { title, body } = buildOrderAcceptanceEscalationPushMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
      graceSeconds,
    });
    if (userId) {
      try {
        await this.sendPushNotificationByUserId(
          userId,
          title,
          body,
          {
            url: `/orders/${params.orderId}`,
            orderId: params.orderId,
            orderNumber: params.orderNumber,
            event: 'order_acceptance_escalation',
            persona: 'business',
            graceSeconds: graceSeconds != null ? String(graceSeconds) : undefined,
          }
        );
      } catch (error: any) {
        this.logger.warn(
          `sendOrderAcceptanceEscalation failed: ${error?.message ?? String(error)}`
        );
      }
      await this.sendAcceptanceEscalationWhatsApp(userId, params, graceSeconds);
    }
    await this.fanOutPushToOrderManagers(params.businessLocationId, {
      title,
      body,
      copyFor: (language) =>
        buildOrderAcceptanceEscalationPushMessage({
          orderNumber: params.orderNumber,
          preferredLanguage: language,
          graceSeconds,
        }),
      data: {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event: 'order_acceptance_escalation',
      },
      excludeUserId: userId,
    });
  }

  /**
   * Push alone is easy to miss mid-service, and this is the merchant's last
   * chance before the order is auto-declined and the client refunded, so the
   * escalation also lands on WhatsApp.
   */
  private async sendAcceptanceEscalationWhatsApp(
    userId: string,
    params: { orderId: string; orderNumber: string; preferredLanguage?: string | null },
    graceSeconds?: number | null
  ): Promise<void> {
    try {
      await this.orchestrator.notify({
        type: 'order.acceptance.escalation',
        category: 'actionable',
        recipientUserId: userId,
        preferenceCategory: 'order_updates',
        entityType: 'order',
        entityId: params.orderId,
        dedupeKey: `order_acceptance_escalation:${params.orderId}`,
        channels: {
          whatsapp: {
            templateKey: 'order_status_client',
            ctaUrl: this.deepLinkService.order(params.orderId).universal,
            variables: {
              orderNumber: params.orderNumber,
              statusLabel: buildOrderAcceptanceEscalationStatusLabel({
                preferredLanguage: params.preferredLanguage,
                graceSeconds,
              }),
            },
          },
        },
      });
    } catch (error: any) {
      this.logger.warn(
        `sendAcceptanceEscalationWhatsApp failed: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendOrderAutoDeclinedPush(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    failureMessage?: string;
  }): Promise<void> {
    const userId = params.clientUserId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const { title, body } = buildOrderAutoDeclinedPushMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
    });
    try {
      await this.sendPushNotificationByUserId(userId, title, body, {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event: 'order_auto_declined',
        persona: 'client',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendOrderAutoDeclinedPush failed: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendReelMerchantPush(params: {
    userId: string;
    title: string;
    body: string;
    reelId: string;
    event: string;
    url?: string;
    appUrl?: string;
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(userId, params.title, params.body, {
        url: params.url || '/business/reels/mine',
        appUrl: params.appUrl,
        reelId: params.reelId,
        event: params.event,
        persona: 'business',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendReelMerchantPush failed: ${error?.message ?? String(error)}`
      );
    }
  }

  /** Boost ads: push to the business owner (boost approved / boost gifted by Rendasua). Never throws. */
  async sendBoostMerchantPush(params: {
    userId: string;
    title: string;
    body: string;
    data: Record<string, unknown>;
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(userId, params.title, params.body, params.data);
    } catch (error: unknown) {
      this.logger.warn(
        'sendBoostMerchantPush failed: ' + (error instanceof Error ? error.message : String(error))
      );
    }
  }

  /** One digest push after daily pending_payment cleanup (client or business). */
  async sendPendingPaymentCleanupDigestPush(params: {
    userId?: string | null;
    orderNumbers: string[];
    preferredLanguage?: string | null;
    persona: 'client' | 'business';
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId || params.orderNumbers.length === 0) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const { title, body } = buildPendingPaymentCleanupDigestPushMessage({
      orderNumbers: params.orderNumbers,
      preferredLanguage: params.preferredLanguage,
      persona: params.persona,
    });
    try {
      await this.sendPushNotificationByUserId(userId, title, body, {
        url: '/orders',
        event: 'order_pending_payment_cleanup',
        persona: params.persona,
        orderNumbers: params.orderNumbers.join(','),
      });
    } catch (error: any) {
      this.logger.warn(
        `sendPendingPaymentCleanupDigestPush failed: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendOrderBusyPush(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    estimatedPrepMinutes: number;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const userId = params.clientUserId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const { title, body } = buildOrderBusyPushMessage({
      orderNumber: params.orderNumber,
      estimatedPrepMinutes: params.estimatedPrepMinutes,
      preferredLanguage: params.preferredLanguage,
    });
    try {
      await this.sendPushNotificationByUserId(userId, title, body, {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event: 'order_busy',
        persona: 'client',
        estimatedPrepMinutes: String(params.estimatedPrepMinutes),
      });
    } catch (error: any) {
      this.logger.warn(`sendOrderBusyPush failed: ${error?.message ?? String(error)}`);
    }
  }

  async sendEatInUnavailablePush(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    awaitingPayment: boolean;
  }): Promise<void> {
    const userId = params.clientUserId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const { title, body } = buildEatInUnavailablePushMessage(params);
    try {
      await this.sendPushNotificationByUserId(userId, title, body, {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event: 'eat_in_unavailable',
        persona: 'client',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendEatInUnavailablePush failed: ${error?.message ?? String(error)}`
      );
    }
  }

  /**
   * Kitchen assigned or changed the table on an eat-in order after confirm.
   * Writes an in-app notice (always) and sends a push (when push is on).
   * Never throws.
   */
  async sendOrderTablePush(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    table: string;
    changed: boolean;
    previousTable?: string | null;
    businessName?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const userId = params.clientUserId?.trim();
    if (!userId) return;
    const { title, body } = buildOrderTablePushMessage(params);
    const event = params.changed ? 'order_table_changed' : 'order_table_assigned';
    await this.writeOrderTableInApp({
      userId,
      orderId: params.orderId,
      messageType: params.changed
        ? ORDER_TABLE_CHANGED_MESSAGE_TYPE
        : ORDER_TABLE_ASSIGNED_MESSAGE_TYPE,
      message: inAppTableMessage(title, body),
      event,
      table: params.table,
    });
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(
        userId,
        title,
        body,
        {
          url: `/orders/${params.orderId}`,
          orderId: params.orderId,
          orderNumber: params.orderNumber,
          event,
          persona: 'client',
          table: params.table,
        },
        { priority: 'high', sound: 'default', channelId: 'order_updates' }
      );
    } catch (error: any) {
      this.logger.warn(
        `sendOrderTablePush failed: ${error?.message ?? String(error)}`
      );
    }
  }

  /**
   * In-app notice (user_messages) for the client's table on an eat-in order,
   * so customers with push off still see it. Idempotency key only for the
   * confirm notice (one per order); later assigns and changes are already
   * gated on a real change. Never throws.
   */
  private async writeOrderTableInApp(params: {
    userId: string;
    orderId: string;
    messageType: string;
    message: string;
    event: string;
    table: string;
    idempotencyKey?: string;
  }): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `
          mutation InsertOrderTableNotice($object: user_messages_insert_input!) {
            insert_user_messages_one(
              object: $object
              on_conflict: { constraint: user_messages_notice_idempotency_key_key, update_columns: [] }
            ) { id }
          }
        `,
        {
          object: {
            user_id: params.userId,
            entity_type: 'order',
            entity_id: params.orderId,
            message_type: params.messageType,
            message: params.message,
            message_payload: {
              path: `/orders/${params.orderId}`,
              event: params.event,
              persona: 'client',
              orderId: params.orderId,
              table: params.table,
            },
            ...(params.idempotencyKey
              ? { notice_idempotency_key: params.idempotencyKey }
              : {}),
          },
        }
      );
    } catch (error: unknown) {
      this.logger.warn(
        `order table in-app notice failed for order ${params.orderId}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Eat-in client tapped "I'm here". The business owner and the location's
   * order-manager delegates each get an in-app entry (always) and a push (when
   * push is on). The copy names the client and the table, and is built per
   * recipient in that person's own language (owner and delegates can differ).
   * One entry per person per arrival (idempotency key carries the arrival
   * time, so arriving again after an undo notifies again, but a double tap
   * never does). Never throws.
   */
  async sendClientArrivedNotices(params: {
    orderId: string;
    orderNumber: string;
    arrivedAt: string;
    table?: string | null;
    clientFirstName?: string | null;
    clientLastName?: string | null;
    businessUserId?: string | null;
    businessLocationId?: string | null;
    /** The business owner's own language. Delegates use theirs. */
    businessPreferredLanguage?: string | null;
  }): Promise<void> {
    try {
      const ownerId = params.businessUserId?.trim() || null;
      const recipients: Array<{
        userId: string;
        path: string;
        preferredLanguage?: string | null;
      }> = [];
      if (ownerId) {
        recipients.push({
          userId: ownerId,
          path: `/orders/${params.orderId}`,
          preferredLanguage: params.businessPreferredLanguage,
        });
      }
      const delegates = await this.listOrderManagerDelegates(
        params.businessLocationId
      );
      for (const delegate of delegates) {
        if (ownerId && delegate.userId === ownerId) continue;
        recipients.push({
          userId: delegate.userId,
          path: `/delegate/orders/${params.orderId}`,
          preferredLanguage: delegate.preferredLanguage,
        });
      }
      const pushEnabled =
        !!this.configService.get<Configuration['push']>('push')?.enabled;
      for (const recipient of recipients) {
        const language = normalizeLanguage(recipient.preferredLanguage);
        const title = clientArrivedTitle({
          clientFirstName: params.clientFirstName,
          clientLastName: params.clientLastName,
          language,
        });
        const body = clientArrivedBody({
          orderNumber: params.orderNumber,
          table: params.table,
          language,
        });
        await this.writeClientArrivedInApp({
          userId: recipient.userId,
          orderId: params.orderId,
          path: recipient.path,
          message: inAppArrivedMessage(title, body),
          table: params.table ?? null,
          idempotencyKey: `order-arrived:${params.orderId}:${recipient.userId}:${params.arrivedAt}`,
        });
        if (!pushEnabled) continue;
        try {
          await this.sendPushNotificationByUserId(
            recipient.userId,
            title,
            body,
            {
              url: recipient.path,
              orderId: params.orderId,
              orderNumber: params.orderNumber,
              event: ORDER_CLIENT_ARRIVED_EVENT,
              persona: recipient.path.startsWith('/delegate') ? 'delegate' : 'business',
              // The app needs the location to switch a delegate into the right delegation.
              ...(recipient.path.startsWith('/delegate') && params.businessLocationId
                ? { locationId: params.businessLocationId }
                : {}),
              ...(params.table?.trim() ? { table: params.table.trim() } : {}),
            },
            { priority: 'high', sound: 'default', channelId: 'order_updates' }
          );
        } catch (error: unknown) {
          this.logger.warn(
            `client arrived push failed for order ${params.orderId}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }
    } catch (error: unknown) {
      this.logger.warn(
        `sendClientArrivedNotices failed for order ${params.orderId}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  private async writeClientArrivedInApp(params: {
    userId: string;
    orderId: string;
    path: string;
    message: string;
    table: string | null;
    idempotencyKey: string;
  }): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `
          mutation InsertClientArrivedNotice($object: user_messages_insert_input!) {
            insert_user_messages_one(
              object: $object
              on_conflict: { constraint: user_messages_notice_idempotency_key_key, update_columns: [] }
            ) { id }
          }
        `,
        {
          object: {
            user_id: params.userId,
            entity_type: 'order',
            entity_id: params.orderId,
            message_type: ORDER_CLIENT_ARRIVED_MESSAGE_TYPE,
            message: params.message,
            message_payload: {
              path: params.path,
              event: ORDER_CLIENT_ARRIVED_EVENT,
              persona: params.path.startsWith('/delegate') ? 'delegate' : 'business',
              orderId: params.orderId,
              ...(params.table ? { table: params.table } : {}),
            },
            notice_idempotency_key: params.idempotencyKey,
          },
        }
      );
    } catch (error: unknown) {
      this.logger.warn(
        `client arrived in-app notice failed for order ${params.orderId}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /** Confirm with a table: the in-app twin of the client confirm push. */
  private async writeConfirmTableInApp(data: NotificationData): Promise<void> {
    const table = data.tableLabel?.trim();
    const userId = data.clientUserId?.trim();
    if (data.orderStatus !== 'confirmed' || !table || !userId) return;
    const title = tableReservedTitle(
      table,
      data.businessName,
      data.clientPreferredLanguage
    );
    const { body } = this.getPushMessageForOrderStatus(
      'confirmed',
      data.orderNumber,
      data
    );
    await this.writeOrderTableInApp({
      userId,
      orderId: data.orderId,
      messageType: ORDER_TABLE_ASSIGNED_MESSAGE_TYPE,
      message: inAppTableMessage(title, body),
      event: 'order_table_assigned',
      table,
      idempotencyKey: `order-table:${data.orderId}:confirm`,
    });
  }

  async sendMerchantMissedOrderReminder(params: {
    businessUserId: string;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const userId = params.businessUserId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const { title, body } = buildMerchantMissedOrderReminderPushMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
    });
    try {
      await this.sendPushNotificationByUserId(
        userId,
        title,
        body,
        {
          url: `/orders/${params.orderId}`,
          orderId: params.orderId,
          orderNumber: params.orderNumber,
          event: 'order_acceptance_missed',
          persona: 'business',
        }
      );
    } catch (error: any) {
      this.logger.warn(
        `sendMerchantMissedOrderReminder failed: ${error?.message ?? String(error)}`
      );
    }
  }

  /**
   * Soft notify when a future order is stored before acceptance SLA starts.
   */
  async sendOrderScheduledPush(params: {
    businessUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    activatesAt?: string | null;
  }): Promise<void> {
    const userId = params.businessUserId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const { title, body } = buildBusinessOrderScheduledPushMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
    });
    try {
      await this.sendPushNotificationByUserId(userId, title, body, {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event: 'order_scheduled',
        persona: 'business',
        activatesAt: params.activatesAt || undefined,
      });
    } catch (error: any) {
      this.logger.warn(
        `sendOrderScheduledPush failed: ${error?.message ?? String(error)}`
      );
    }
  }

  /** Urgent interrupt when a scheduled order's acceptance SLA becomes active. */
  async sendOrderAcceptanceActivatePush(params: {
    businessUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    acceptanceTimeoutSeconds?: number | null;
    clientName?: string | null;
    businessLocationId?: string | null;
  }): Promise<void> {
    const userId = params.businessUserId?.trim();
    const { title, body } = buildBusinessOrderCreatedPushMessage({
      orderNumber: params.orderNumber,
      clientName: params.clientName || '',
      preferredLanguage: params.preferredLanguage,
      acceptanceTimeoutSeconds: params.acceptanceTimeoutSeconds,
    });
    if (userId) {
      try {
        await this.sendPushNotificationByUserId(
          userId,
          title,
          body,
          {
            url: `/orders/${params.orderId}`,
            orderId: params.orderId,
            orderNumber: params.orderNumber,
            event: 'order_acceptance_activate',
            persona: 'business',
            acceptanceTimeoutSeconds:
              params.acceptanceTimeoutSeconds != null
                ? String(params.acceptanceTimeoutSeconds)
                : undefined,
          },
          MERCHANT_INCOMING_ORDER_PUSH
        );
      } catch (error: any) {
        this.logger.warn(
          `sendOrderAcceptanceActivatePush failed: ${error?.message ?? String(error)}`
        );
      }
    }
    await this.fanOutPushToOrderManagers(params.businessLocationId, {
      title,
      body,
      copyFor: (language) =>
        buildBusinessOrderCreatedPushMessage({
          orderNumber: params.orderNumber,
          clientName: params.clientName || '',
          preferredLanguage: language,
          acceptanceTimeoutSeconds: params.acceptanceTimeoutSeconds,
        }),
      data: {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event: 'order_acceptance_activate',
      },
      excludeUserId: userId,
      expoOptions: MERCHANT_INCOMING_ORDER_PUSH,
    });
  }

  /** Mid-window nudge while the confirm SLA is still active. */
  async sendOrderAcceptanceReminderPush(params: {
    businessUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    remainingSeconds: number;
    businessLocationId?: string | null;
  }): Promise<void> {
    const userId = params.businessUserId?.trim();
    const { title, body } = buildOrderAcceptanceReminderPushMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
      remainingSeconds: params.remainingSeconds,
    });
    const locale = normalizeLanguage(params.preferredLanguage);
    const isoMinute = new Date().toISOString().slice(0, 16);
    const smsBody = merchantOrderReminderSmsBody({
      orderNumber: params.orderNumber,
      locale,
      remainingSeconds: params.remainingSeconds,
    });
    const links = this.deepLinkService.order(params.orderId);
    if (userId) {
      try {
        await this.notifyMerchantWithWaFallback({
          type: 'order.acceptance.reminder',
          userId,
          locale,
          orderId: params.orderId,
          dedupeKey: `order.acceptance.reminder:${params.orderId}:${isoMinute}`,
          push: {
            title,
            body,
            interruptible: true,
            data: {
              url: `/orders/${params.orderId}`,
              orderId: params.orderId,
              orderNumber: params.orderNumber,
              event: 'order_acceptance_reminder',
              persona: 'business',
              remainingSeconds: String(params.remainingSeconds),
            },
          },
          whatsappVars: {
            orderNumber: params.orderNumber,
            customerName: 'Customer',
            pickupWindow: `${Math.max(1, Math.round(params.remainingSeconds / 60))} min`,
          },
          ctaUrl: links.universal,
          smsBody,
        });
      } catch (error: any) {
        this.logger.warn(
          `sendOrderAcceptanceReminderPush failed: ${error?.message ?? String(error)}`
        );
      }
    }
    const delegates = await this.listOrderManagerDelegates(
      params.businessLocationId
    );
    for (const delegate of delegates) {
      if (userId && delegate.userId === userId) continue;
      // Each delegate gets the reminder in their own language.
      const delegateLocale = normalizeLanguage(delegate.preferredLanguage);
      const { title, body } = buildOrderAcceptanceReminderPushMessage({
        orderNumber: params.orderNumber,
        preferredLanguage: delegateLocale,
        remainingSeconds: params.remainingSeconds,
      });
      const smsBody = merchantOrderReminderSmsBody({
        orderNumber: params.orderNumber,
        locale: delegateLocale,
        remainingSeconds: params.remainingSeconds,
      });
      await this.notifyMerchantWithWaFallback({
        type: 'order.acceptance.reminder',
        userId: delegate.userId,
        locale: delegateLocale,
        orderId: params.orderId,
        dedupeKey: `order.acceptance.reminder:delegate:${params.orderId}:${delegate.userId}:${isoMinute}`,
        push: {
          title,
          body,
          interruptible: true,
          data: {
            url: `/delegate/orders/${params.orderId}`,
            orderId: params.orderId,
            orderNumber: params.orderNumber,
            event: 'order_acceptance_reminder',
            locationId: params.businessLocationId ?? undefined,
          },
        },
        whatsappVars: {
          orderNumber: params.orderNumber,
          customerName: 'Customer',
          pickupWindow: `${Math.max(1, Math.round(params.remainingSeconds / 60))} min`,
        },
        ctaUrl: links.universal,
        smsBody,
      });
    }
    const phone = await this.getLocationOrderAlertPhone(
      params.businessLocationId
    );
    if (phone) {
      const ownerPhone = userId ? await this.getUserPhone(userId) : null;
      let skipSms = phonesEqual(phone, ownerPhone);
      if (!skipSms) {
        for (const delegate of delegates) {
          const dp = await this.getUserPhone(delegate.userId);
          if (phonesEqual(phone, dp)) {
            skipSms = true;
            break;
          }
        }
      }
      if (!skipSms) {
        await this.sendInternalSms(phone, smsBody);
      }
    }
  }

  /** Delayed post-confirm prompt: mark order ready for pickup. */
  async sendMarkReadyPromptNotifications(params: {
    orderId: string;
    orderNumber: string;
    businessUserId?: string | null;
    businessLocationId?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.fanOutMerchantMarkReadyMessage({
      ...params,
      notificationType: 'order.mark_ready.prompt',
      templateKey: 'order_mark_ready_business',
      event: 'order_mark_ready_prompt',
      pushTitleEn: 'Mark order ready?',
      pushTitleFr: 'Marquer la commande prête ?',
      pushBodyEn: `Is order ${params.orderNumber} ready for pickup?`,
      pushBodyFr: `La commande ${params.orderNumber} est-elle prête pour le retrait ?`,
      includeCta: true,
    });
  }

  /** Client-initiated "is my order ready?" nudge to the business. */
  async sendClientReadyNudgeToBusiness(params: {
    orderId: string;
    orderNumber: string;
    businessUserId?: string | null;
    businessLocationId?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.fanOutMerchantMarkReadyMessage({
      ...params,
      notificationType: 'order.ready.nudge',
      templateKey: 'order_ready_nudge_business',
      event: 'order_ready_nudge',
      pushTitleEn: 'Customer asking about order',
      pushTitleFr: 'Un client demande des nouvelles',
      pushBodyEn: `Is order ${params.orderNumber} ready for pickup?`,
      pushBodyFr: `La commande ${params.orderNumber} est-elle prête pour le retrait ?`,
      includeCta: false,
    });
  }

  /**
   * Scheduled-order reminder (T-30 / T-15 before pickup): "Is order N of
   * <item> ready?" by push to the owner and order-manager delegates. WhatsApp
   * (the approved mark-ready template, order number only) goes only to the
   * business owner, and only for the T-30 reminder. T-15 and delegates stay
   * push-only. The template's Yes/No quick replies resolve through the
   * `order.ready.reminder` type.
   */
  async sendOrderReadyReminderNotifications(params: {
    orderId: string;
    orderNumber: string;
    itemName?: string | null;
    itemCount?: number | null;
    pickupAt: string;
    reminderKind: 15 | 30;
    businessUserId?: string | null;
    businessLocationId?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const en = buildOrderReadyReminderCopy({ ...params, preferredLanguage: 'en' });
    const fr = buildOrderReadyReminderCopy({ ...params, preferredLanguage: 'fr' });
    await this.fanOutMerchantMarkReadyMessage({
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      businessUserId: params.businessUserId,
      businessLocationId: params.businessLocationId,
      preferredLanguage: params.preferredLanguage,
      notificationType: 'order.ready.reminder',
      templateKey: 'order_mark_ready_business',
      event: ORDER_READY_REMINDER_EVENT,
      pushTitleEn: en.title,
      pushTitleFr: fr.title,
      pushBodyEn: en.body,
      pushBodyFr: fr.body,
      includeCta: true,
      interruptible: false,
      dedupeSuffix: String(params.reminderKind),
      // WhatsApp only to the owner, and only on the T-30 reminder.
      includeOwnerWhatsApp: params.reminderKind === 30,
      includeDelegateWhatsApp: false,
      includeLocationAlertWhatsApp: false,
      pushData: {
        itemName: params.itemName?.trim() ?? '',
        itemCount: String(Math.max(0, Math.floor(Number(params.itemCount) || 0))),
        pickupAt: params.pickupAt,
        reminderKind: String(params.reminderKind),
      },
    });
  }

  /**
   * Overdue delivery notice (push only; free). One request per recipient through the
   * orchestrator, so preferences and channel analytics apply. Returns the number of
   * recipients a push actually reached.
   */
  async sendDeliveryOverdueNotices(params: {
    orderId: string;
    orderNumber: string;
    stage: DeliveryOverdueStage;
    step: number;
    recipients: Array<{
      userId?: string | null;
      persona: DeliveryOverduePersona;
      preferredLanguage?: string | null;
    }>;
  }): Promise<number> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return 0;
    const links = this.deepLinkService.order(params.orderId);
    const requests: NotifyRequest[] = [];
    const seen = new Set<string>();
    for (const recipient of params.recipients) {
      const userId = recipient.userId?.trim();
      // One person can hold several personas on a test order: notify once per persona.
      const key = `${userId}:${recipient.persona}`;
      if (!userId || seen.has(key)) continue;
      seen.add(key);
      const copy = buildDeliveryOverduePush({
        persona: recipient.persona,
        stage: params.stage,
        orderNumber: params.orderNumber,
        preferredLanguage: recipient.preferredLanguage,
      });
      requests.push({
        type: 'order.delivery_overdue',
        category: 'actionable',
        recipientUserId: userId,
        locale: normalizeLanguage(recipient.preferredLanguage),
        preferenceCategory: 'order_updates',
        entityType: 'order',
        entityId: params.orderId,
        dedupeKey: `order.delivery_overdue:${params.orderId}:${params.step}:${recipient.persona}:${userId}`,
        channels: {
          push: {
            title: copy.title,
            body: copy.body,
            interruptible: false,
            data: {
              type: 'order_status',
              url: links.path,
              orderId: params.orderId,
              orderNumber: params.orderNumber,
              event: 'delivery_overdue',
              stage: params.stage,
              persona: recipient.persona,
            },
          },
        },
      });
    }
    if (!requests.length) return 0;
    const results = await this.orchestrator.notifyMany(requests);
    return results.filter((result) =>
      result.attempts.some(
        (attempt) => attempt.status === 'sent' || attempt.status === 'delivered'
      )
    ).length;
  }

  /** After merchant taps No on a client ready nudge. */
  async notifyClientOrderNotReady(params: {
    clientUserId: string;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const locale = normalizeLanguage(params.preferredLanguage);
    const title =
      locale === 'fr' ? 'Commande pas encore prête' : 'Order not ready yet';
    const body =
      locale === 'fr'
        ? `Le magasin a indiqué que la commande ${params.orderNumber} n’est pas encore prête.`
        : `The store said order ${params.orderNumber} is not ready yet.`;
    await this.sendPushNotificationByUserId(
      params.clientUserId,
      title,
      body,
      {
        type: 'order_status',
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event: 'order_not_ready',
        persona: 'client',
        url: `/orders/${params.orderId}`,
      }
    );
  }

  private async fanOutMerchantMarkReadyMessage(params: {
    orderId: string;
    orderNumber: string;
    businessUserId?: string | null;
    businessLocationId?: string | null;
    preferredLanguage?: string | null;
    notificationType: MerchantMarkReadyNotificationType;
    templateKey: 'order_mark_ready_business' | 'order_ready_nudge_business';
    event: string;
    pushTitleEn: string;
    pushTitleFr: string;
    pushBodyEn: string;
    pushBodyFr: string;
    includeCta: boolean;
    pushData?: Record<string, string>;
    interruptible?: boolean;
    dedupeSuffix?: string;
    /** Defaults to true so the ASAP mark-ready / ready-nudge fan-out is unchanged. */
    includeOwnerWhatsApp?: boolean;
    includeDelegateWhatsApp?: boolean;
    includeLocationAlertWhatsApp?: boolean;
  }): Promise<void> {
    const locale = normalizeLanguage(params.preferredLanguage);
    const title = locale === 'fr' ? params.pushTitleFr : params.pushTitleEn;
    const body = locale === 'fr' ? params.pushBodyFr : params.pushBodyEn;
    const links = this.deepLinkService.order(params.orderId);
    const ownerId = params.businessUserId?.trim();
    if (ownerId) {
      await this.notifyMerchantMarkReadyUser({
        ...params,
        userId: ownerId,
        locale,
        title,
        body,
        ctaUrl: links.universal,
        urlPath: `/orders/${params.orderId}`,
        includeWhatsApp: params.includeOwnerWhatsApp !== false,
      });
    }
    const delegates = await this.listOrderManagerDelegates(
      params.businessLocationId
    );
    for (const delegate of delegates) {
      if (ownerId && delegate.userId === ownerId) continue;
      // Each delegate gets the copy in their own language.
      const delegateLocale = normalizeLanguage(delegate.preferredLanguage);
      await this.notifyMerchantMarkReadyUser({
        ...params,
        userId: delegate.userId,
        locale: delegateLocale,
        title: delegateLocale === 'fr' ? params.pushTitleFr : params.pushTitleEn,
        body: delegateLocale === 'fr' ? params.pushBodyFr : params.pushBodyEn,
        ctaUrl: links.universal,
        urlPath: `/delegate/orders/${params.orderId}`,
        includeWhatsApp: params.includeDelegateWhatsApp !== false,
      });
    }
    if (params.includeLocationAlertWhatsApp !== false) {
      await this.sendLocationAlertMarkReadyWhatsApp(params, locale, links.universal);
    }
  }

  private async notifyMerchantMarkReadyUser(params: {
    userId: string;
    orderId: string;
    orderNumber: string;
    locale: EmailLocale;
    notificationType: MerchantMarkReadyNotificationType;
    templateKey: 'order_mark_ready_business' | 'order_ready_nudge_business';
    event: string;
    title: string;
    body: string;
    ctaUrl: string;
    urlPath: string;
    includeCta: boolean;
    pushData?: Record<string, string>;
    interruptible?: boolean;
    dedupeSuffix?: string;
    includeWhatsApp?: boolean;
  }): Promise<void> {
    const pushEnabled =
      !!this.configService.get<Configuration['push']>('push')?.enabled;
    await this.orchestrator.notify({
      type: params.notificationType,
      category: 'actionable',
      recipientUserId: params.userId,
      locale: params.locale,
      preferenceCategory: 'order_updates',
      entityType: 'order',
      entityId: params.orderId,
      dedupeKey: `${params.notificationType}:${params.orderId}:${params.userId}${params.dedupeSuffix ? `:${params.dedupeSuffix}` : ''}`,
      channels: {
        ...(pushEnabled
          ? {
              push: {
                title: params.title,
                body: params.body,
                interruptible: params.interruptible ?? true,
                data: {
                  url: params.urlPath,
                  orderId: params.orderId,
                  orderNumber: params.orderNumber,
                  event: params.event,
                  persona: 'business',
                  ...(params.pushData ?? {}),
                },
              },
            }
          : {}),
        ...(params.includeWhatsApp !== false
          ? {
              whatsapp: {
                templateKey: params.templateKey,
                ctaUrl: params.includeCta ? params.ctaUrl : undefined,
                variables: { orderNumber: params.orderNumber },
              },
            }
          : {}),
      },
    });
  }

  private async sendLocationAlertMarkReadyWhatsApp(
    params: {
      orderId: string;
      orderNumber: string;
      businessUserId?: string | null;
      businessLocationId?: string | null;
      notificationType: MerchantMarkReadyNotificationType;
      templateKey: 'order_mark_ready_business' | 'order_ready_nudge_business';
      includeCta: boolean;
    },
    locale: EmailLocale,
    ctaUrl: string
  ): Promise<void> {
    const phone = await this.getLocationOrderAlertPhone(
      params.businessLocationId
    );
    if (!phone || !this.whatsappService?.isConfigured?.()) return;
    const ownerPhone = params.businessUserId
      ? await this.getUserPhone(params.businessUserId)
      : null;
    if (phonesEqual(phone, ownerPhone)) return;
    try {
      const metaName = this.whatsAppTemplateService.resolveMetaName(
        params.templateKey,
        locale
      );
      if (!metaName) return;
      const result = await this.whatsappService.sendTemplateMessage({
        to: phone,
        templateName: metaName,
        languageCode: locale === 'fr' ? 'fr' : 'en',
        category: 'UTILITY',
        components: this.whatsAppTemplateService.buildComponents({
          templateKey: params.templateKey,
          variables: { orderNumber: params.orderNumber },
          ctaUrl: params.includeCta ? ctaUrl : undefined,
        }),
      });
      await this.bindWhatsAppMessageToOrder(
        result.messages[0]?.id,
        params.orderId,
        params.notificationType
      );
    } catch (error: any) {
      this.logger.warn(
        `Location alert mark-ready WA failed: ${error?.message ?? error}`
      );
    }
  }

  async sendPickupReminderPush(params: {
    agentUserId?: string | null;
    orderId: string;
    orderNumber: string;
    businessName?: string | null;
    pickupDueAt?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const agentUserId = params.agentUserId?.trim();
    if (agentUserId) {
      const links = this.deepLinkService.order(params.orderId);
      void this.orchestrator.notify({
        type: 'order.pickup.reminder',
        category: 'actionable',
        recipientUserId: agentUserId,
        locale: normalizeLanguage(params.preferredLanguage),
        preferenceCategory: 'reminders',
        entityType: 'order',
        entityId: params.orderId,
        channels: {
          whatsapp: {
            templateKey: 'pickup_reminder',
            ctaUrl: links.universal,
            variables: {
              orderNumber: params.orderNumber,
              window: params.pickupDueAt || 'soon',
            },
          },
        },
      });
    }
    await this.sendPickupPush(
      params.agentUserId,
      buildPickupReminderPushMessage(params),
      params,
      'pickup_reminder',
      'agent'
    );
  }

  /** Remind the client to collect a store-pickup order (push, and WhatsApp when asked). */
  async sendStorePickupReminderPush(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    includeWhatsapp?: boolean;
    feePercent?: number | null;
  }): Promise<void> {
    const payload = buildStorePickupReminderNotify({
      ...params,
      bustDedupe: params.includeWhatsapp === true,
    });
    if (!payload) return;
    try {
      await this.orchestrator.notify(payload);
    } catch (error: any) {
      this.logger.warn(
        `sendStorePickupReminderPush failed: ${error?.message ?? String(error)}`
      );
    }
    if (params.includeWhatsapp) await this.sendPickupCollectWhatsApp(params);
  }

  private async sendPickupCollectWhatsApp(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    feePercent?: number | null;
  }): Promise<void> {
    const userId = params.clientUserId?.trim();
    if (!userId) return;
    const fr = (params.preferredLanguage || '').toLowerCase().startsWith('fr');
    const percent = params.feePercent;
    const fee =
      percent != null && percent > 0
        ? fr
          ? ` Annuler conserve ${percent} % des articles.`
          : ` Cancelling keeps ${percent}% of the items.`
        : '';
    const statusLabel = fr
      ? `est prête. Venez la récupérer.${fee}`
      : `is ready. Please come collect it.${fee}`;
    try {
      await this.orchestrator.notify({
        type: 'order.store_pickup.reminder',
        category: 'actionable',
        recipientUserId: userId,
        preferenceCategory: 'order_updates',
        entityType: 'order',
        entityId: params.orderId,
        dedupeKey: `order.store_pickup.whatsapp:${params.orderId}:${Date.now()}`,
        channels: {
          whatsapp: {
            templateKey: 'order_status_client',
            ctaUrl: this.deepLinkService.order(params.orderId).universal,
            variables: { orderNumber: params.orderNumber, statusLabel },
          },
        },
      });
    } catch (error: any) {
      this.logger.warn(
        `sendPickupCollectWhatsApp failed: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendPickupAtRiskAgentPush(params: {
    agentUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.sendPickupPush(
      params.agentUserId,
      buildPickupAtRiskAgentPushMessage(params),
      params,
      'pickup_at_risk',
      'agent'
    );
  }

  async sendPickupAtRiskBusinessPush(params: {
    businessUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.sendPickupPush(
      params.businessUserId,
      buildPickupAtRiskBusinessPushMessage(params),
      params,
      'pickup_at_risk',
      'business'
    );
  }

  async sendPickupOverdueAgentPush(params: {
    agentUserId?: string | null;
    orderId: string;
    orderNumber: string;
    reassignmentInMinutes: number;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.sendPickupPush(
      params.agentUserId,
      buildPickupOverdueAgentPushMessage(params),
      params,
      'pickup_overdue',
      'agent'
    );
  }

  async sendPickupOverdueCustomerPush(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    estimatedDeliveryTime?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.sendPickupPush(
      params.clientUserId,
      buildPickupOverdueCustomerPushMessage(params),
      params,
      'pickup_overdue',
      'client'
    );
  }

  async sendPickupReassignedAgentPush(params: {
    agentUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.sendPickupPush(
      params.agentUserId,
      buildPickupReassignedAgentPushMessage(params),
      params,
      'pickup_reassigned',
      'agent'
    );
  }

  async sendPickupReassignedBusinessPush(params: {
    businessUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.sendPickupPush(
      params.businessUserId,
      buildPickupReassignedBusinessPushMessage(params),
      params,
      'pickup_reassigned',
      'business'
    );
  }

  async sendPickupReassignedCustomerPush(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    await this.sendPickupPush(
      params.clientUserId,
      buildPickupReassignedCustomerPushMessage(params),
      params,
      'pickup_reassigned',
      'client'
    );
  }

  async sendPickupReassignmentEscalationPush(params: {
    businessUserId?: string | null;
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
  }): Promise<void> {
    const msg = buildPickupEscalationPushMessage(params);
    await this.sendPickupPush(
      params.businessUserId,
      msg,
      params,
      'pickup_escalation',
      'business'
    );
    await this.sendPickupPush(
      params.clientUserId,
      msg,
      params,
      'pickup_escalation',
      'client'
    );
  }

  private async sendPickupPush(
    userId: string | null | undefined,
    message: { title: string; body: string },
    params: { orderId: string; orderNumber: string },
    event: string,
    persona: string
  ): Promise<void> {
    const id = userId?.trim();
    if (!id) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(id, message.title, message.body, {
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event,
        persona,
      });
    } catch (error: any) {
      this.logger.warn(`sendPickupPush ${event} failed: ${error?.message}`);
    }
  }

  private async orchestrateOrderCreatedClient(
    data: NotificationData
  ): Promise<boolean> {
    const userId = data.clientUserId?.trim();
    if (!userId) return false;
    const links = this.deepLinkService.order(data.orderId);
    const locale = this.languageForRecipient(data, 'client');
    const result = await this.orchestrator.notify({
      type: 'order.created',
      category: 'actionable',
      recipientUserId: userId,
      locale,
      preferenceCategory: 'order_updates',
      entityType: 'order',
      entityId: data.orderId,
      dedupeKey: `order.created:client:${data.orderId}`,
      channels: {
        push: {
          title: locale === 'fr' ? 'Commande reçue' : 'Order received',
          body:
            locale === 'fr'
              ? `Commande ${data.orderNumber} enregistrée`
              : `Order ${data.orderNumber} placed`,
          data: {
            url: links.path,
            orderId: data.orderId,
            orderNumber: data.orderNumber,
            persona: 'client',
          },
        },
        whatsapp: {
          templateKey: 'order_status_client',
          ctaUrl: links.universal,
          phoneE164: data.clientPhone ?? undefined,
          variables: {
            orderNumber: data.orderNumber,
            statusLabel: locale === 'fr' ? 'créée' : 'created',
          },
        },
      },
    });
    return this.orchestrator.whatsAppSucceeded(result);
  }

  private async orchestrateOrderCreatedBusiness(
    data: NotificationData
  ): Promise<boolean> {
    const businessUserId = data.businessUserId?.trim();
    if (!businessUserId) return false;
    if (data.acceptanceMode === 'scheduled') {
      await this.sendOrderCreatedBusinessPush(data);
      return false;
    }
    const waOk = await this.notifyMerchantOrderCreatedUser(data, businessUserId, false);
    await this.fanOutMerchantOrderCreatedChannels(data, businessUserId);
    return waOk;
  }

  private async notifyMerchantOrderCreatedUser(
    data: NotificationData,
    userId: string,
    isDelegate: boolean,
    /** Delegates pass their own language; the owner uses the order's business language. */
    recipientLanguage?: string | null
  ): Promise<boolean> {
    const links = isDelegate
      ? {
          path: `/delegate/orders/${data.orderId}`,
          universal: this.deepLinkService.order(data.orderId).universal,
        }
      : this.deepLinkService.order(data.orderId);
    const { title, body } = buildBusinessOrderCreatedPushMessage({
      orderNumber: data.orderNumber,
      clientName: data.clientName,
      preferredLanguage: isDelegate
        ? normalizeLanguage(recipientLanguage)
        : data.businessPreferredLanguage,
      acceptanceTimeoutSeconds: data.acceptanceTimeoutSeconds,
    });
    const locale = isDelegate
      ? normalizeLanguage(recipientLanguage)
      : this.languageForRecipient(data, 'business');
    const vars = {
      orderNumber: data.orderNumber,
      customerName: data.clientName || 'Customer',
      pickupWindow:
        data.acceptanceTimeoutSeconds != null
          ? `${Math.round(data.acceptanceTimeoutSeconds / 60)} min`
          : 'soon',
    };
    const smsBody = merchantOrderCreatedSmsBody({
      orderNumber: data.orderNumber,
      locale,
      acceptanceTimeoutSeconds: data.acceptanceTimeoutSeconds,
    });
    const recent = await this.hasRecentOrderCreatedWhatsApp({ userId });
    const result = await this.notifyMerchantWithWaFallback({
      type: 'order.created',
      userId,
      locale,
      orderId: data.orderId,
      dedupeKey: `order.created:${isDelegate ? 'delegate' : 'business'}:${data.orderId}:${userId}`,
      push: {
        title,
        body,
        interruptible: true,
        data: {
          url: links.path,
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          event: 'order_created',
          persona: isDelegate ? 'delegate' : 'business',
          locationId: data.businessLocationId,
          acceptanceTimeoutSeconds:
            data.acceptanceTimeoutSeconds != null
              ? String(data.acceptanceTimeoutSeconds)
              : undefined,
        },
      },
      whatsappVars: vars,
      ctaUrl: links.universal,
      smsBody,
      phoneE164: undefined,
      omitWhatsApp: recent,
    });
    // A suppressed WhatsApp still counts as handled so the email fallback
    // does not add a third message on top of push and SMS.
    return recent ? true : result;
  }

  private async hasRecentOrderCreatedWhatsApp(params: {
    userId?: string | null;
    phone?: string | null;
  }): Promise<boolean> {
    const or = recentOrderWhatsAppMatch(params);
    if (!or.length) return false;
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        notification_events?: Array<{ id: string }>;
      }>(
        `query RecentOrderCreatedWa($since: timestamptz!, $or: [notification_events_bool_exp!]!) {
          notification_events(
            where: {
              channel: { _eq: "whatsapp" }
              notification_type: { _eq: "order.created" }
              status: { _eq: "sent" }
              created_at: { _gte: $since }
              _or: $or
            }
            limit: 1
          ) { id }
        }`,
        { since: merchantOrderWhatsAppBurstSince(), or }
      );
      return (res.notification_events?.length ?? 0) > 0;
    } catch (error: any) {
      this.logger.warn(
        `recent order WhatsApp lookup failed: ${error?.message ?? error}`
      );
      return false;
    }
  }

  private async hasNotificationDedupe(dedupeKey: string): Promise<boolean> {
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        notification_events?: Array<{ id: string }>;
      }>(
        `query DedupeHit($key: String!) {
          notification_events(where: { dedupe_key: { _eq: $key } }, limit: 1) { id }
        }`,
        { key: dedupeKey }
      );
      return (res.notification_events?.length ?? 0) > 0;
    } catch (error: any) {
      this.logger.warn(`dedupe lookup failed: ${error?.message ?? error}`);
      return false;
    }
  }

  private async recordNotificationDedupe(
    dedupeKey: string,
    businessId: string
  ): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation RecordDedupe($object: notification_events_insert_input!) {
          insert_notification_events_one(object: $object) { id }
        }`,
        {
          object: {
            notification_type: 'order.acceptance.reminder',
            category: 'actionable',
            channel: 'push',
            status: 'sent',
            dedupe_key: dedupeKey,
            entity_type: 'business',
            entity_id: businessId,
          },
        }
      );
    } catch (error: any) {
      this.logger.warn(`dedupe record failed: ${error?.message ?? error}`);
    }
  }

  private async pushPendingAcceptanceDigest(params: {
    businessUserId?: string | null;
    orderId: string;
    preferredLanguage?: string | null;
    businessLocationId?: string | null;
    count: number;
  }): Promise<boolean> {
    const locale = normalizeLanguage(params.preferredLanguage);
    const { title, body } = pendingOrdersDigestPushMessage(params.count, locale);
    const userId = params.businessUserId?.trim();
    const data = this.acceptanceDigestPushData(params);
    const ownerSent = await this.pushDigestOwner(userId, title, body, data);
    const managersSent = await this.fanOutPushToOrderManagers(
      params.businessLocationId,
      {
        title,
        body,
        copyFor: (language) =>
          pendingOrdersDigestPushMessage(params.count, language),
        data,
        excludeUserId: userId,
        expoOptions: MERCHANT_INCOMING_ORDER_PUSH,
      }
    );
    return ownerSent || managersSent;
  }

  private acceptanceDigestPushData(params: {
    orderId: string;
    count: number;
  }): Record<string, string> {
    return {
      url: `/orders/${params.orderId}`,
      orderId: params.orderId,
      event: 'order_acceptance_reminder',
      persona: 'business',
      waitingCount: String(params.count),
    };
  }

  private async pushDigestOwner(
    userId: string | undefined,
    title: string,
    body: string,
    data: Record<string, string>
  ): Promise<boolean> {
    const enabled = this.configService.get<Configuration['push']>('push')?.enabled;
    if (!userId || !enabled) return false;
    try {
      const counts = await this.sendPushNotificationByUserId(
        userId,
        title,
        body,
        data,
        MERCHANT_INCOMING_ORDER_PUSH
      );
      return counts.webSent + counts.expoSent > 0;
    } catch (error: any) {
      this.logger.warn(`digest push failed: ${error?.message ?? error}`);
      return false;
    }
  }

  /** One push per business while several orders are still awaiting confirm. */
  async sendPendingAcceptanceDigestPush(params: {
    businessId: string;
    businessUserId?: string | null;
    orderId: string;
    preferredLanguage?: string | null;
    businessLocationId?: string | null;
    count: number;
  }): Promise<void> {
    const dedupeKey = acceptanceDigestDedupeKey(params.businessId);
    if (await this.hasNotificationDedupe(dedupeKey)) return;
    const delivered = await this.pushPendingAcceptanceDigest(params);
    if (delivered) {
      await this.recordNotificationDedupe(dedupeKey, params.businessId);
    }
  }

  private async notifyMerchantWithWaFallback(params: {
    type: 'order.created' | 'order.acceptance.reminder';
    userId: string;
    locale: EmailLocale;
    orderId: string;
    dedupeKey: string;
    push: {
      title: string;
      body: string;
      interruptible?: boolean;
      data: Record<string, string | undefined>;
    };
    whatsappVars: Record<string, string>;
    ctaUrl: string;
    smsBody: string;
    phoneE164?: string;
    omitWhatsApp?: boolean;
  }): Promise<boolean> {
    const pushEnabled =
      !!this.configService.get<Configuration['push']>('push')?.enabled;
    const phone =
      params.phoneE164 || (await this.getUserPhone(params.userId)) || '';
    if (params.omitWhatsApp) {
      await this.notifyMerchantPushSms(params, phone, pushEnabled);
      return false;
    }
    const templateKeys = [
      'order_action_business',
      'order_created_business',
    ] as const;
    for (let i = 0; i < templateKeys.length; i++) {
      const templateKey = templateKeys[i];
      const isFallback = i > 0;
      // Push/SMS only on the first attempt so a WhatsApp template fallback
      // does not duplicate interruptible push or SMS.
      const result = await this.orchestrator.notify({
        type: params.type,
        category: 'actionable',
        recipientUserId: params.userId,
        locale: params.locale,
        preferenceCategory: 'order_updates',
        allowSmsFallback: !isFallback,
        entityType: 'order',
        entityId: params.orderId,
        dedupeKey: `${params.dedupeKey}:${templateKey}`,
        channels: {
          ...(!isFallback && pushEnabled
            ? {
                push: {
                  title: params.push.title,
                  body: params.push.body,
                  interruptible: params.push.interruptible,
                  data: params.push.data,
                },
              }
            : {}),
          whatsapp: {
            templateKey,
            ctaUrl:
              templateKey === 'order_created_business'
                ? params.ctaUrl
                : undefined,
            phoneE164: phone || undefined,
            variables: params.whatsappVars,
          },
          ...(!isFallback && phone
            ? {
                sms: {
                  to: phone.startsWith('+') ? phone : `+${phone}`,
                  body: params.smsBody,
                },
              }
            : {}),
        },
      });
      if (this.orchestrator.whatsAppSucceeded(result)) return true;
      if (!isFallback) continue;
      return false;
    }
    return false;
  }

  private async notifyMerchantPushSms(
    params: {
      type: 'order.created' | 'order.acceptance.reminder';
      userId: string;
      locale: EmailLocale;
      orderId: string;
      dedupeKey: string;
      push: {
        title: string;
        body: string;
        interruptible?: boolean;
        data: Record<string, string | undefined>;
      };
      smsBody: string;
    },
    phone: string,
    pushEnabled: boolean
  ): Promise<void> {
    await this.orchestrator.notify({
      type: params.type,
      category: 'actionable',
      recipientUserId: params.userId,
      locale: params.locale,
      preferenceCategory: 'order_updates',
      allowSmsFallback: true,
      entityType: 'order',
      entityId: params.orderId,
      dedupeKey: `${params.dedupeKey}:push`,
      channels: merchantPushSmsChannels({
        pushEnabled,
        phone,
        push: params.push,
        smsBody: params.smsBody,
      }),
    });
  }

  private async fanOutMerchantOrderCreatedChannels(
    data: NotificationData,
    ownerUserId: string
  ): Promise<void> {
    const delegates = await this.listOrderManagerDelegates(
      data.businessLocationId
    );
    for (const delegate of delegates) {
      if (delegate.userId === ownerUserId) continue;
      await this.notifyMerchantOrderCreatedUser(
        data,
        delegate.userId,
        true,
        delegate.preferredLanguage
      );
    }
    await this.notifyLocationAlertPhoneCreated(data, ownerUserId, delegates);
  }

  private async notifyLocationAlertPhoneCreated(
    data: NotificationData,
    ownerUserId: string,
    delegates: Array<{ userId: string }>
  ): Promise<void> {
    const phone = await this.getLocationOrderAlertPhone(data.businessLocationId);
    if (!phone) return;
    const ownerPhone = await this.getUserPhone(ownerUserId);
    if (phonesEqual(phone, ownerPhone)) return;
    for (const d of delegates) {
      const dp = await this.getUserPhone(d.userId);
      if (phonesEqual(phone, dp)) return;
    }
    const locale = this.languageForRecipient(data, 'business');
    const smsBody = merchantOrderCreatedSmsBody({
      orderNumber: data.orderNumber,
      locale,
      acceptanceTimeoutSeconds: data.acceptanceTimeoutSeconds,
    });
    await this.sendInternalSms(phone, smsBody);
    await this.sendLocationAlertWhatsApp(phone, data, locale);
  }

  private async sendLocationAlertWhatsApp(
    phone: string,
    data: NotificationData,
    locale: EmailLocale
  ): Promise<void> {
    if (!this.whatsappService?.isConfigured?.()) return;
    if (await this.hasRecentOrderCreatedWhatsApp({ phone })) return;
    const vars = {
      orderNumber: data.orderNumber,
      customerName: data.clientName || 'Customer',
      pickupWindow:
        data.acceptanceTimeoutSeconds != null
          ? `${Math.round(data.acceptanceTimeoutSeconds / 60)} min`
          : 'soon',
    };
    for (const templateKey of [
      'order_action_business',
      'order_created_business',
    ] as const) {
      try {
        const metaName = this.whatsAppTemplateService.resolveMetaName(
          templateKey,
          locale
        );
        if (!metaName) continue;
        const result = await this.whatsappService.sendTemplateMessage({
          to: phone,
          templateName: metaName,
          languageCode: locale === 'fr' ? 'fr' : 'en',
          category: 'UTILITY',
          components: this.whatsAppTemplateService.buildComponents({
            templateKey,
            variables: vars,
            ctaUrl:
              templateKey === 'order_created_business'
                ? this.deepLinkService.order(data.orderId).universal
                : undefined,
          }),
        });
        await this.bindWhatsAppMessageToOrder(
          result.messages[0]?.id,
          data.orderId,
          'order.created',
          phone
        );
        return;
      } catch (error: any) {
        this.logger.warn(
          `Location alert WA ${templateKey} failed: ${error?.message ?? error}`
        );
      }
    }
  }

  /** Persist wamid → order so WhatsApp button taps act on that order. */
  private async bindWhatsAppMessageToOrder(
    wamid: string | undefined,
    orderId?: string | null,
    notificationType = 'order.created',
    phone?: string | null
  ): Promise<void> {
    if (!wamid || !orderId) return;
    const normalized = normalizeAlertPhone(phone);
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation BindWaOrder($object: notification_events_insert_input!) {
          insert_notification_events_one(object: $object) { id }
        }`,
        {
          object: {
            notification_type: notificationType,
            category: 'actionable',
            channel: 'whatsapp',
            status: 'sent',
            provider_message_id: wamid,
            entity_type: 'order',
            entity_id: orderId,
            meta: normalized ? { phone: normalized } : null,
          },
        }
      );
    } catch (error: any) {
      this.logger.warn(
        `bindWhatsAppMessageToOrder failed: ${error?.message ?? error}`
      );
    }
  }

  private async getLocationOrderAlertPhone(
    locationId?: string | null
  ): Promise<string | null> {
    if (!locationId) return null;
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        business_locations_by_pk?: { order_alert_phone?: string | null };
      }>(
        `query LocAlertPhone($id: uuid!) {
          business_locations_by_pk(id: $id) { order_alert_phone }
        }`,
        { id: locationId }
      );
      return normalizeAlertPhone(
        res.business_locations_by_pk?.order_alert_phone
      );
    } catch {
      return null;
    }
  }

  private async getUserPhone(userId: string): Promise<string | null> {
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        users_by_pk?: { phone_number?: string | null };
      }>(
        `query UserPhone($id: uuid!) {
          users_by_pk(id: $id) { phone_number }
        }`,
        { id: userId }
      );
      return normalizeAlertPhone(res.users_by_pk?.phone_number);
    } catch {
      return null;
    }
  }

  private async sendOrderCreatedEmailsUnlessWhatsApp(
    data: NotificationData,
    clientWaOk: boolean,
    businessWaOk: boolean
  ): Promise<void> {
    const clientLocale = this.languageForRecipient(data, 'client');
    const businessLocale = this.languageForRecipient(data, 'business');
    if (!clientWaOk && data.clientEmail?.trim()) {
      try {
        await this.sendEmail({
          to: data.clientEmail.trim(),
          templateKey: this.mapKeyForLanguage(
            'client_order_created',
            clientLocale
          ),
          variables: buildResendTemplateVariables(data, 'client', clientLocale, {
            clientPaidTotals: true,
            actionUrl: this.appWebUrl('/orders/' + data.orderId),
          }),
        });
      } catch (error: unknown) {
        this.logger.warn(
          `Order created: failed client email for ${data.orderNumber}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
    if (!businessWaOk && data.businessEmail?.trim()) {
      try {
        await this.sendEmail({
          to: data.businessEmail.trim(),
          templateKey: this.mapKeyForLanguage(
            'business_order_created',
            businessLocale
          ),
          variables: buildResendTemplateVariables(
            data,
            'business',
            businessLocale,
            {
              actionUrl: this.appWebUrl('/orders/' + data.orderId),
            }
          ),
        });
      } catch (error: unknown) {
        this.logger.warn(
          `Order created: failed business email for ${data.orderNumber}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
  }

  /**
   * Expo + web push when a business receives a new order (if push token registered).
   * Scheduled future orders use a soft event so the mobile interrupt is not shown.
   */
  private async sendOrderCreatedBusinessPush(data: NotificationData): Promise<void> {
    const businessUserId = data.businessUserId?.trim();
    if (!businessUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    if (data.acceptanceMode === 'scheduled') {
      await this.sendOrderScheduledPush({
        businessUserId,
        orderId: data.orderId,
        orderNumber: data.orderNumber,
        preferredLanguage: data.businessPreferredLanguage,
        activatesAt: data.acceptanceActivatesAt,
      });
      return;
    }

    const { title, body } = buildBusinessOrderCreatedPushMessage({
      orderNumber: data.orderNumber,
      clientName: data.clientName,
      preferredLanguage: data.businessPreferredLanguage,
      acceptanceTimeoutSeconds: data.acceptanceTimeoutSeconds,
    });

    try {
      await this.sendPushNotificationByUserId(
        businessUserId,
        title,
        body,
        {
          url: `/orders/${data.orderId}`,
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          event: 'order_created',
          persona: 'business',
          acceptanceTimeoutSeconds:
            data.acceptanceTimeoutSeconds != null
              ? String(data.acceptanceTimeoutSeconds)
              : undefined,
        },
        MERCHANT_INCOMING_ORDER_PUSH
      );
    } catch (error: any) {
      this.logger.warn(
        `sendOrderCreatedBusinessPush failed for order ${data.orderNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  /**
   * Push when an agent or business account is credited (sale / delivery commission).
   */
  async sendWalletCreditPush(params: {
    userId: string;
    amount: number;
    currency: string;
    commissionType: WalletCreditCommissionType;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId || params.amount <= 0) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const { title, body } = buildWalletCreditPushMessage({
      amount: params.amount,
      currency: params.currency,
      commissionType: params.commissionType,
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
    });
    const persona =
      params.commissionType === 'base_delivery_fee' ||
      params.commissionType === 'per_km_delivery_fee'
        ? 'agent'
        : params.commissionType === 'item_sale' ||
            params.commissionType === 'order_subtotal'
          ? 'business'
          : undefined;
    const links = this.deepLinkService.wallet();
    try {
      // Transactional wallet credits always attempt push (not marketplace-gated).
      await this.sendPushNotificationByUserId(userId, title, body, {
        url: links.path,
        event: 'wallet_credit',
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        commissionType: params.commissionType,
        amount: String(params.amount),
        currency: params.currency,
        ...(persona ? { persona } : {}),
      });
    } catch (error: any) {
      this.logger.warn(
        `sendWalletCreditPush failed for user ${userId}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendPaymentProgramNotice(params: {
    userId: string;
    title: string;
    body: string;
    messageType: string;
    entityId: string;
    path: string;
    event: string;
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId) return;
    await this.insertPaymentProgramMessage(params);
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(userId, params.title, params.body, {
        url: params.path,
        event: params.event,
        entityId: params.entityId,
      });
    } catch (error: any) {
      this.logger.warn(
        `sendPaymentProgramNotice failed for ${userId}: ${error?.message ?? error}`
      );
    }
  }

  /**
   * #594 dedicated-agent assignment notice: in-app row (user_messages) plus
   * push, same shape as the payment-programme notices. Push needs push.enabled;
   * the in-app row is always written. Never throws.
   */
  async sendDedicatedAgentNotice(params: {
    userId: string;
    title: string;
    body: string;
    messageType: string;
    /** Assignment notices (PR 3, PR 6). */
    assignmentId?: string;
    /** #594 PR 7 posting notices hang off the posting instead (entity_type dedicated_agent_posting). */
    postingId?: string;
    path: string;
    event: string;
    persona: 'agent' | 'business';
    locationId: string;
  }): Promise<boolean> {
    // Returns whether the in-app row was written (QA #608 N2: the slot reminder
    // unclaims its send when it wasn't). Never throws.
    const userId = params.userId?.trim();
    if (!userId) return false;
    let inApp = false;
    const posting = params.postingId?.trim();
    try {
      await this.hasuraSystemService.executeMutation(
        `
          mutation InsertDedicatedAgentNotice($object: user_messages_insert_input!) {
            insert_user_messages_one(object: $object) { id }
          }
        `,
        {
          object: {
            user_id: userId,
            entity_type: posting ? 'dedicated_agent_posting' : 'dedicated_agent_assignment',
            entity_id: posting || params.assignmentId,
            message_type: params.messageType,
            message: params.body,
            message_payload: {
              path: params.path,
              event: params.event,
              persona: params.persona,
              locationId: params.locationId,
            },
          },
        }
      );
      inApp = true;
    } catch (error: any) {
      this.logger.warn(`sendDedicatedAgentNotice in-app failed for ${userId}: ${error?.message ?? error}`);
    }
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return inApp;
    try {
      await this.sendPushNotificationByUserId(userId, params.title, params.body, {
        url: params.path,
        event: params.event,
        persona: params.persona,
        ...(posting ? { postingId: posting } : { assignmentId: params.assignmentId }),
        locationId: params.locationId,
      });
    } catch (error: any) {
      this.logger.warn(`sendDedicatedAgentNotice push failed for ${userId}: ${error?.message ?? error}`);
    }
    return inApp;
  }

  /**
   * #594 PR 5 order-level dedicated notice (auto-assignment to the agent,
   * confirm-the-window reminder to the business): in-app row on the order plus
   * push. Push needs push.enabled; the in-app row is always written. Never throws.
   */
  async sendDedicatedOrderNotice(params: {
    userId: string;
    title: string;
    body: string;
    messageType: string;
    orderId: string;
    event: string;
    persona: 'agent' | 'business';
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId) return;
    const path = `/orders/${params.orderId}`;
    try {
      await this.hasuraSystemService.executeMutation(
        `
          mutation InsertDedicatedOrderNotice($object: user_messages_insert_input!) {
            insert_user_messages_one(object: $object) { id }
          }
        `,
        {
          object: {
            user_id: userId,
            entity_type: 'order',
            entity_id: params.orderId,
            message_type: params.messageType,
            message: params.body,
            message_payload: { path, event: params.event, persona: params.persona, orderId: params.orderId },
          },
        }
      );
    } catch (error: unknown) {
      this.logger.warn(
        `sendDedicatedOrderNotice in-app failed for ${userId}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(userId, params.title, params.body, {
        url: path,
        event: params.event,
        persona: params.persona,
        orderId: params.orderId,
      });
    } catch (error: unknown) {
      this.logger.warn(
        `sendDedicatedOrderNotice push failed for ${userId}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  async notifySuperusersPaymentScheduleDecision(params: {
    assignmentId: string;
    scheduleName: string;
    agentName: string;
    decision: 'accepted' | 'rejected';
    reason?: string | null;
    note?: string | null;
    path: string;
  }): Promise<void> {
    try {
      const recipients = await this.listSuperuserRecipients();
      const verb = params.decision === 'accepted' ? 'accepted' : 'rejected';
      const title = `Payment plan ${verb}`;
      const reasonBit = params.reason ? ` Reason: ${params.reason}.` : '';
      const noteBit = params.note ? ` Note: ${params.note}` : '';
      const body = `${params.agentName} ${verb} “${params.scheduleName}”.${reasonBit}${noteBit}`;
      const safeName = escapeHtmlForEmail(params.agentName);
      const safeSchedule = escapeHtmlForEmail(params.scheduleName);
      const html = `
        <p><strong>${safeName}</strong> ${verb} payment plan <strong>${safeSchedule}</strong>.</p>
        ${params.reason ? `<p>Reason: ${escapeHtmlForEmail(params.reason)}</p>` : ''}
        ${params.note ? `<p>Note: ${escapeHtmlForEmail(params.note)}</p>` : ''}
        <p>Review in admin (<code>${escapeHtmlForEmail(params.path)}</code>).</p>
      `;
      for (const recipient of recipients) {
        if (recipient.email) {
          await this.sendSimpleLifecycleEmail({
            to: recipient.email,
            subject: title,
            html,
          });
        }
        await this.sendPaymentProgramNotice({
          userId: recipient.userId,
          title,
          body,
          messageType: 'PAYMENT_SCHEDULE_DECISION',
          entityId: params.assignmentId,
          path: params.path,
          event: `wallet.schedule_${params.decision}`,
        });
      }
    } catch (error: any) {
      this.logger.error(
        `notifySuperusersPaymentScheduleDecision: ${error?.message ?? String(error)}`
      );
    }
  }

  private async insertPaymentProgramMessage(params: {
    userId: string;
    body: string;
    messageType: string;
    entityId: string;
    path: string;
    event: string;
  }): Promise<void> {
    const mutation = `
      mutation InsertPaymentProgramMessage($object: user_messages_insert_input!) {
        insert_user_messages_one(object: $object) { id }
      }
    `;
    try {
      await this.hasuraSystemService.executeMutation(mutation, {
        object: {
          user_id: params.userId,
          entity_type: 'account',
          entity_id: params.entityId,
          message_type: params.messageType,
          message: params.body,
          message_payload: { path: params.path, event: params.event },
        },
      });
    } catch (error: any) {
      this.logger.warn(`insertPaymentProgramMessage: ${error?.message ?? error}`);
    }
  }

  /** In-app notice and push to the client, once per agent rating. Never throws. */
  async sendAgentRatedClientNotification(params: {
    recipientUserId: string;
    ratingId: string;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId || !params.ratingId) return;

    const { title, body } = buildAgentRatedClientMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
    });
    const payload: Record<string, unknown> = {
      type: 'agent_rated_client',
      url: '/orders/' + params.orderId,
      path: '/orders/' + params.orderId,
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      ratingId: params.ratingId,
      persona: 'client',
    };

    try {
      const inserted = await this.hasuraSystemService.executeMutation<{
        insert_user_messages_one?: { id: string } | null;
      }>(
        `mutation InsertAgentRatedClientNotice($object: user_messages_insert_input!) {
          insert_user_messages_one(
            object: $object
            on_conflict: {
              constraint: user_messages_notice_idempotency_key_key
              update_columns: []
            }
          ) { id }
        }`,
        {
          object: {
            user_id: recipientUserId,
            entity_type: 'order',
            entity_id: params.orderId,
            message_type: 'AGENT_RATED_CLIENT',
            message: title + '\n' + body,
            message_payload: { ...payload, title },
            is_immutable: true,
            notice_idempotency_key: 'agent_rated_client:' + params.ratingId,
          },
        }
      );
      // Only the call that created the in-app notice sends the push.
      if (!inserted?.insert_user_messages_one?.id) return;
    } catch (error: any) {
      this.logger.warn(
        `InsertAgentRatedClientNotice failed for order ${params.orderId}: ${
          error?.message ?? String(error)
        }`
      );
      return;
    }

    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, payload);
    } catch (error: any) {
      this.logger.warn(
        `sendAgentRatedClientNotification push failed for order ${params.orderId}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  /** Push when a client, agent, or item receives a new rating. */
  async sendRatingReceivedPush(params: {
    recipientUserId: string;
    raterUserId: string;
    orderId: string;
    orderNumber: string;
    ratingType: RatingType;
    ratedEntityType: string;
    rating: number;
    raterName?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const recipientUserId = params.recipientUserId?.trim();
    if (!recipientUserId) return;
    if (recipientUserId === params.raterUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const { title, body } = buildRatingReceivedPushMessage({
      ratingType: params.ratingType,
      rating: params.rating,
      orderNumber: params.orderNumber,
      raterName: params.raterName,
      preferredLanguage: params.preferredLanguage,
    });

    const persona = this.personaForRatedEntity(params.ratedEntityType);

    try {
      await this.sendPushNotificationByUserId(recipientUserId, title, body, {
        url: '/my-ratings',
        screen: 'my-ratings',
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        type: 'rating_received',
        ratingType: params.ratingType,
        ratedEntityType: params.ratedEntityType,
        rating: String(params.rating),
        persona,
      });
    } catch (error: any) {
      this.logger.warn(
        `sendRatingReceivedPush failed for order ${params.orderNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  /** Maps the rated entity to the recipient mobile persona shell. */
  private personaForRatedEntity(
    ratedEntityType: string
  ): 'agent' | 'client' | 'business' {
    if (ratedEntityType === 'agent') return 'agent';
    if (ratedEntityType === 'client') return 'client';
    return 'business';
  }

  /** Push prompting the client to rate their agent (on completion) or item(s) (after the delay). */
  async sendRatePromptPush(params: {
    clientUserId: string;
    orderId: string;
    orderNumber: string;
    kind: RatePromptKind;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const clientUserId = params.clientUserId?.trim();
    if (!clientUserId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;

    const { title, body } = buildRatePromptPushMessage({
      kind: params.kind,
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
    });
    const rateTarget = params.kind === 'rate_agent' ? 'agent' : 'item';

    try {
      await this.sendPushNotificationByUserId(clientUserId, title, body, {
        url: `/orders/${params.orderId}?rate=${rateTarget}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        type: params.kind,
        event: params.kind,
        persona: 'client',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendRatePromptPush (${params.kind}) failed for order ${params.orderNumber}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async sendFirstOrderCompletedEmail(
    payload: FirstOrderCompletedEmailPayload
  ): Promise<void> {
    const locale = normalizeLanguage(payload.preferredLanguage);
    const name =
      payload.clientName?.trim() ||
      (locale === 'fr' ? 'votre compte' : 'there');

    await this.sendEmail({
      to: payload.to,
      templateKey: this.mapKeyForLanguage(
        'client_first_order_completed',
        locale
      ),
      variables: {
        recipientName: name,
        discountCode: payload.discountCode,
        orderUrl: payload.orderUrl,
        referralDiscountPct: 5,
        ownRewardPct: 5,
      },
    });
  }

  async sendReferralRewardEmail(payload: ReferralRewardEmailPayload): Promise<void> {
    const locale = normalizeLanguage(payload.preferredLanguage);
    const name =
      payload.clientName?.trim() ||
      (locale === 'fr' ? 'votre compte' : 'there');

    await this.sendEmail({
      to: payload.to,
      templateKey: this.mapKeyForLanguage('client_referral_reward', locale),
      variables: {
        recipientName: name,
        discountCode: payload.discountCode,
        ownRewardPct: 5,
        actionUrl: this.appWebUrl('/accounts'),
        currentYear: new Date().getFullYear(),
      },
    });
  }

  async sendAgentBusinessReferredEmail(
    payload: AgentBusinessReferredEmailPayload
  ): Promise<void> {
    if (!payload.to?.trim()) {
      this.logger.warn('Skipping agent business referred email — no recipient');
      return;
    }

    const locale = normalizeLanguage(payload.preferredLanguage);
    const name =
      payload.recipientName?.trim() ||
      (locale === 'fr' ? 'Agent' : 'there');
    const variables = {
      recipientName: name,
      businessName: payload.businessName,
      businessOwnerName: payload.businessOwnerName,
      activationStepsHtml: buildActivationStepsHtml(
        payload.paymentRail,
        locale
      ),
      dashboardUrl: payload.dashboardUrl,
    };
    const templateKey = this.mapKeyForLanguage('agent_business_referred', locale);
    if (this.resendTemplateIds[templateKey]?.trim()) {
      await this.sendEmail({
        to: payload.to,
        templateKey,
        variables,
      });
      return;
    }

    await this.sendAgentBusinessReferredHtmlFallback(
      payload.to,
      locale,
      variables
    );
  }

  private async sendAgentBusinessReferredHtmlFallback(
    to: string,
    locale: EmailLocale,
    variables: Record<string, string>
  ): Promise<void> {
    this.initializeResend();
    if (!this.resendClient) {
      this.logger.warn('Resend not configured, skipping agent business referred email');
      return;
    }
    const relativePath =
      locale === 'fr'
        ? 'fr/agent_business_referred.html'
        : 'en/agent_business_referred.html';
    const html = this.renderNotificationHtmlTemplate(relativePath, variables);
    const subject =
      locale === 'fr'
        ? 'Nouveau commerce parrainé — Rendasua'
        : 'New business referral — Rendasua';
    const { error } = await this.resendClient.emails.send({
      from: this.fromEmail,
      to: [to],
      subject,
      html,
    });
    if (error) {
      throw new Error(JSON.stringify(error));
    }
    this.logger.log(`Agent business referred email sent to ${maskEmailForLog(to)} (HTML fallback)`);
  }

  private renderNotificationHtmlTemplate(
    relativePath: string,
    variables: Record<string, string>
  ): string {
    const file = join(__dirname, 'templates', relativePath);
    let html = readFileSync(file, 'utf8');
    const trustedKeys = ['activationStepsHtml'];
    for (const key of trustedKeys) {
      const value = variables[key];
      if (value !== undefined) {
        html = html.replaceAll(`{{{${key}}}}`, value);
      }
    }
    for (const [key, value] of Object.entries(variables)) {
      if (trustedKeys.includes(key)) {
        continue;
      }
      html = html.replaceAll(`{{{${key}}}}`, escapeHtmlForEmail(value));
    }
    return html;
  }

  async sendClientOrderPaymentFailedEmail(
    payload: ClientOrderPaymentFailedEmailPayload
  ): Promise<void> {
    const locale = normalizeLanguage(payload.preferredLanguage);
    const name =
      payload.clientName?.trim() || (locale === 'fr' ? 'votre compte' : 'there');

    await this.sendEmail({
      to: payload.to,
      templateKey: this.mapKeyForLanguage('client_order_payment_failed', locale),
      variables: {
        recipientName: name,
        orderNumber: payload.orderNumber,
        orderUrl: payload.orderUrl,
        failureMessage: payload.failureMessage,
        currentYear: new Date().getFullYear(),
      },
    });
  }

  async sendAgentOrderPaymentFailedEmail(
    payload: AgentOrderPaymentFailedEmailPayload
  ): Promise<void> {
    const locale = normalizeLanguage(payload.preferredLanguage);
    const name =
      payload.agentName?.trim() || (locale === 'fr' ? 'votre compte' : 'there');

    await this.sendEmail({
      to: payload.to,
      templateKey: this.mapKeyForLanguage('agent_order_payment_failed', locale),
      variables: {
        recipientName: name,
        orderNumber: payload.orderNumber,
        orderUrl: payload.orderUrl,
        failureMessage: payload.failureMessage,
        currentYear: new Date().getFullYear(),
      },
    });
  }

  /**
   * Expo + web push when an order payment fails (in addition to email/SMS).
   */
  async sendOrderPaymentFailedPush(params: {
    userId: string | undefined | null;
    orderId: string;
    orderNumber: string;
    failureMessage: string;
  }): Promise<void> {
    const uid = params.userId?.trim();
    if (!uid) return;
    try {
      const r = (params.failureMessage || 'Payment failed').trim();
      const snip = r.length > 100 ? `${r.slice(0, 97)}...` : r;
      const links = this.deepLinkService.order(params.orderId);
      const pushEnabled =
        !!this.configService.get<Configuration['push']>('push')?.enabled;
      void this.orchestrator.notify({
        type: 'order.payment_failed',
        category: 'actionable',
        recipientUserId: uid,
        preferenceCategory: 'order_updates',
        allowSmsFallback: true,
        entityType: 'order',
        entityId: params.orderId,
        channels: {
          ...(pushEnabled
            ? {
                push: {
                  title: 'Payment failed',
                  body: `Order ${params.orderNumber}: ${snip}`,
                  data: {
                    url: links.path,
                    orderId: params.orderId,
                    orderNumber: params.orderNumber,
                    event: 'payment_failed',
                  },
                },
              }
            : {}),
          whatsapp: {
            templateKey: 'payment_failed',
            ctaUrl: links.universal,
            variables: { orderNumber: params.orderNumber },
          },
        },
      });
    } catch (error: any) {
      this.logger.warn(
        `sendOrderPaymentFailedPush failed: ${error?.message ?? String(error)}`
      );
    }
  }

  /**
   * #545: a MoMo payment arrived for an order that was already paid or cancelled.
   * The amount was credited to the client's Rendasua wallet; tell them where it went.
   */
  async sendDuplicatePaymentCreditedPush(params: {
    userId: string | undefined | null;
    orderId: string;
    orderNumber: string;
    amount: number;
    currency: string;
    reason: 'duplicate' | 'order_cancelled';
  }): Promise<void> {
    const uid = params.userId?.trim();
    if (!uid) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      const amount = `${Number(params.amount).toLocaleString('en-US')} ${params.currency}`;
      const body =
        params.reason === 'order_cancelled'
          ? `Order ${params.orderNumber} was already cancelled. Your ${amount} payment was added to your Rendasua wallet.`
          : `Order ${params.orderNumber} was already paid. Your extra ${amount} payment was added to your Rendasua wallet.`;
      const links = this.deepLinkService.order(params.orderId);
      await this.sendPushNotificationByUserId(uid, 'Payment added to your wallet', body, {
        url: links.path,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        event: 'duplicate_payment_credited',
      });
    } catch (error: any) {
      this.logger.warn(
        `sendDuplicatePaymentCreditedPush failed: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendRentalPeriodEndedEmails(
    payload: RentalPeriodEndedEmailPayload
  ): Promise<void> {
    try {
      const vars = {
        bookingId: payload.bookingId,
        rentalItemName: payload.rentalItemName,
        endAt: payload.endAt,
      };
      const [cu, bu] = await Promise.all([
        this.getUserRowForEmail(payload.clientUserId),
        this.getUserRowForEmail(payload.businessUserId),
      ]);
      if (cu?.email && bu?.email) {
        const clientLocale = normalizeLanguage(cu.preferred_language);
        const businessLocale = normalizeLanguage(bu.preferred_language);
        await this.sendEmail({
          to: bu.email,
          templateKey: this.mapKeyForLanguage(
            'business_rental_period_ended',
            businessLocale
          ),
          variables: {
            ...vars,
            actionUrl: this.appWebUrl('/business/rentals/requests'),
            currentYear: new Date().getFullYear(),
          },
        });
        await this.sendEmail({
          to: cu.email,
          templateKey: this.mapKeyForLanguage(
            'client_rental_period_ended',
            clientLocale
          ),
          variables: {
            ...vars,
            actionUrl: this.appWebUrl('/rentals/bookings/' + payload.bookingId),
            currentYear: new Date().getFullYear(),
          },
        });
      } else {
        this.logger.warn('Rental period ended email skipped: missing email');
      }
      await this.sendRentalPeriodEndedPush(payload, cu?.preferred_language, bu?.preferred_language);
    } catch (error: any) {
      this.logger.error(
        `sendRentalPeriodEndedEmails: ${error?.message ?? String(error)}`
      );
    }
  }

  private async sendRentalPeriodEndedPush(
    payload: RentalPeriodEndedEmailPayload,
    clientLang?: string | null,
    businessLang?: string | null
  ): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const data = {
      type: 'rental_period_ended',
      rentalBookingId: payload.bookingId,
      url: `/rentals/bookings/${payload.bookingId}`,
    };
    const clientMsg = buildRentalPeriodEndedPush({
      rentalItemName: payload.rentalItemName,
      forBusiness: false,
      preferredLanguage: clientLang,
      graceEnd: formatRentalNoticeDue(payload.graceEndsAt, payload.timeZone, clientLang) || null,
      lateFees: payload.lateFees === true,
    });
    const businessMsg = buildRentalPeriodEndedPush({
      rentalItemName: payload.rentalItemName,
      forBusiness: true,
      preferredLanguage: businessLang,
    });
    await Promise.all([
      this.sendPushNotificationByUserId(
        payload.clientUserId,
        clientMsg.title,
        clientMsg.body,
        data
      ),
      this.sendPushNotificationByUserId(
        payload.businessUserId,
        businessMsg.title,
        businessMsg.body,
        data
      ),
    ]);
  }

  async sendRentalListingApprovedEmail(
    payload: RentalListingModerationEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.businessUserId);
      if (!u?.email) {
        this.logger.warn(
          'Rental listing approved email skipped: missing recipient email'
        );
        return;
      }
      const locale = normalizeLanguage(u.preferred_language);
      await this.sendEmail({
        to: u.email,
        templateKey: this.mapKeyForLanguage(
          'business_rental_listing_approved',
          locale
        ),
        variables: {
          listingId: payload.listingId,
          rentalItemName: payload.rentalItemName,
          actionUrl: this.appWebUrl('/business/rentals/catalog'),
          currentYear: new Date().getFullYear(),
        },
      });
    } catch (error: any) {
      this.logger.error(
        `sendRentalListingApprovedEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendRentalListingRejectedEmail(
    payload: RentalListingRejectedEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.businessUserId);
      if (!u?.email) {
        this.logger.warn(
          'Rental listing rejected email skipped: missing recipient email'
        );
        return;
      }
      const locale = normalizeLanguage(u.preferred_language);
      await this.sendEmail({
        to: u.email,
        templateKey: this.mapKeyForLanguage(
          'business_rental_listing_rejected',
          locale
        ),
        variables: {
          listingId: payload.listingId,
          rentalItemName: payload.rentalItemName,
          rejectionReason: payload.rejectionReason,
          actionUrl: this.appWebUrl('/business/rentals/catalog'),
          currentYear: new Date().getFullYear(),
        },
      });
    } catch (error: any) {
      this.logger.error(
        `sendRentalListingRejectedEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendRentalListingAiProposalEmail(
    payload: RentalListingAiProposalEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.businessUserId);
      if (!u?.email) {
        this.logger.warn(
          'Rental listing AI proposal email skipped: missing recipient email'
        );
        return;
      }
      const locale = normalizeLanguage(u.preferred_language);
      await this.sendEmail({
        to: u.email,
        templateKey: this.mapKeyForLanguage(
          'business_rental_listing_ai_proposal',
          locale
        ),
        variables: {
          listingId: payload.listingId,
          rentalItemName: payload.rentalItemName,
          proposalSummary: payload.proposalSummary,
          actionUrl: this.appWebUrl('/business/rentals/catalog'),
          currentYear: new Date().getFullYear(),
        },
      });
    } catch (error: any) {
      this.logger.error(
        `sendRentalListingAiProposalEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendSaleItemApprovedEmail(
    payload: SaleItemModerationEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.businessUserId);
      if (!u?.email) {
        this.logger.warn(
          'Sale item approved email skipped: missing recipient email'
        );
        return;
      }
      const locale = normalizeLanguage(u.preferred_language);
      await this.sendEmail({
        to: u.email,
        templateKey: this.mapKeyForLanguage(
          'business_sale_item_approved',
          locale
        ),
        variables: {
          itemId: payload.itemId,
          itemName: payload.itemName,
          actionUrl: this.appWebUrl('/business/items'),
          currentYear: new Date().getFullYear(),
        },
      });
    } catch (error: any) {
      this.logger.error(
        `sendSaleItemApprovedEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  /**
   * Rejected-item appeals (B7): in-app row on the item, push (push.enabled) and
   * email (EN/FR template; skipped with a warning until the Resend id is synced).
   * Copy is built by the caller per recipient language. Never throws.
   */
  async sendItemAppealNotice(params: {
    userId: string;
    itemId: string;
    appealId: string;
    messageType: 'item_appeal_received' | 'item_appeal_decided';
    title: string;
    body: string;
    path: string;
    event: string;
    emailTemplateKey: 'business_item_appeal_received' | 'business_item_appeal_decided';
    emailVariables: Record<string, string | number | boolean | null | undefined>;
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId) return;
    try {
      await this.hasuraSystemService.executeMutation(
        `
          mutation InsertItemAppealNotice($object: user_messages_insert_input!) {
            insert_user_messages_one(object: $object) { id }
          }
        `,
        {
          object: {
            user_id: userId,
            entity_type: 'sale_item',
            entity_id: params.itemId,
            message_type: params.messageType,
            message: params.body,
            message_payload: { path: params.path, event: params.event, appealId: params.appealId },
          },
        }
      );
    } catch (error: any) {
      this.logger.warn(`sendItemAppealNotice in-app failed: ${error?.message ?? error}`);
    }
    if (this.configService.get<Configuration['push']>('push')?.enabled) {
      try {
        await this.sendPushNotificationByUserId(userId, params.title, params.body, {
          url: params.path,
          event: params.event,
          persona: 'business',
          itemId: params.itemId,
          appealId: params.appealId,
        });
      } catch (error: any) {
        this.logger.warn(`sendItemAppealNotice push failed: ${error?.message ?? error}`);
      }
    }
    try {
      const u = await this.getUserRowForEmail(userId);
      if (!u?.email) return;
      await this.sendEmail({
        to: u.email,
        templateKey: this.mapKeyForLanguage(params.emailTemplateKey, normalizeLanguage(u.preferred_language)),
        variables: {
          ...params.emailVariables,
          actionUrl: this.appWebUrl(params.path || '/business/items'),
          currentYear: new Date().getFullYear(),
        },
      });
    } catch (error: any) {
      this.logger.warn(`sendItemAppealNotice email failed: ${error?.message ?? error}`);
    }
  }

  async sendSaleItemRejectedEmail(
    payload: SaleItemRejectedEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.businessUserId);
      if (!u?.email) {
        this.logger.warn(
          'Sale item rejected email skipped: missing recipient email'
        );
        return;
      }
      const locale = normalizeLanguage(u.preferred_language);
      await this.sendEmail({
        to: u.email,
        templateKey: this.mapKeyForLanguage(
          'business_sale_item_rejected',
          locale
        ),
        variables: {
          itemId: payload.itemId,
          itemName: payload.itemName,
          rejectionReason: payload.rejectionReason,
          actionUrl: this.appWebUrl('/business/items'),
          currentYear: new Date().getFullYear(),
        },
      });
    } catch (error: any) {
      this.logger.error(
        `sendSaleItemRejectedEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendSaleItemAiProposalEmail(
    payload: SaleItemAiProposalEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.businessUserId);
      if (!u?.email) {
        this.logger.warn(
          'Sale item AI proposal email skipped: missing recipient email'
        );
        return;
      }
      const locale = normalizeLanguage(u.preferred_language);
      await this.sendEmail({
        to: u.email,
        templateKey: this.mapKeyForLanguage(
          'business_sale_item_ai_proposal',
          locale
        ),
        variables: {
          itemId: payload.itemId,
          itemName: payload.itemName,
          proposalSummary: payload.proposalSummary,
          actionUrl: this.appWebUrl('/business/review/' + payload.itemId),
          currentYear: new Date().getFullYear(),
        },
      });
    } catch (error: any) {
      this.logger.error(
        `sendSaleItemAiProposalEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendBusinessRentalBookingRequestEmail(
    payload: BusinessRentalBookingRequestEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.businessUserId);
      if (u?.email) {
        const locale = normalizeLanguage(u.preferred_language);
        await this.sendEmail({
          to: u.email,
          templateKey: this.mapKeyForLanguage(
            'business_rental_booking_request',
            locale
          ),
          variables: {
            requestId: payload.requestId,
            listingId: payload.listingId,
            rentalItemName: payload.rentalItemName,
            locationName: payload.locationName,
            requestedStartAt: payload.requestedStartAt,
            requestedEndAt: payload.requestedEndAt,
            clientName: payload.clientName,
            actionUrl: this.appWebUrl('/business/rentals/requests'),
            currentYear: new Date().getFullYear(),
          },
        });
      } else {
        this.logger.warn(
          'Rental booking request email skipped: missing business email'
        );
      }
      {
        const msg = buildRentalBookingRequestPush({
          rentalItemName: payload.rentalItemName,
          preferredLanguage: u?.preferred_language,
        });
        const links = this.deepLinkService.rentalRequest(payload.requestId);
        const pushEnabled =
          !!this.configService.get<Configuration['push']>('push')?.enabled;
        await this.orchestrator.notify({
          type: 'rental.request',
          category: 'actionable',
          recipientUserId: payload.businessUserId,
          locale: normalizeLanguage(u?.preferred_language),
          preferenceCategory: 'order_updates',
          entityType: 'rental_request',
          entityId: payload.requestId,
          channels: {
            ...(pushEnabled
              ? {
                  push: {
                    title: msg.title,
                    body: msg.body,
                    data: {
                      type: 'rental_request_new',
                      rentalRequestId: payload.requestId,
                      url: links.path,
                    },
                  },
                }
              : {}),
            whatsapp: {
              templateKey: 'rental_request_business',
              ctaUrl: links.universal,
              variables: {
                itemName: payload.rentalItemName,
                dates: `${payload.requestedStartAt} – ${payload.requestedEndAt}`,
              },
            },
          },
        });
      }
    } catch (error: any) {
      this.logger.error(
        `sendBusinessRentalBookingRequestEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  /** In-app message and push when the accepted rental price differs from the quote. Never throws. */
  async sendClientRentalPriceChanged(payload: {
    clientUserId: string;
    requestId: string;
    rentalItemName: string;
    quoted: number;
    accepted: number;
  }): Promise<void> {
    try {
      const user = await this.getUserRowForEmail(payload.clientUserId);
      const locale = user?.preferred_language === 'fr' ? 'fr' : 'en';
      const copy = priceChangeCopy(locale, payload.rentalItemName, payload.quoted, payload.accepted);
      const path = `/rentals/requests/${payload.requestId}`;
      await this.insertRentalPriceChangedMessage(payload.clientUserId, payload.requestId, copy.inApp, path);
      await this.pushRentalPriceChanged(payload.clientUserId, payload.requestId, copy, path);
    } catch (error: any) {
      this.logger.error(`sendClientRentalPriceChanged: ${error?.message ?? String(error)}`);
    }
  }

  private async insertRentalPriceChangedMessage(userId: string, requestId: string, body: string, path: string) {
    await this.hasuraSystemService.executeMutation(
      `mutation InsertRentalPriceChanged($object: user_messages_insert_input!) {
        insert_user_messages_one(object: $object) { id }
      }`,
      {
        object: {
          user_id: userId,
          entity_type: 'rental_request',
          entity_id: requestId,
          message_type: 'RENTAL_PRICE_CHANGED',
          message: body,
          message_payload: { requestId, path },
        },
      }
    );
  }

  private async pushRentalPriceChanged(
    userId: string,
    requestId: string,
    copy: { pushTitle: string; pushBody: string },
    path: string
  ) {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    await this.pushRentalRequestUpdated(userId, requestId, { title: copy.pushTitle, body: copy.pushBody }, path);
  }

  /** Push plus an in-app row. Never throws. WhatsApp stays on the original request template. */
  async sendBusinessRentalRequestUpdated(payload: {
    businessUserId: string;
    requestId: string;
    rentalItemName: string;
    clientName: string;
  }): Promise<void> {
    try {
      await this.writeRentalRequestUpdatedNotice(payload);
    } catch (error: any) {
      this.logger.error(
        `sendBusinessRentalRequestUpdated: ${error?.message ?? String(error)}`
      );
    }
  }

  private async writeRentalRequestUpdatedNotice(payload: {
    businessUserId: string;
    requestId: string;
    rentalItemName: string;
    clientName: string;
  }): Promise<void> {
    const user = await this.getUserRowForEmail(payload.businessUserId);
    const msg = buildRentalRequestUpdatedPush({
      rentalItemName: payload.rentalItemName,
      clientName: payload.clientName,
      preferredLanguage: user?.preferred_language,
    });
    const links = this.deepLinkService.rentalRequest(payload.requestId);
    await this.insertRentalRequestUpdatedMessage(payload.businessUserId, payload.requestId, msg.body, links.path);
    await this.pushRentalRequestUpdated(payload.businessUserId, payload.requestId, msg, links.path);
  }

  private async insertRentalRequestUpdatedMessage(
    userId: string,
    requestId: string,
    body: string,
    path: string
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation InsertRentalRequestUpdated($object: user_messages_insert_input!) {
        insert_user_messages_one(object: $object) { id }
      }`,
      {
        object: {
          user_id: userId,
          entity_type: 'rental_request',
          entity_id: requestId,
          message_type: 'RENTAL_REQUEST_UPDATED',
          message: body,
          message_payload: { requestId, path },
        },
      }
    );
  }

  private async pushRentalRequestUpdated(
    userId: string,
    requestId: string,
    msg: { title: string; body: string },
    path: string
  ): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    await this.sendPushNotificationByUserId(userId, msg.title, msg.body, {
      type: 'rental_request_updated',
      rentalRequestId: requestId,
      url: path,
    });
  }

  /** In-app row plus push. WhatsApp is left for a later template. Never throws. */
  async sendRentalAvailabilityNotice(params: {
    userId: string;
    listingId: string;
    title: string;
    body: string;
  }): Promise<boolean> {
    const userId = params.userId?.trim();
    if (!userId) return false;
    const inApp = await this.insertRentalAvailabilityMessage(userId, params);
    await this.pushRentalAvailability(userId, params);
    return inApp;
  }

  private async insertRentalAvailabilityMessage(
    userId: string,
    params: { listingId: string; body: string }
  ): Promise<boolean> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation InsertRentalAvailable($object: user_messages_insert_input!) {
          insert_user_messages_one(object: $object) { id }
        }`,
        {
          object: {
            user_id: userId,
            entity_type: 'rental_availability_alert',
            entity_id: params.listingId,
            message_type: 'RENTAL_AVAILABLE',
            message: params.body,
            message_payload: { listingId: params.listingId, path: `rentals/listings/${params.listingId}` },
          },
        }
      );
      return true;
    } catch (error: any) {
      this.logger.warn(`rental availability in-app failed: ${error?.message ?? error}`);
      return false;
    }
  }

  private async pushRentalAvailability(
    userId: string,
    params: { listingId: string; title: string; body: string }
  ): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      const links = this.deepLinkService.rentalListing(params.listingId);
      await this.sendPushNotificationByUserId(userId, params.title, params.body, {
        type: 'rental_availability',
        listingId: params.listingId,
        url: links.path.replace(/^\//, ''),
      });
    } catch (error: any) {
      this.logger.warn(`rental availability push failed: ${error?.message ?? error}`);
    }
  }

  async sendBusinessProductInterestNotification(
    payload: BusinessProductInterestNotificationPayload
  ): Promise<void> {
    try {
      await this.notifyProductInterestChannels(payload);
    } catch (error: any) {
      this.logger.error(
        `sendBusinessProductInterestNotification: ${error?.message ?? String(error)}`
      );
    }
  }

  private async notifyProductInterestChannels(
    payload: BusinessProductInterestNotificationPayload
  ): Promise<void> {
    const u = await this.getUserRowForEmail(payload.businessUserId);
    const contact =
      [payload.clientPhone, payload.clientEmail].filter(Boolean).join(' · ') ||
      'see app';
    const partner = payload.source === 'public_export_catalog';
    const partnerLabel = partner
      ? productInterestPartnerLabel(
          normalizeLanguage(u?.preferred_language) === 'fr',
          payload.viewerCountryCode
        )
      : '';
    const rawNote = (payload.clientNote || '').trim() || '—';
    const note = partner ? `${partnerLabel} ${rawNote}` : rawNote;
    if (u?.email) {
      const locale = normalizeLanguage(u.preferred_language);
      const links = this.deepLinkService.productInterest();
      await this.sendEmail({
        to: u.email,
        templateKey: this.mapKeyForLanguage(
          'business_product_interest',
          locale
        ),
        variables: {
          requestId: payload.requestId,
          itemName: payload.itemName,
          locationName: payload.locationName,
          clientName: payload.clientName,
          clientContact: contact,
          clientNote: note,
          dashboardUrl: links.universal,
        },
      });
    }
    const fr = normalizeLanguage(u?.preferred_language) === 'fr';
    const links = this.deepLinkService.productInterest();
    const pushEnabled =
      !!this.configService.get<Configuration['push']>('push')?.enabled;
    await this.orchestrator.notify({
      type: 'product.interest',
      category: 'actionable',
      recipientUserId: payload.businessUserId,
      locale: normalizeLanguage(u?.preferred_language),
      preferenceCategory: 'order_updates',
      entityType: 'product_interest_request',
      entityId: payload.requestId,
      channels: {
        ...(pushEnabled
          ? {
              push: {
                title: partner
                  ? fr
                    ? 'Nouvelle demande partenaire'
                    : 'New partner inquiry'
                  : fr
                    ? 'Nouveau manifeste d’intérêt'
                    : 'New product interest',
                body: fr
                  ? `${payload.clientName} s’intéresse à ${payload.itemName}.`
                  : `${payload.clientName} is interested in ${payload.itemName}.`,
                data: {
                  type: 'product_interest_new',
                  productInterestRequestId: payload.requestId,
                  url: links.path,
                },
              },
            }
          : {}),
        // No Meta WhatsApp template yet for product interest — avoid rental_request
        // copy/CTA until a dedicated template is approved.
      },
    });
    await this.insertProductInterestUserMessage(payload, contact, note);
  }

  private async insertProductInterestUserMessage(
    payload: BusinessProductInterestNotificationPayload,
    contact: string,
    note: string
  ): Promise<void> {
    const mutation = `
      mutation InsertProductInterestMessage($object: user_messages_insert_input!) {
        insert_user_messages_one(object: $object) { id }
      }
    `;
    try {
      await this.hasuraSystemService.executeMutation(mutation, {
        object: {
          user_id: payload.businessUserId,
          entity_type: 'product_interest_request',
          entity_id: payload.requestId,
          message_type: 'PRODUCT_INTEREST',
          message: `${payload.clientName} is interested in ${payload.itemName}. Contact: ${contact}. Note: ${note}`,
          message_payload: {
            itemName: payload.itemName,
            locationName: payload.locationName,
            clientName: payload.clientName,
            clientEmail: payload.clientEmail,
            clientPhone: payload.clientPhone,
            clientNote: payload.clientNote,
            inventoryId: payload.inventoryId,
          },
        },
      });
    } catch (error: any) {
      this.logger.warn(
        `insertProductInterestUserMessage: ${error?.message ?? error}`
      );
    }
  }

  async sendClientRentalRequestAcceptedEmail(
    payload: ClientRentalRequestAcceptedEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.clientUserId);
      if (u?.email) {
        const locale = normalizeLanguage(u.preferred_language);
        await this.sendEmail({
          to: u.email,
          templateKey: this.mapKeyForLanguage(
            'client_rental_request_accepted',
            locale
          ),
          variables: {
            requestId: payload.requestId,
            rentalItemName: payload.rentalItemName,
            businessName: payload.businessName,
            bookingNumber: payload.bookingNumber,
            contractExpiresAt: payload.contractExpiresAt,
            requestedStartAt: payload.requestedStartAt,
            requestedEndAt: payload.requestedEndAt,
            actionUrl: this.appWebUrl('/rentals/requests'),
            currentYear: new Date().getFullYear(),
          },
        });
      } else {
        this.logger.warn(
          'Rental request accepted email skipped: missing client email'
        );
      }
      if (this.configService.get<Configuration['push']>('push')?.enabled) {
        const msg = buildRentalRequestAcceptedPush({
          rentalItemName: payload.rentalItemName,
          preferredLanguage: u?.preferred_language,
        });
        await this.sendPushNotificationByUserId(
          payload.clientUserId,
          msg.title,
          msg.body,
          {
            type: 'rental_request_accepted',
            rentalRequestId: payload.requestId,
            url: `/rentals/requests`,
          }
        );
      }
    } catch (error: any) {
      this.logger.error(
        `sendClientRentalRequestAcceptedEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  async failedNoResponseRecipients(
    payload: {
      id: string;
      window: 'sla' | 'start';
      clientUserId: string | null;
      businessUserId: string | null;
      itemName: string;
      businessName: string;
      renterName: string;
      listingId: string;
    },
    only?: Array<'renter' | 'business'>
  ): Promise<Array<'renter' | 'business'>> {
    const targets = only?.length ? only : (['renter', 'business'] as Array<'renter' | 'business'>);
    return failedDeliveries(targets, (target) => this.deliverNoResponseTo(target, payload));
  }

  /** In-app row, push, and email. 24h copy, not the “not available” decline. */
  async sendRentalRequestNoResponse(payload: {
    id: string;
    window: 'sla' | 'start';
    clientUserId: string | null;
    businessUserId: string | null;
    itemName: string;
    businessName: string;
    renterName: string;
    listingId: string;
  }): Promise<void> {
    const failed = await this.failedNoResponseRecipients(payload);
    if (!failed.length) return;
    const error = new Error(`NO_RESPONSE_PARTIAL:${failed.join(',')}`);
    this.logger.error(`sendRentalRequestNoResponse: ${error.message}`);
    throw error;
  }

  private deliverNoResponseTo(
    target: 'renter' | 'business',
    payload: {
      id: string;
      window: 'sla' | 'start';
      clientUserId: string | null;
      businessUserId: string | null;
      itemName: string;
      businessName: string;
      renterName: string;
      listingId: string;
    }
  ): Promise<void> {
    if (target === 'renter') return this.deliverRenterNoResponse(payload);
    return this.deliverBusinessRequestExpired(payload);
  }

  private async deliverRenterNoResponse(payload: {
    id: string;
    window: 'sla' | 'start';
    clientUserId: string | null;
    businessName: string;
    listingId: string;
  }): Promise<void> {
    const userId = payload.clientUserId?.trim();
    if (!userId) return;
    const user = await this.getUserRowForEmail(userId);
    const msg = buildRentalRequestNoResponsePush({
      businessName: payload.businessName,
      window: payload.window,
      preferredLanguage: user?.preferred_language,
    });
    const listingPath = `/rentals/${payload.listingId}`;
    await this.insertNoResponseMessage(userId, payload.id, 'RENTAL_REQUEST_NO_RESPONSE', msg.body, {
      path: listingPath,
      actions: [
        { id: 'view_listing', label: msg.viewListing, path: listingPath },
        { id: 'browse_rentals', label: msg.browseRentals, path: '/rentals' },
      ],
    });
    await this.pushNoResponse(userId, msg.title, msg.body, {
      type: 'rental_request_no_response',
      rentalRequestId: payload.id,
      url: listingPath,
    });
    await this.emailNoResponse(user?.email ?? null, msg.title, msg.body);
  }

  private async deliverBusinessRequestExpired(payload: {
    id: string;
    window: 'sla' | 'start';
    businessUserId: string | null;
    itemName: string;
    renterName: string;
  }): Promise<void> {
    const userId = payload.businessUserId?.trim();
    if (!userId) return;
    const user = await this.getUserRowForEmail(userId);
    const msg = buildBusinessRentalRequestExpiredPush({
      window: payload.window,
      preferredLanguage: user?.preferred_language,
    });
    const path = '/business/rentals/requests';
    const detail = [payload.itemName, payload.renterName].filter(Boolean).join(' · ');
    await this.insertNoResponseMessage(userId, payload.id, 'RENTAL_REQUEST_EXPIRED', msg.body, {
      path,
      itemName: payload.itemName,
      detail,
    });
    await this.pushNoResponse(userId, msg.title, msg.body, {
      type: 'rental_request_expired',
      rentalRequestId: payload.id,
      url: path,
    });
  }

  private async insertNoResponseMessage(
    userId: string,
    requestId: string,
    messageType: string,
    body: string,
    messagePayload: Record<string, unknown>
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation InsertRentalNoResponse($object: user_messages_insert_input!) {
        insert_user_messages_one(object: $object) { id }
      }`,
      {
        object: {
          user_id: userId,
          entity_type: 'rental_request',
          entity_id: requestId,
          message_type: messageType,
          message: body,
          message_payload: { requestId, ...messagePayload },
        },
      }
    );
  }

  private async pushNoResponse(
    userId: string,
    title: string,
    body: string,
    data: Record<string, string>
  ): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    await this.sendPushNotificationByUserId(userId, title, body, data);
  }

  private async emailNoResponse(email: string | null, subject: string, body: string): Promise<void> {
    if (!email) return;
    await this.sendSimpleLifecycleEmail({
      to: email,
      subject,
      html: `<p>${escapeHtmlForEmail(body)}</p>`,
    });
  }

  async sendClientRentalRequestRejectedEmail(
    payload: ClientRentalRequestRejectedEmailPayload
  ): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(payload.clientUserId);
      if (u?.email) {
        const locale = normalizeLanguage(u.preferred_language);
        const reasonHtml = clientRentalRejectionReasonHtml(
          payload.unavailableReasonCode,
          payload.businessResponseNote,
          locale
        );
        await this.sendEmail({
          to: u.email,
          templateKey: this.mapKeyForLanguage(
            'client_rental_request_rejected',
            locale
          ),
          variables: {
            requestId: payload.requestId,
            rentalItemName: payload.rentalItemName,
            businessName: payload.businessName,
            reasonHtml,
            actionUrl: this.appWebUrl('/rentals'),
            currentYear: new Date().getFullYear(),
          },
        });
      } else {
        this.logger.warn(
          'Rental request rejected email skipped: missing client email'
        );
      }
      if (this.configService.get<Configuration['push']>('push')?.enabled) {
        const msg = buildRentalRequestRejectedPush({
          rentalItemName: payload.rentalItemName,
          preferredLanguage: u?.preferred_language,
        });
        await this.sendPushNotificationByUserId(
          payload.clientUserId,
          msg.title,
          msg.body,
          {
            type: 'rental_request_rejected',
            rentalRequestId: payload.requestId,
            url: `/rentals/requests`,
          }
        );
      }
    } catch (error: any) {
      this.logger.error(
        `sendClientRentalRequestRejectedEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  /** In-app row, push, and email. The body is the fixed neutral sentence. Never throws. */
  async sendBusinessRentalNotReceived(payload: {
    businessUserId: string;
    bookingId: string;
  }): Promise<void> {
    const userId = payload.businessUserId?.trim();
    if (!userId) return;
    try {
      await this.deliverBusinessNotReceived(userId, payload.bookingId);
    } catch (error: any) {
      this.logger.error(`sendBusinessRentalNotReceived: ${error?.message ?? error}`);
    }
  }

  /** In-app row and push. Neutral copy. Does not email. Never throws. */
  async sendBusinessRenterReturned(payload: {
    businessUserId: string;
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
    early?: RenterReturnedEarly;
  }): Promise<void> {
    const userId = payload.businessUserId?.trim();
    if (!userId) return;
    try {
      await this.deliverRenterReturned(userId, payload);
    } catch (error: any) {
      this.logger.error(`sendBusinessRenterReturned: ${error?.message ?? error}`);
    }
  }

  /** Email the support inbox and push rental moderators once. Never throws. */
  async notifySupportRenterReturnUnconfirmed(payload: {
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    try {
      await this.emailSupportReturnUnconfirmed(payload);
      await this.pushSupportReturnUnconfirmed(payload);
    } catch (error: any) {
      this.logger.error(`notifySupportRenterReturnUnconfirmed: ${error?.message ?? error}`);
    }
  }

  /** Shared support inbox plus a push to rental moderators. Never throws. */
  async notifySupportRentalNotReceived(payload: {
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    try {
      await this.emailSupportNotReceived(payload);
      await this.pushSupportNotReceived(payload);
    } catch (error: any) {
      this.logger.error(`notifySupportRentalNotReceived: ${error?.message ?? error}`);
    }
  }

  private async deliverBusinessNotReceived(userId: string, bookingId: string): Promise<void> {
    const user = await this.getUserRowForEmail(userId);
    const msg = buildRentalNotReceivedNotice({ preferredLanguage: user?.preferred_language });
    const path = `/rentals/bookings/${bookingId}?persona=business`;
    await this.insertNotReceivedMessage(userId, bookingId, msg.body, path);
    await this.pushNotReceived(userId, bookingId, msg, path);
    await this.emailNotReceived(user?.email ?? null, msg);
  }

  private async insertNotReceivedMessage(
    userId: string,
    bookingId: string,
    body: string,
    path: string
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation InsertRentalNotReceived($object: user_messages_insert_input!) {
        insert_user_messages_one(object: $object) { id }
      }`,
      {
        object: {
          user_id: userId,
          entity_type: 'rental_booking',
          entity_id: bookingId,
          message_type: 'RENTAL_NOT_RECEIVED',
          message: body,
          message_payload: { bookingId, path },
        },
      }
    );
  }

  private async pushNotReceived(
    userId: string,
    bookingId: string,
    msg: { title: string; body: string },
    path: string
  ): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    await this.sendPushNotificationByUserId(userId, msg.title, msg.body, {
      type: 'rental_not_received',
      rentalBookingId: bookingId,
      persona: 'business',
      url: path,
    });
  }

  private async emailNotReceived(
    email: string | null,
    msg: { title: string; body: string }
  ): Promise<void> {
    if (!email) return;
    await this.sendSimpleLifecycleEmail({
      to: email,
      subject: msg.title,
      html: renderBrandedEmailHtml({
        title: msg.title,
        bodyHtml: `<p style="margin:0;">${escapeHtmlForEmail(msg.body)}</p>`,
        ctaLabel: 'Open rentals',
        ctaUrl: this.appWebUrl('/rentals'),
      }),
    });
  }

  private async deliverRenterReturned(
    userId: string,
    payload: {
      bookingId: string;
      bookingNumber: string;
      rentalItemName: string;
      early?: RenterReturnedEarly;
    }
  ): Promise<void> {
    const user = await this.getUserRowForEmail(userId);
    const msg = buildRenterReturnedNotice({ ...payload, preferredLanguage: user?.preferred_language });
    const path = `/rentals/bookings/${payload.bookingId}?persona=business`;
    await this.insertRenterReturnedMessage(userId, payload.bookingId, msg.body, path);
    await this.pushRenterReturned(userId, payload.bookingId, msg, path);
  }

  private async insertRenterReturnedMessage(
    userId: string,
    bookingId: string,
    body: string,
    path: string
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation InsertRenterReturned($object: user_messages_insert_input!) {
        insert_user_messages_one(object: $object) { id }
      }`,
      {
        object: {
          user_id: userId,
          entity_type: 'rental_booking',
          entity_id: bookingId,
          message_type: 'RENTAL_RENTER_RETURN_REPORTED',
          message: body,
          message_payload: { bookingId, path },
        },
      }
    );
  }

  private async pushRenterReturned(
    userId: string,
    bookingId: string,
    msg: { title: string; body: string },
    path: string
  ): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    await this.sendPushNotificationByUserId(userId, msg.title, msg.body, {
      type: 'rental_renter_returned',
      rentalBookingId: bookingId,
      persona: 'business',
      url: path,
    });
  }

  private async emailSupportReturnUnconfirmed(payload: {
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    const adminTo = process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
    const msg = buildRenterReturnEscalationNotice({ ...payload, preferredLanguage: 'en' });
    await this.sendSimpleLifecycleEmail({
      to: adminTo,
      subject: msg.title,
      html: renderBrandedEmailHtml({
        eyebrow: 'Admin rental alert',
        title: msg.title,
        bodyHtml: `<p style="margin:0;">${escapeHtmlForEmail(msg.body)}</p>`,
        ctaLabel: 'Open rental inspections',
        ctaUrl: this.appWebUrl('/admin/rental-inspections'),
      }),
    });
  }

  private async pushSupportReturnUnconfirmed(payload: {
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const recipients = buildOrderRiskRecipients({
      staff: await this.rbacService.listUsersWithRoles(),
      roleKeys: [PlatformRoles.SUPERUSER, PlatformRoles.SUPPORT, PlatformRoles.ORDER_MANAGER],
    });
    for (const recipient of recipients) {
      await this.pushOneSupportReturn(recipient, payload);
    }
  }

  private async pushOneSupportReturn(
    recipient: { userId: string; preferredLanguage: string | null },
    payload: { bookingId: string; bookingNumber: string; rentalItemName: string }
  ): Promise<void> {
    const msg = buildRenterReturnEscalationNotice({
      ...payload,
      preferredLanguage: recipient.preferredLanguage,
    });
    await this.sendPushNotificationByUserId(recipient.userId, msg.title, msg.body, {
      type: 'rental_return_report_escalated',
      rentalBookingId: payload.bookingId,
      url: '/admin/rental-inspections',
    });
  }

  private async emailSupportNotReceived(payload: {
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    const adminTo = process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
    const msg = buildRentalNotReceivedSupportNotice({ ...payload, preferredLanguage: 'en' });
    await this.sendSimpleLifecycleEmail({
      to: adminTo,
      subject: msg.title,
      html: renderBrandedEmailHtml({
        eyebrow: 'Admin rental alert',
        title: msg.title,
        bodyHtml: `<p style="margin:0;">${escapeHtmlForEmail(msg.body)}</p>`,
        ctaLabel: 'Open rental inspections',
        ctaUrl: this.appWebUrl('/admin/rental-inspections'),
      }),
    });
  }

  private async pushSupportNotReceived(payload: {
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const recipients = buildOrderRiskRecipients({
      staff: await this.rbacService.listUsersWithRoles(),
      roleKeys: [PlatformRoles.SUPERUSER, PlatformRoles.SUPPORT, PlatformRoles.ORDER_MANAGER],
    });
    for (const recipient of recipients) {
      await this.pushOneSupportNotReceived(recipient, payload);
    }
  }

  private async pushOneSupportNotReceived(
    recipient: { userId: string; preferredLanguage: string | null },
    payload: { bookingId: string; bookingNumber: string; rentalItemName: string }
  ): Promise<void> {
    const msg = buildRentalNotReceivedSupportNotice({
      ...payload,
      preferredLanguage: recipient.preferredLanguage,
    });
    await this.sendPushNotificationByUserId(recipient.userId, msg.title, msg.body, {
      type: 'rental_not_received_support',
      rentalBookingId: payload.bookingId,
      url: '/admin/rental-inspections',
    });
  }

  async sendRentalInspectionNotice(params: {
    userId: string | null | undefined;
    kind: Parameters<typeof buildRentalInspectionNotice>[0]['kind'];
    rentalItemName: string;
    bookingId: string;
    preferredLanguage?: string | null;
    persona?: 'client' | 'business';
    renterName?: string | null;
    endAt?: string | null;
    countryCode?: string | null;
    paymentPending?: boolean;
  }): Promise<void> {
    const userId = params.userId;
    if (!userId) return;
    try {
      if (params.kind === 'pickup_accepted') {
        await this.deliverPickupAccepted({ ...params, userId });
        return;
      }
      if (!this.rentalPushEnabled()) return;
      await this.deliverInspectionNotice({ ...params, userId });
    } catch (error: any) {
      this.logger.warn(`sendRentalInspectionNotice: ${error?.message ?? error}`);
    }
  }

  /** One in-app row per booking. A conflicting retry does not push again. */
  private async deliverPickupAccepted(
    params: Parameters<NotificationsService['deliverInspectionNotice']>[0]
  ): Promise<void> {
    const preferredLanguage = await this.languageFor(params.userId, params.preferredLanguage);
    const msg = this.inspectionCopy(params, preferredLanguage);
    const url = this.inspectionNoticeUrl(params.bookingId, params.persona);
    const inserted = await this.insertRentalUserMessage(
      params.userId,
      params.bookingId,
      'RENTAL_PICKUP_ACCEPTED',
      msg.body,
      url,
      'pickup_accepted'
    );
    if (!inserted || !this.rentalPushEnabled()) return;
    await this.pushInspection(params, msg.title, msg.body, url);
  }

  private inspectionCopy(
    params: Parameters<NotificationsService['deliverInspectionNotice']>[0],
    preferredLanguage: string | null
  ) {
    return buildRentalInspectionNotice({
      ...params,
      preferredLanguage,
      returnDue: formatRentalNoticeDue(
        params.endAt,
        rentalNoticeZone(params.countryCode),
        preferredLanguage
      ),
    });
  }

  private async pushInspection(
    params: Parameters<NotificationsService['deliverInspectionNotice']>[0],
    title: string,
    body: string,
    url: string
  ): Promise<void> {
    await this.sendPushNotificationByUserId(params.userId, title, body, {
      type: 'rental_inspection',
      rentalBookingId: params.bookingId,
      inspectionKind: params.kind,
      persona: params.persona ?? '',
      url,
    });
  }

  private rentalPushEnabled(): boolean {
    return !!this.configService.get<Configuration['push']>('push')?.enabled;
  }

  private async deliverInspectionNotice(params: {
    userId: string;
    kind: Parameters<typeof buildRentalInspectionNotice>[0]['kind'];
    rentalItemName: string;
    bookingId: string;
    preferredLanguage?: string | null;
    persona?: 'client' | 'business';
    renterName?: string | null;
    endAt?: string | null;
    countryCode?: string | null;
    paymentPending?: boolean;
  }): Promise<void> {
    const preferredLanguage = await this.languageFor(params.userId, params.preferredLanguage);
    const msg = buildRentalInspectionNotice({
      ...params,
      preferredLanguage,
      returnDue: formatRentalNoticeDue(params.endAt, rentalNoticeZone(params.countryCode), preferredLanguage),
    });
    const url = this.inspectionNoticeUrl(params.bookingId, params.persona);
    await this.sendPushNotificationByUserId(params.userId, msg.title, msg.body, {
      type: 'rental_inspection',
      rentalBookingId: params.bookingId,
      inspectionKind: params.kind,
      persona: params.persona ?? '',
      url,
    });
  }

  private inspectionNoticeUrl(bookingId: string, persona?: 'client' | 'business'): string {
    return `/rentals/bookings/${bookingId}${persona ? `?persona=${persona}` : ''}`;
  }

  private async languageFor(userId: string, given?: string | null): Promise<string | null> {
    if (given) return given;
    const row = await this.getUserRowForEmail(userId);
    return row?.preferred_language ?? null;
  }

  private async insertRentalUserMessage(
    userId: string,
    bookingId: string,
    messageType: string,
    body: string,
    path: string,
    event: string
  ): Promise<boolean> {
    const idempotencyKey = `${bookingId}:${event}`;
    const inserted = await this.hasuraSystemService.executeMutation<{
      insert_user_messages_one: { id: string } | null;
    }>(RENTAL_NOTICE_INSERT, {
      object: this.rentalNoticeRow(userId, bookingId, messageType, body, path, idempotencyKey),
    });
    return Boolean(inserted?.insert_user_messages_one?.id);
  }

  private rentalNoticeRow(
    userId: string,
    bookingId: string,
    messageType: string,
    body: string,
    path: string,
    idempotencyKey: string
  ) {
    return {
      user_id: userId,
      entity_type: 'rental_booking',
      entity_id: bookingId,
      message_type: messageType,
      message: body,
      message_payload: { bookingId, path, idempotencyKey },
      notice_idempotency_key: idempotencyKey,
    };
  }

  async sendRentalBookingConfirmedPush(params: {
    clientUserId: string;
    rentalItemName: string;
    bookingId: string;
    bookingNumber: string;
    preferredLanguage?: string | null;
    inspected?: boolean;
    pickupDeadline?: RentalPickupDeadlineNotice | null;
  }): Promise<void> {
    if (!this.rentalPushEnabled()) return;
    try {
      const preferredLanguage = await this.languageFor(params.clientUserId, params.preferredLanguage);
      const msg = buildRentalBookingConfirmedPush({ ...params, preferredLanguage });
      await this.sendPushNotificationByUserId(params.clientUserId, msg.title, msg.body, {
        type: 'rental_booking_confirmed',
        rentalBookingId: params.bookingId,
        url: `/rentals/bookings/${params.bookingId}`,
      });
    } catch (error: any) {
      this.logger.warn(`sendRentalBookingConfirmedPush: ${error?.message ?? String(error)}`);
    }
  }

  /** Flagged. The business hears the rental is active, including the in-app row when push is off. */
  async sendBusinessRentalStarted(params: {
    businessUserId: string;
    rentalItemName: string;
    bookingId: string;
    renterName?: string | null;
    endAt?: string | null;
    countryCode?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    try {
      await this.deliverBusinessRentalStarted(params);
    } catch (error: any) {
      this.logger.warn(`sendBusinessRentalStarted: ${error?.message ?? error}`);
    }
  }

  private async deliverBusinessRentalStarted(params: {
    businessUserId: string;
    rentalItemName: string;
    bookingId: string;
    renterName?: string | null;
    endAt?: string | null;
    countryCode?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const preferredLanguage = await this.languageFor(params.businessUserId, params.preferredLanguage);
    const msg = buildRentalStartedBusinessNotice({
      rentalItemName: params.rentalItemName,
      renterName: params.renterName,
      preferredLanguage,
      returnDue: formatRentalNoticeDue(params.endAt, rentalNoticeZone(params.countryCode), preferredLanguage),
    });
    const url = this.inspectionNoticeUrl(params.bookingId, 'business');
    const inserted = await this.insertRentalUserMessage(
      params.businessUserId,
      params.bookingId,
      'RENTAL_STARTED',
      msg.body,
      url,
      'rental_started'
    );
    if (!inserted || !this.rentalPushEnabled()) return;
    await this.sendPushNotificationByUserId(params.businessUserId, msg.title, msg.body, {
      type: 'rental_started',
      rentalBookingId: params.bookingId,
      url,
    });
  }

  /** True the first time. A repeat insert is the idempotency conflict. */
  async recordItemNotCollected(params: {
    businessUserId: string;
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<boolean> {
    const inserted = await this.insertRentalUserMessage(
      params.businessUserId,
      params.bookingId,
      'RENTAL_NOT_COLLECTED',
      buildItemNotCollectedSupport(params).body,
      `/rentals/bookings/${params.bookingId}?persona=business`,
      'item_not_collected'
    );
    if (!inserted) return false;
    await this.notifySupportItemNotCollected(params);
    return true;
  }

  async sendRentalNoShowNotice(params: {
    recipientUserId: string;
    rentalItemName: string;
    bookingId: string;
    bookingNumber: string;
    keptFee?: { amount: number; currency: string } | null;
    pickupMissed?: boolean;
  }): Promise<void> {
    const preferredLanguage = await this.languageFor(params.recipientUserId, null);
    const msg = buildRentalNoShowNotice({ ...params, preferredLanguage });
    const url = `/rentals/bookings/${params.bookingId}`;
    const inserted = await this.insertRentalUserMessage(
      params.recipientUserId,
      params.bookingId,
      'RENTAL_NO_SHOW',
      msg.body,
      url,
      `no_show:${params.recipientUserId}`
    );
    if (!inserted || !this.rentalPushEnabled()) return;
    await this.sendPushNotificationByUserId(params.recipientUserId, msg.title, msg.body, {
      type: 'rental_no_show',
      rentalBookingId: params.bookingId,
      url,
    });
  }

  /** Pickup window closes soon; the in-app row is the idempotency guard per persona. */
  async sendRentalPickupClosingNotice(params: RentalBufferNoticeParams & { deadlineAt: string }): Promise<boolean> {
    const preferredLanguage = await this.languageFor(params.recipientUserId, null);
    const msg = buildRentalPickupClosingPush({
      rentalItemName: params.rentalItemName,
      deadline: formatRentalNoticeDue(params.deadlineAt, params.timeZone, preferredLanguage),
      forBusiness: params.persona === 'business',
      preferredLanguage,
    });
    return this.deliverRentalBufferNotice(params, 'RENTAL_PICKUP_CLOSING', 'rental_pickup_closing', msg);
  }

  /** Return grace ended and the item is not reported returned. */
  async sendRentalPastGraceNotice(params: RentalBufferNoticeParams): Promise<boolean> {
    const preferredLanguage = await this.languageFor(params.recipientUserId, null);
    const msg = buildRentalPastGracePush({
      rentalItemName: params.rentalItemName,
      forBusiness: params.persona === 'business',
      preferredLanguage,
      lateFees: params.lateFees === true,
    });
    return this.deliverRentalBufferNotice(params, 'RENTAL_PAST_GRACE', 'rental_past_grace', msg);
  }

  private async deliverRentalBufferNotice(
    params: RentalBufferNoticeParams,
    messageType: string,
    pushType: string,
    msg: { title: string; body: string }
  ): Promise<boolean> {
    const url = `/rentals/bookings/${params.bookingId}?persona=${params.persona}`;
    const event = `${pushType}:${params.persona}`;
    const inserted = await this.insertRentalUserMessage(
      params.recipientUserId, params.bookingId, messageType, msg.body, url, event
    );
    if (!inserted || !this.rentalPushEnabled()) return inserted;
    await this.sendPushNotificationByUserId(params.recipientUserId, msg.title, msg.body, {
      type: pushType,
      rentalBookingId: params.bookingId,
      url,
    });
    return true;
  }

  async sendRentalStartDayReminder(params: {
    recipientUserId: string;
    rentalItemName: string;
    bookingId: string;
    persona: 'client' | 'business';
    pickupDeadline?: RentalPickupDeadlineNotice | null;
  }): Promise<boolean> {
    const preferredLanguage = await this.languageFor(params.recipientUserId, null);
    const msg = buildRentalStartDayReminder({ ...params, preferredLanguage });
    const url = `/rentals/bookings/${params.bookingId}?persona=${params.persona}`;
    const inserted = await this.insertRentalUserMessage(
      params.recipientUserId,
      params.bookingId,
      'RENTAL_START_DAY',
      msg.body,
      url,
      `start_day:${params.persona}`
    );
    if (!inserted || !this.rentalPushEnabled()) return inserted;
    await this.sendPushNotificationByUserId(params.recipientUserId, msg.title, msg.body, {
      type: 'rental_start_day',
      rentalBookingId: params.bookingId,
      url,
    });
    return true;
  }

  private async notifySupportItemNotCollected(params: {
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    try {
      await this.emailSupportNotCollected(params);
      await this.pushSupportNotCollected(params);
    } catch (error: any) {
      this.logger.error(`notifySupportItemNotCollected: ${error?.message ?? error}`);
    }
  }

  private async emailSupportNotCollected(params: {
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    const adminTo = process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
    const msg = buildItemNotCollectedSupport({ ...params, preferredLanguage: 'en' });
    await this.sendSimpleLifecycleEmail({
      to: adminTo,
      subject: msg.title,
      html: renderBrandedEmailHtml({
        eyebrow: 'Admin rental alert',
        title: msg.title,
        bodyHtml: `<p style="margin:0;">${escapeHtmlForEmail(msg.body)}</p>`,
        ctaLabel: 'Open rental inspections',
        ctaUrl: this.appWebUrl('/admin/rental-inspections'),
      }),
    });
  }

  private async pushSupportNotCollected(params: {
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
  }): Promise<void> {
    if (!this.rentalPushEnabled()) return;
    const recipients = buildOrderRiskRecipients({
      staff: await this.rbacService.listUsersWithRoles(),
      roleKeys: [PlatformRoles.SUPERUSER, PlatformRoles.SUPPORT, PlatformRoles.ORDER_MANAGER],
    });
    for (const recipient of recipients) {
      const msg = buildItemNotCollectedSupport({
        ...params,
        preferredLanguage: recipient.preferredLanguage,
      });
      await this.sendPushNotificationByUserId(recipient.userId, msg.title, msg.body, {
        type: 'rental_item_not_collected',
        rentalBookingId: params.bookingId,
        url: '/admin/rental-inspections',
      });
    }
  }

  /** Flagged. The client hears the rental is active after card, wallet, or MoMo. */
  async sendRentalStartedClientPush(params: {
    clientUserId: string;
    rentalItemName: string;
    bookingId: string;
    endAt?: string | null;
    countryCode?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    if (!this.rentalPushEnabled()) return;
    try {
      await this.deliverRentalStarted(params);
    } catch (error: any) {
      this.logger.warn(`sendRentalStartedClientPush: ${error?.message ?? error}`);
    }
  }

  private async deliverRentalStarted(params: {
    clientUserId: string;
    rentalItemName: string;
    bookingId: string;
    endAt?: string | null;
    countryCode?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const preferredLanguage = await this.languageFor(params.clientUserId, params.preferredLanguage);
    const msg = buildRentalStartedClientPush({
      rentalItemName: params.rentalItemName,
      preferredLanguage,
      returnDue: formatRentalNoticeDue(params.endAt, rentalNoticeZone(params.countryCode), preferredLanguage),
    });
    await this.sendPushNotificationByUserId(params.clientUserId, msg.title, msg.body, {
      type: 'rental_started',
      rentalBookingId: params.bookingId,
      url: `/rentals/bookings/${params.bookingId}`,
    });
  }

  /** Flagged. Business push after a clean return accept. */
  async sendReturnAcceptedPush(params: {
    businessUserId: string;
    rentalItemName: string;
    bookingId: string;
    renterName?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    if (!this.rentalPushEnabled()) return;
    try {
      const preferredLanguage = await this.languageFor(params.businessUserId, params.preferredLanguage);
      const msg = buildReturnAcceptedPush({ ...params, preferredLanguage });
      const url = this.inspectionNoticeUrl(params.bookingId, 'business');
      await this.sendPushNotificationByUserId(params.businessUserId, msg.title, msg.body, {
        type: 'rental_return_accepted',
        rentalBookingId: params.bookingId,
        url,
      });
    } catch (error: any) {
      this.logger.warn(`sendReturnAcceptedPush: ${error?.message ?? error}`);
    }
  }

  /** Flagged. In-app only. The client already receives review_pickup. */
  async sendReportSentInApp(params: {
    businessUserId: string;
    rentalItemName: string;
    bookingId: string;
    renterName?: string | null;
    preferredLanguage?: string | null;
  }): Promise<void> {
    try {
      const preferredLanguage = await this.languageFor(params.businessUserId, params.preferredLanguage);
      const msg = buildReportSentInApp({ ...params, preferredLanguage });
      const url = this.inspectionNoticeUrl(params.bookingId, 'business');
      await this.insertRentalUserMessage(
        params.businessUserId,
        params.bookingId,
        'RENTAL_CONDITION_REPORT_SENT',
        msg.body,
        url,
        'report_sent'
      );
    } catch (error: any) {
      this.logger.warn(`sendReportSentInApp: ${error?.message ?? error}`);
    }
  }

  /** Push to client + business when a booking is reserved (pay at pickup). */
  async sendRentalBookingReservedPush(params: {
    clientUserId?: string | null;
    businessUserId?: string | null;
    rentalItemName: string;
    bookingId: string;
    bookingNumber: string;
    inspected?: boolean;
    pickupDeadline?: RentalPickupDeadlineNotice | null;
  }): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const data = {
      type: 'rental_booking_reserved',
      rentalBookingId: params.bookingId,
      url: `/rentals/bookings/${params.bookingId}`,
    };
    await Promise.all(
      [
        { userId: params.clientUserId, forBusiness: false },
        { userId: params.businessUserId, forBusiness: true },
      ]
        .filter((r) => r.userId?.trim())
        .map(async (r) => {
          const u = await this.getUserRowForEmail(r.userId as string);
          const msg = buildRentalBookingReservedPush({
            rentalItemName: params.rentalItemName,
            bookingNumber: params.bookingNumber,
            forBusiness: r.forBusiness,
            preferredLanguage: u?.preferred_language,
            inspected: params.inspected,
            pickupDeadline: params.pickupDeadline,
          });
          await this.sendPushNotificationByUserId(
            r.userId as string,
            msg.title,
            msg.body,
            data
          );
        })
    );
  }

  /** Push to the non-cancelling party when a booking is cancelled before start. */
  async sendRentalBookingCancelledPush(params: {
    recipientUserId?: string | null;
    rentalItemName: string;
    bookingId: string;
    bookingNumber: string;
    cancelledBy: 'client' | 'business' | 'system';
    keptFee?: { amount: number; currency: string } | null;
    pickupMissed?: boolean;
    itemNotReturned?: boolean;
  }): Promise<void> {
    const uid = params.recipientUserId?.trim();
    if (!uid) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const u = await this.getUserRowForEmail(uid);
    const msg = buildRentalBookingCancelledPush({
      rentalItemName: params.rentalItemName,
      bookingNumber: params.bookingNumber,
      cancelledBy: params.cancelledBy,
      preferredLanguage: u?.preferred_language,
      keptFee: params.keptFee,
      pickupMissed: params.pickupMissed,
      itemNotReturned: params.itemNotReturned,
    });
    await this.sendPushNotificationByUserId(uid, msg.title, msg.body, {
      type: 'rental_booking_cancelled',
      rentalBookingId: params.bookingId,
      url: `/rentals/bookings/${params.bookingId}`,
    });
  }

  /** In-app row plus a push when the renter declines the pickup condition. */
  async sendConditionDeclinedNotice(params: {
    businessUserId: string;
    renterName: string;
    rentalItemName: string;
    bookingId: string;
    bookingNumber: string;
  }): Promise<void> {
    const uid = params.businessUserId.trim();
    if (!uid) return;
    try {
      await this.deliverConditionDeclined(uid, params);
    } catch (error: any) {
      this.logger.warn(`sendConditionDeclinedNotice: ${error?.message ?? error}`);
    }
  }

  /** The renter hears once when a decline refund is in the wallet or confirmed sent. */
  async notifyRenterConditionRefund(payload: {
    clientUserId: string;
    bookingId: string;
    amount: number;
    currency: string;
    landed: 'wallet' | 'sent';
  }): Promise<boolean> {
    try {
      await this.deliverRenterRefund(payload);
      return true;
    } catch (error: any) {
      this.logger.error(`notifyRenterConditionRefund: ${error?.message ?? error}`);
      return false;
    }
  }

  /** Support hears when a Mobile Money refund cannot be confirmed. */
  async notifySupportConditionRefund(payload: {
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
    outcome: string;
    externalId?: string;
    walletCredited?: boolean;
  }): Promise<boolean> {
    try {
      await this.emailSupportRefund(payload);
      await this.pushSupportRefund(payload);
      return true;
    } catch (error: any) {
      this.logger.error(`notifySupportConditionRefund: ${error?.message ?? error}`);
      return false;
    }
  }

  private async deliverRenterRefund(payload: {
    clientUserId: string;
    bookingId: string;
    amount: number;
    currency: string;
    landed: 'wallet' | 'sent';
  }): Promise<void> {
    const lang = await this.languageFor(payload.clientUserId);
    const msg = buildConditionRefundRenterNotice({ ...payload, preferredLanguage: lang });
    const path = this.inspectionNoticeUrl(payload.bookingId, 'client');
    const inserted = await this.insertRenterRefund(payload.clientUserId, payload.bookingId, msg.body, path);
    if (!inserted || !this.rentalPushEnabled()) return;
    await this.pushRenterRefund(payload.clientUserId, payload.bookingId, msg, path);
  }

  private async insertRenterRefund(userId: string, bookingId: string, body: string, path: string): Promise<boolean> {
    return this.insertRentalUserMessage(userId, bookingId, 'CONDITION_REFUND', body, path, 'condition_refund');
  }

  private async pushRenterRefund(userId: string, bookingId: string, msg: { title: string; body: string }, path: string): Promise<void> {
    await this.sendPushNotificationByUserId(userId, msg.title, msg.body, {
      type: 'condition_refund',
      rentalBookingId: bookingId,
      persona: 'client',
      url: path,
    });
  }

  private async deliverConditionDeclined(
    userId: string,
    params: { renterName: string; rentalItemName: string; bookingId: string; bookingNumber: string }
  ): Promise<void> {
    const lang = await this.languageFor(userId);
    const msg = buildConditionDeclinedNotice({ ...params, preferredLanguage: lang });
    const path = `/rentals/bookings/${params.bookingId}?persona=business`;
    const inserted = await this.insertRentalUserMessage(
      userId,
      params.bookingId,
      'CONDITION_DECLINED',
      msg.body,
      path,
      'condition_declined'
    );
    if (!inserted) return;
    await this.pushConditionDeclined(userId, params.bookingId, msg, path);
  }

  private async pushConditionDeclined(
    userId: string,
    bookingId: string,
    msg: { title: string; body: string },
    path: string
  ): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    await this.sendPushNotificationByUserId(userId, msg.title, msg.body, {
      type: 'condition_declined',
      rentalBookingId: bookingId,
      persona: 'business',
      url: path,
    });
  }

  private async emailSupportRefund(payload: {
    bookingNumber: string;
    rentalItemName: string;
    outcome: string;
    externalId?: string;
    walletCredited?: boolean;
  }): Promise<void> {
    const msg = buildConditionRefundSupportNotice(payload);
    await this.sendSimpleLifecycleEmail({
      to: process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com',
      subject: msg.title,
      html: renderBrandedEmailHtml({
        eyebrow: 'Admin rental alert',
        title: msg.title,
        bodyHtml: `<p style="margin:0;">${escapeHtmlForEmail(msg.body)}</p>`,
        ctaLabel: 'Open rental inspections',
        ctaUrl: this.appWebUrl('/admin/rental-inspections'),
      }),
    });
  }

  private async pushSupportRefund(payload: {
    bookingId: string;
    bookingNumber: string;
    rentalItemName: string;
    outcome: string;
    externalId?: string;
    walletCredited?: boolean;
  }): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const recipients = buildOrderRiskRecipients({
      staff: await this.rbacService.listUsersWithRoles(),
      roleKeys: [PlatformRoles.SUPERUSER, PlatformRoles.SUPPORT, PlatformRoles.ORDER_MANAGER],
    });
    const msg = buildConditionRefundSupportNotice(payload);
    for (const recipient of recipients) {
      await this.sendPushNotificationByUserId(recipient.userId, msg.title, msg.body, {
        type: 'condition_refund_review',
        rentalBookingId: payload.bookingId,
        url: '/admin/rentals/declines',
      });
    }
  }

  /** T−30m end-of-rental reminder: email + push to both client and business. */
  async sendRentalEndingSoonNotifications(
    payload: RentalPeriodEndedEmailPayload
  ): Promise<void> {
    try {
      const [cu, bu] = await Promise.all([
        this.getUserRowForEmail(payload.clientUserId),
        this.getUserRowForEmail(payload.businessUserId),
      ]);
      const vars = {
        bookingId: payload.bookingId,
        rentalItemName: payload.rentalItemName,
        endAt: payload.endAt,
      };
      if (cu?.email) {
        await this.sendEmail({
          to: cu.email,
          templateKey: this.mapKeyForLanguage(
            'client_rental_ending_soon',
            normalizeLanguage(cu.preferred_language)
          ),
          variables: {
            ...vars,
            actionUrl: this.appWebUrl('/rentals/bookings/' + payload.bookingId),
            currentYear: new Date().getFullYear(),
          },
        });
      }
      if (bu?.email) {
        await this.sendEmail({
          to: bu.email,
          templateKey: this.mapKeyForLanguage(
            'business_rental_ending_soon',
            normalizeLanguage(bu.preferred_language)
          ),
          variables: {
            ...vars,
            actionUrl: this.appWebUrl('/business/rentals/requests'),
            currentYear: new Date().getFullYear(),
          },
        });
      }
      await this.sendRentalEndingSoonPush(
        payload,
        cu?.preferred_language,
        bu?.preferred_language
      );
    } catch (error: any) {
      this.logger.error(
        `sendRentalEndingSoonNotifications: ${error?.message ?? String(error)}`
      );
    }
  }

  private async sendRentalEndingSoonPush(
    payload: RentalPeriodEndedEmailPayload,
    clientLang?: string | null,
    businessLang?: string | null
  ): Promise<void> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const data = {
      type: 'rental_ending_soon',
      rentalBookingId: payload.bookingId,
      url: `/rentals/bookings/${payload.bookingId}`,
    };
    const clientMsg = buildRentalEndingSoonPush({
      rentalItemName: payload.rentalItemName,
      forBusiness: false,
      preferredLanguage: clientLang,
    });
    const businessMsg = buildRentalEndingSoonPush({
      rentalItemName: payload.rentalItemName,
      forBusiness: true,
      preferredLanguage: businessLang,
    });
    await Promise.all([
      this.sendPushNotificationByUserId(
        payload.clientUserId,
        clientMsg.title,
        clientMsg.body,
        data
      ),
      this.sendPushNotificationByUserId(
        payload.businessUserId,
        businessMsg.title,
        businessMsg.body,
        data
      ),
    ]);
  }

  private async getUserRowForEmail(userId: string): Promise<{
    email: string | null;
    preferred_language?: string;
  } | null> {
    const q = `query U($id: uuid!) { users_by_pk(id: $id) { email preferred_language } }`;
    const r = await this.hasuraSystemService.executeQuery<{ users_by_pk: any }>(
      q,
      { id: userId }
    );
    return r.users_by_pk ?? null;
  }

  private async shouldUsePushOnlyForUser(
    userId: string | undefined
  ): Promise<boolean> {
    if (!userId?.trim()) return false;
    return this.userHasRegisteredPushDelivery(userId.trim());
  }

  private async userHasValidExpoTokens(userId: string): Promise<boolean> {
    const q = `
      query PushTokensExist($userId: uuid!) {
        mobile_push_tokens(where: { user_id: { _eq: $userId } }, limit: 20) {
          expo_push_token
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      mobile_push_tokens: Array<{ expo_push_token: string }>;
    }>(q, { userId });
    const rows = result?.mobile_push_tokens ?? [];
    return rows.some((r) => Expo.isExpoPushToken(r.expo_push_token));
  }

  private async countWebPushSubscriptionsForUser(userId: string): Promise<number> {
    const q = `
      query WebPushCount($userId: uuid!) {
        push_subscriptions_aggregate(where: { user_id: { _eq: $userId } }) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      push_subscriptions_aggregate: { aggregate: { count: number } | null };
    }>(q, { userId });
    return result?.push_subscriptions_aggregate?.aggregate?.count ?? 0;
  }

  private async userHasRegisteredPushDelivery(userId: string): Promise<boolean> {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    const enabled = !!pushConfig?.enabled;
    const hasExpo = await this.userHasValidExpoTokens(userId);
    const vapidConfigured = !!(
      pushConfig?.vapidPublicKey && pushConfig?.vapidPrivateKey
    );
    const webCount = vapidConfigured
      ? await this.countWebPushSubscriptionsForUser(userId)
      : 0;
    return userHasRegisteredPushChannels(
      enabled,
      hasExpo,
      webCount,
      vapidConfigured
    );
  }

  private async orchestrateOrderStatusWhatsApp(
    data: NotificationData,
    recipients: OrderStatusRecipient[],
    actorUserId?: string | null
  ): Promise<Set<string>> {
    const ok = new Set<string>();
    const links =
      data.orderStatus === 'awaiting_client_confirmation'
        ? this.deepLinkService.deliveryConfirm(data.orderId)
        : this.deepLinkService.order(data.orderId);
    const templateKey =
      data.orderStatus === 'ready_for_pickup'
        ? 'order_ready'
        : 'order_status_client';
    for (const recipient of recipients) {
      // Client templates only — business/agent keep email/push paths.
      if (recipient.type !== 'client') continue;
      const userId = recipient.userId?.trim();
      if (!userId) continue;
      if (
        actorUserId &&
        userId === actorUserId &&
        !keepClientWhenActor(data.orderStatus).keepClient
      )
        continue;
      const locale = this.languageForRecipient(data, 'client');
      const statusLabel = this.whatsAppStatusLabel(data.orderStatus, locale);
      const result = await this.orchestrator.notify({
        type: 'order.status.changed',
        category: 'actionable',
        recipientUserId: userId,
        locale,
        actorUserId: actorUserId ?? undefined,
        preferenceCategory: 'order_updates',
        entityType: 'order',
        entityId: data.orderId,
        dedupeKey: `order.status:${data.orderId}:${data.orderStatus}:${userId}`,
        channels: {
          whatsapp: {
            templateKey,
            ctaUrl: links.universal,
            phoneE164: data.clientPhone ?? undefined,
            variables: {
              orderNumber: data.orderNumber,
              statusLabel,
            },
          },
        },
      });
      if (this.orchestrator.whatsAppSucceeded(result)) {
        ok.add(userId);
      }
    }
    return ok;
  }

  private whatsAppStatusLabel(
    status: string,
    locale: ReturnType<typeof normalizeLanguage>
  ): string {
    const en: Record<string, string> = {
      pending: 'pending',
      confirmed: 'confirmed',
      preparing: 'preparing',
      ready_for_pickup: 'ready for pickup',
      assigned: 'agent assigned',
      picked_up: 'picked up',
      in_transit: 'in transit',
      out_for_delivery: 'out for delivery',
      awaiting_client_confirmation: 'has arrived 📦 Tap to confirm',
      pending_auto_complete: 'marked delivered — confirm or report a problem',
      disputed: 'delivery problem reported',
      delivered: 'delivered',
      complete: 'complete',
      cancelled: 'cancelled',
      failed: 'failed',
      refunded: 'refunded',
    };
    const fr: Record<string, string> = {
      pending: 'en attente',
      confirmed: 'confirmée',
      preparing: 'en préparation',
      ready_for_pickup: 'prête pour retrait',
      assigned: 'livreur assigné',
      picked_up: 'récupérée',
      in_transit: 'en transit',
      out_for_delivery: 'en cours de livraison',
      awaiting_client_confirmation: 'est arrivée 📦 Touchez pour confirmer',
      pending_auto_complete: 'marquée livrée — confirmez ou signalez un problème',
      disputed: 'problème de livraison signalé',
      delivered: 'livrée',
      complete: 'terminée',
      cancelled: 'annulée',
      failed: 'échouée',
      refunded: 'remboursée',
    };
    const map = locale === 'fr' ? fr : en;
    return map[status] || status.replace(/_/g, ' ');
  }

  /**
   * Send order status change notifications
   */
  async sendOrderStatusChangeNotifications(
    data: NotificationData,
    previousStatus: string,
    options?: { actorUserId?: string | null }
  ): Promise<void> {
    try {
      const templateKey = this.getTemplateKey(data.orderStatus);
      const recipients = excludeActorFromOrderStatusRecipients(
        this.getRecipientsForStatus(data.orderStatus, data),
        options?.actorUserId,
        keepClientWhenActor(data.orderStatus)
      );

      const itemsVariant =
        templateKey === 'order_assigned' ? 'agentAssigned' : 'default';

      const waOkByUser = await this.orchestrateOrderStatusWhatsApp(
        data,
        recipients,
        options?.actorUserId
      );

      // Push first so client milestones alert immediately; email is a fallback.
      const { clientDelivered } = await this.sendPushForOrderStatus(
        data,
        options?.actorUserId,
        previousStatus
      );
      // Confirmed is a client milestone kept for a same-account client (see
      // keepClientWhenActor), so the in-app table notice follows the same rule.
      await this.writeConfirmTableInApp(data);

      for (const recipient of recipients) {
        if (recipient.userId && waOkByUser.has(recipient.userId)) {
          continue;
        }
        if (recipient.type === 'client') {
          await this.notifyClientOrderStatusEmailOrSms(
            data,
            templateKey,
            itemsVariant,
            { deliveredViaPush: clientDelivered }
          );
          continue;
        }
        if (await this.shouldUsePushOnlyForUser(recipient.userId)) {
          continue;
        }
        const to = recipient.email?.trim();
        if (!to) {
          this.logger.warn(
            `Skipped order status email (${recipient.type}) for order ${data.orderNumber}: no recipient email`
          );
          continue;
        }
        const baseKey = `${recipient.type}_${templateKey}`;
        const locale = this.languageForRecipient(data, recipient.type);
        const mapKey = this.mapKeyForLanguage(baseKey, locale);
        if (!this.resendTemplateIds[mapKey]) continue;
        try {
          await this.sendEmail({
            to,
            templateKey: mapKey,
            variables: buildResendTemplateVariables(
              data,
              recipient.type,
              locale,
              {
                orderItemsVariant: itemsVariant,
                actionUrl: this.appWebUrl('/orders/' + data.orderId),
              }
            ),
          });
        } catch (error: unknown) {
          this.logger.warn(
            `Failed to send order status email to ${maskEmailForLog(recipient.email)}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }

      this.logger.log(
        `Order status change notifications sent for order ${data.orderNumber} (${previousStatus} → ${data.orderStatus})`
      );
      await this.fanOutOrderStatusToDelegates(data, options?.actorUserId);
    } catch (error) {
      this.logger.error(
        `Failed to send order status change notifications: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      throw error;
    }
  }

  /**
   * Send push notifications for every order status change using webPush.sendNotification.
   * Recipients are determined by getRecipientsForStatus; each gets a status-appropriate message.
   */
  private async sendPushForOrderStatus(
    data: NotificationData,
    actorUserId?: string | null,
    previousStatus?: string
  ): Promise<{ clientDelivered: boolean }> {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    if (!pushConfig?.enabled) return { clientDelivered: false };

    const status = data.orderStatus;
    const { title, body } = this.getPushMessageForOrderStatus(
      status,
      data.orderNumber,
      data
    );
    if (!title || !body) return { clientDelivered: false };

    let clientDelivered = false;
    try {
      const recipients = excludeActorFromOrderStatusRecipients(
        this.getRecipientsForStatus(status, data),
        actorUserId,
        keepClientWhenActor(status)
      );
      for (const recipient of recipients) {
        const pushPayload = {
          type: 'order_status',
          status,
          url: `/orders/${data.orderId}`,
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          persona: recipient.type,
          ...deliveryConfirmPushData(status, recipient.type, data.orderId),
        };
        const pushOptions = this.getClientAlertPushOptions(
          status,
          recipient.type,
          data
        );
        let webSent = 0;
        let expoSent = 0;
        // Eat-in confirm with a table: the table and business lead the
        // client's title; the body keeps the usual confirm copy.
        const recipientTitle =
          status === 'confirmed' &&
          recipient.type === 'client' &&
          data.tableLabel?.trim()
            ? tableReservedTitle(
                data.tableLabel,
                data.businessName,
                data.clientPreferredLanguage
              )
            : title;
        // Ready: the client gets "Your order is ready" (pickup: ready to
        // collect; eat-in: food ready, with the table when one is set), in the
        // client's own language. Other recipients keep the shared copy.
        const clientReady =
          status === 'ready_for_pickup' &&
          recipient.type === 'client' &&
          (data.fulfillmentMethod === 'pickup' || data.eatIn === true)
            ? buildClientReadyPushMessage({
                orderNumber: data.orderNumber,
                language: data.clientPreferredLanguage,
                eatIn: data.eatIn,
                tableLabel: data.tableLabel,
              })
            : null;
        // Pickup now continues straight to out_for_delivery, so this single
        // out_for_delivery push replaces the old picked_up + out_for_delivery
        // pair: the client hears "on the way", the business "picked up by courier".
        // The out_for_delivery event that follows carries previousStatus
        // picked_up. Older apps that tap "Out for delivery" from picked_up send
        // the same pair, and get the same copy.
        const mergedPickup =
          status === 'out_for_delivery' &&
          (previousStatus === 'picked_up' ||
            previousStatus === 'assigned_to_agent') &&
          data.fulfillmentMethod !== 'pickup' &&
          data.fulfillmentMethod !== 'shipping'
            ? this.mergedPickupPush(recipient.type, data.orderNumber, data)
            : null;
        const finalTitle = mergedPickup
          ? mergedPickup.title
          : clientReady
            ? clientReady.title
            : recipientTitle;
        const recipientBody = mergedPickup
          ? mergedPickup.body
          : clientReady
            ? clientReady.body
            : body;
        const pushData =
          finalTitle !== title
            ? { ...pushPayload, table: data.tableLabel?.trim() }
            : pushPayload;
        if (recipient.userId?.trim()) {
          const result = await this.sendPushNotificationByUserId(
            recipient.userId.trim(),
            finalTitle,
            recipientBody,
            pushData,
            pushOptions
          );
          webSent = result.webSent;
          expoSent = result.expoSent;
          if (
            webSent + expoSent === 0 &&
            recipient.email?.trim()
          ) {
            await this.sendPushNotificationByEmail(
              recipient.email.trim(),
              finalTitle,
              recipientBody,
              pushData,
              { skipIfUserId: recipient.userId.trim() }
            );
          }
        } else if (recipient.email?.trim()) {
          await this.sendPushNotificationByEmail(
            recipient.email.trim(),
            finalTitle,
            recipientBody,
            pushData
          );
        }
        if (recipient.type === 'client' && webSent + expoSent > 0) {
          clientDelivered = true;
        }
      }
    } catch (err) {
      this.logger.warn(
        `Push notification failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    return { clientDelivered };
  }

  /**
   * Alerting (high-priority, audible) push options for the client on the
   * order milestones they must act on or notice promptly: confirmed and
   * ready_for_pickup. Uses the mobile `order_updates` Android channel
   * (HIGH importance) so heads-up + sound work when backgrounded.
   */
  private getClientAlertPushOptions(
    status: string,
    recipientType: string,
    _data: NotificationData
  ): ExpoPushOptions | undefined {
    if (recipientType !== 'client') return undefined;
    if (status !== 'confirmed' && status !== 'ready_for_pickup') {
      return undefined;
    }
    return {
      priority: 'high',
      sound: 'default',
      channelId: 'order_updates',
    };
  }

  private payAtPickupReadyPush(
    orderNumber: string,
    language?: string | null
  ): { title: string; body: string } {
    const isFr = (language || '').toLowerCase().startsWith('fr');
    if (isFr) {
      return {
        title: 'Prête pour le retrait',
        body: `La commande ${orderNumber} est prête. À votre arrivée, appuyez sur Payer dans l'application et approuvez la demande sur votre téléphone, puis récupérez vos articles.`,
      };
    }
    return {
      title: 'Ready for pickup',
      body: `Order ${orderNumber} is ready. When you arrive, tap Pay in the app and approve the request on your phone, then collect your items.`,
    };
  }

  private clientConfirmPush(
    orderNumber: string,
    data?: NotificationData
  ): { title: string; body: string } {
    const fr = (data?.clientPreferredLanguage || '').toLowerCase().startsWith('fr');
    // buyerProtection.notif.delivered.{title,body}
    return {
      title: fr ? 'Votre commande est arrivée 📦' : 'Your order has arrived 📦',
      body: fr ? 'Touchez pour confirmer' : 'Tap to confirm',
    };
  }

  private clientFallbackPush(
    orderNumber: string,
    data?: NotificationData
  ): { title: string; body: string } {
    const fr = (data?.clientPreferredLanguage || '').toLowerCase().startsWith('fr');
    return {
      title: fr ? 'Confirmez la livraison' : 'Confirm this delivery',
      body: fr
        ? `Votre livreur a indiqué que la commande ${orderNumber} est livrée, photo à l'appui. Confirmez ou signalez un problème.`
        : `Your courier marked order ${orderNumber} delivered with a photo. Confirm or report a problem.`,
    };
  }

  private prepaidPickupReadyPush(
    orderNumber: string,
    language?: string | null
  ): { title: string; body: string } {
    const isFr = (language || '').toLowerCase().startsWith('fr');
    if (isFr) {
      return {
        title: 'Prêt au retrait',
        body: `Commande ${orderNumber} prête. À votre arrivée, appuyez sur Terminer la commande dans l'application.`,
      };
    }
    return {
      title: 'Ready for pickup',
      body: `Order ${orderNumber} is ready. When you arrive, tap Complete order in the app.`,
    };
  }

  /**
   * Get title and body for push notification by order status.
   */
  private mergedPickupPush(
    recipientType: string,
    orderNumber: string,
    data: NotificationData
  ): { title: string; body: string } | null {
    const lang =
      recipientType === 'client'
        ? data.clientPreferredLanguage
        : recipientType === 'business'
          ? data.businessPreferredLanguage
          : null;
    if (recipientType !== 'client' && recipientType !== 'business') return null;
    const fr = (lang || '').toLowerCase().startsWith('fr');
    if (recipientType === 'client') {
      return fr
        ? {
            title: 'Votre commande est en route',
            body: 'Le livreur a récupéré la commande ' + orderNumber + ' et se dirige vers vous.',
          }
        : {
            title: 'Your order is on the way',
            body: 'The courier picked up order ' + orderNumber + ' and is heading to you.',
          };
    }
    return fr
      ? {
          title: 'Commande récupérée par le livreur',
          body: 'Le livreur a récupéré la commande ' + orderNumber + ' et est en route vers le client.',
        }
      : {
          title: 'Order picked up by courier',
          body: 'The courier picked up order ' + orderNumber + ' and is on the way to the client.',
        };
  }

  private getPushMessageForOrderStatus(
    status: string,
    orderNumber: string,
    data?: NotificationData
  ): { title: string; body: string } {
    if (
      status === 'confirmed' &&
      data?.readyInMinutes &&
      (data.isCookedFoodPickup || data.payAfterMerchantConfirm)
    ) {
      return this.cookedFoodConfirmedPush(orderNumber, data);
    }

    if (status === 'ready_for_pickup') {
      if (data?.fulfillmentMethod === 'pickup') {
        // Classic PAP still asks for MoMo at the store. Pay-after already
        // collected payment after confirm — use Complete copy.
        const classicPayAtPickup =
          data.paymentTiming === 'pay_at_pickup' &&
          data.payAfterMerchantConfirm !== true;
        if (classicPayAtPickup) {
          return this.payAtPickupReadyPush(
            orderNumber,
            data.clientPreferredLanguage
          );
        }
        return this.prepaidPickupReadyPush(
          orderNumber,
          data.clientPreferredLanguage
        );
      }
      return {
        title: 'Ready for pickup',
        body: `Order ${orderNumber} is ready for pickup.`,
      };
    }
    const messages: Record<
      string,
      { title: string; body: string }
    > = {
      pending: {
        title: 'Order received',
        body: `Order ${orderNumber} has been received and is being processed.`,
      },
      confirmed: {
        title: 'Order confirmed',
        body:
          data?.readyInMinutes &&
          (data?.isCookedFoodPickup || data?.payAfterMerchantConfirm)
            ? this.cookedFoodConfirmedPushBody(orderNumber, data)
            : data?.fulfillmentMethod === 'pickup' && data.estimatedDeliveryTime
              ? `Order ${orderNumber} confirmed. Pickup: ${data.estimatedDeliveryTime}.`
              : data?.fulfillmentMethod === 'pickup'
                ? data?.fulfillmentTiming === 'asap'
                  ? `Order ${orderNumber} has been confirmed. Come as soon as it is ready.`
                  : `Order ${orderNumber} has been confirmed. Check your pickup date and time slot.`
                : `Order ${orderNumber} has been confirmed.`,
      },
      preparing: {
        title: 'Order preparing',
        body: `Order ${orderNumber} is being prepared.`,
      },
      ready_for_pickup: {
        title: 'Ready for pickup',
        body: `Order ${orderNumber} is ready for pickup.`,
      },
      assigned_to_agent: {
        title: 'New delivery assigned',
        body: `Order ${orderNumber} has been assigned to you.`,
      },
      picked_up: {
        title: 'Order picked up',
        body: `Order ${orderNumber} has been picked up.`,
      },
      in_transit: {
        title: 'Order in transit',
        body: `Order ${orderNumber} is on the way.`,
      },
      out_for_delivery: {
        title: 'Order out for delivery',
        body: `Order ${orderNumber} is on its way.`,
      },
      awaiting_client_confirmation: this.clientConfirmPush(orderNumber, data),
      pending_auto_complete: this.clientFallbackPush(orderNumber, data),
      disputed: {
        title: data?.clientPreferredLanguage?.toLowerCase().startsWith('fr')
          ? 'Problème signalé'
          : 'Delivery problem reported',
        body: data?.clientPreferredLanguage?.toLowerCase().startsWith('fr')
          ? `Un problème a été signalé pour la commande ${orderNumber}.`
          : `A problem was reported for order ${orderNumber}.`,
      },
      delivered: {
        title: 'Order delivered',
        body: `Order ${orderNumber} has been delivered.`,
      },
      complete: {
        title: 'Order complete',
        body: `Order ${orderNumber} is complete.`,
      },
      cancelled: {
        title: 'Order cancelled',
        body: `Order ${orderNumber} has been cancelled.`,
      },
      failed: {
        title: 'Order failed',
        body: `Order ${orderNumber} has failed.`,
      },
      refunded: {
        title: 'Order refunded',
        body: `Order ${orderNumber} has been refunded.`,
      },
    };
    return (
      messages[status] || {
        title: 'Order status updated',
        body: `Order ${orderNumber} status has been updated.`,
      }
    );
  }

  private cookedFoodConfirmedPush(
    orderNumber: string,
    data: NotificationData
  ): { title: string; body: string } {
    const isFr = (data.clientPreferredLanguage || '')
      .toLowerCase()
      .startsWith('fr');
    return {
      title: isFr ? 'Commande confirmée' : 'Order confirmed',
      body: this.cookedFoodConfirmedPushBody(orderNumber, data, isFr),
    };
  }

  private cookedFoodConfirmedPushBody(
    orderNumber: string,
    data: NotificationData,
    isFr?: boolean
  ): string {
    const fr =
      isFr ??
      (data.clientPreferredLanguage || '').toLowerCase().startsWith('fr');
    const minutes = data.readyInMinutes!;
    const awaitingPayment =
      data.payAfterMerchantConfirm === true &&
      data.paymentStatus !== 'paid' &&
      data.paymentStatus !== 'authorized';
    if (awaitingPayment) {
      const fee = this.payAfterCancelFeeSentence(data.cancellationFeePercent, fr);
      return fr
        ? `Commande ${orderNumber} confirmée. Prête dans environ ${minutes} minutes après paiement.${fee}`
        : `Order ${orderNumber} confirmed. Ready in about ${minutes} minutes after payment.${fee}`;
    }
    return fr
      ? `Commande ${orderNumber} confirmée. Prête dans environ ${minutes} minutes.`
      : `Order ${orderNumber} confirmed. Ready in about ${minutes} minutes.`;
  }

  private payAfterCancelFeeSentence(
    percent: number | null | undefined,
    fr: boolean
  ): string {
    if (percent == null || percent <= 0) return '';
    return fr
      ? ` Si vous annulez après paiement, ${percent} % des articles sont conservés.`
      : ` If you cancel after you pay, ${percent}% of the items is kept.`;
  }

  /**
   * Get VAPID public key for client push subscription (no auth required)
   */
  getVapidPublicKey(): { publicKey: string } {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    return {
      publicKey: pushConfig?.vapidPublicKey ?? '',
    };
  }

  /**
   * Initialize web-push with VAPID keys
   */
  private initializeWebPush(): void {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    if (!pushConfig?.vapidPublicKey || !pushConfig?.vapidPrivateKey) return;
    try {
      webPush.setVapidDetails(
        'mailto:noreply@rendasua.com',
        pushConfig.vapidPublicKey,
        pushConfig.vapidPrivateKey
      );
    } catch (e) {
      this.logger.warn('Failed to set VAPID details for web-push', e);
    }
  }

  /**
   * Get or create Expo SDK client (lazy init with optional access token)
   */
  private getExpoClient(): Expo | null {
    if (this.expoClient) return this.expoClient;
    const pushConfig = this.configService.get<Configuration['push']>('push');
    if (!pushConfig?.enabled) return null;
    try {
      this.expoClient = new Expo({
        accessToken: pushConfig.expoAccessToken,
      });
      return this.expoClient;
    } catch (e) {
      this.logger.warn('Failed to create Expo client', e);
      return null;
    }
  }

  private async deliverWebPushForUser(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, unknown>
  ): Promise<number> {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    if (!pushConfig?.vapidPrivateKey || !pushConfig?.vapidPublicKey) return 0;
    this.initializeWebPush();
    const subs = await this.loadWebPushSubscriptions(userId);
    const payload = JSON.stringify({ title, body, ...data });
    let sent = 0;
    for (const sub of subs) {
      if (await this.sendOneWebPush(sub, payload)) sent += 1;
    }
    return sent;
  }

  private async loadWebPushSubscriptions(userId: string): Promise<
    Array<{
      id: string;
      endpoint: string;
      p256dh_key: string;
      auth_key: string;
    }>
  > {
    const subResult = await this.hasuraSystemService.executeQuery(
      `query GetPushSubscriptions($userId: uuid!) {
        push_subscriptions(where: { user_id: { _eq: $userId } }) {
          id
          endpoint
          p256dh_key
          auth_key
        }
      }`,
      { userId }
    );
    return (
      (subResult?.push_subscriptions as Array<{
        id: string;
        endpoint: string;
        p256dh_key: string;
        auth_key: string;
      }>) ?? []
    );
  }

  private async sendOneWebPush(
    sub: { id: string; endpoint: string; p256dh_key: string; auth_key: string },
    payload: string
  ): Promise<boolean> {
    try {
      await webPush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh_key, auth: sub.auth_key },
        },
        payload,
        { TTL: 86400 }
      );
      return true;
    } catch (sendErr: any) {
      await this.handleWebPushSendFailure(sub.id, sub.endpoint, sendErr);
      return false;
    }
  }

  private async handleWebPushSendFailure(
    subscriptionId: string,
    endpoint: string,
    sendErr: unknown
  ): Promise<void> {
    if (isExpiredWebPushError(sendErr)) {
      await this.deleteExpiredWebPushSubscription(subscriptionId, endpoint);
      return;
    }
    this.logger.warn(`Push send failed for subscription ${endpoint}: ${sendErr}`);
  }

  private async deleteExpiredWebPushSubscription(
    id: string,
    endpoint: string
  ): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation DeletePushSubscription($id: uuid!) {
          delete_push_subscriptions_by_pk(id: $id) { id }
        }`,
        { id }
      );
      this.logger.warn(`Removed expired web push subscription ${endpoint}`);
    } catch (error: any) {
      this.logger.warn(
        `Failed to remove expired web push subscription ${endpoint}: ${
          error?.message ?? error
        }`
      );
    }
  }

  /**
   * Web + Expo push for a user (by Hasura users.id).
   */
  private async sendPushNotificationByUserId(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, unknown>,
    pushOptions?: ExpoPushOptions
  ): Promise<{ webSent: number; expoSent: number }> {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    if (!pushConfig?.enabled) return { webSent: 0, expoSent: 0 };
    const webSent = await this.deliverWebPushForUser(userId, title, body, data);
    const expoSent = await this.sendPushToExpoTokens(
      userId,
      title,
      body,
      data,
      pushOptions
    );
    return { webSent, expoSent };
  }

  /**
   * Send a high-priority "New Delivery" offer push to an agent's user.
   * Uses the `order_offers_alarm` Android channel (alarm stream) so it can
   * interrupt the agent even when the app is backgrounded/locked.
   */
  async sendOrderOfferPush(params: {
    userId: string;
    title: string;
    body: string;
    orderId: string;
    expiresAt: string;
    ttlSeconds?: number;
    pickupArea?: string;
    distanceKm?: string;
  }): Promise<{ webSent: number; expoSent: number }> {
    const links = this.deepLinkService.delivery(params.orderId);
    if (params.pickupArea?.trim() && params.distanceKm?.trim()) {
      void this.orchestrator.notify({
        type: 'order.offer',
        category: 'actionable',
        recipientUserId: params.userId,
        preferenceCategory: 'order_updates',
        entityType: 'order',
        entityId: params.orderId,
        dedupeKey: `order.offer:${params.orderId}:${params.userId}:${params.expiresAt}`,
        channels: {
          whatsapp: {
            templateKey: 'order_offer_agent',
            ctaUrl: links.universal,
            variables: {
              pickupArea: params.pickupArea.trim(),
              distance: params.distanceKm.trim(),
            },
          },
        },
      });
    }
    return this.sendPushNotificationByUserId(
      params.userId,
      params.title,
      params.body,
      {
        type: 'order_offer',
        orderId: params.orderId,
        expiresAt: params.expiresAt,
        persona: 'agent',
        url: links.path,
      },
      orderOfferPushOptions(params.ttlSeconds)
    );
  }

  async sendBusinessLocationTransferPush(params: {
    userId: string;
    title: string;
    body: string;
    data: Record<string, string>;
  }): Promise<{ webSent: number; expoSent: number }> {
    return this.sendPushNotificationByUserId(
      params.userId,
      params.title,
      params.body,
      params.data,
      {
        priority: 'high',
        sound: 'default',
        channelId: 'business_transfers',
      }
    );
  }

  async sendAiImageCleanupReadyPush(params: {
    userId: string;
    title: string;
    body: string;
    data: Record<string, string>;
  }): Promise<{ webSent: number; expoSent: number }> {
    return this.sendPushNotificationByUserId(
      params.userId,
      params.title,
      params.body,
      params.data,
      {
        priority: 'high',
        sound: 'default',
        channelId: 'default',
      }
    );
  }

  /**
   * Expo + web push for an admin global broadcast campaign.
   */
  async sendAdminBroadcastPush(params: {
    userId: string;
    title: string;
    body: string;
    campaignId: string;
    actionType: string;
    messageId: string;
  }): Promise<{ webSent: number; expoSent: number }> {
    const userId = params.userId?.trim();
    if (!userId) return { webSent: 0, expoSent: 0 };
    if (!this.configService.get<Configuration['push']>('push')?.enabled) {
      return { webSent: 0, expoSent: 0 };
    }
    return this.sendPushNotificationByUserId(
      userId,
      params.title,
      params.body,
      {
        type: 'admin_broadcast',
        campaignId: params.campaignId,
        actionType: params.actionType,
        messageId: params.messageId,
        title: params.title,
        body: params.body,
        url: '/notifications',
      },
      {
        priority: 'high',
        sound: 'default',
        channelId: 'default',
      }
    );
  }

  async sendSaleItemAiProposalPush(params: {
    userId: string;
    itemId: string;
    itemName: string;
  }): Promise<void> {
    const u = await this.getUserRowForEmail(params.userId);
    const { title, body } = buildItemAiProposalPushMessage({
      itemName: params.itemName,
      preferredLanguage: u?.preferred_language,
    });
    const links = this.deepLinkService.custom(
      `items/${params.itemId}`,
      `/business/items/${params.itemId}`
    );
    await this.sendPushNotificationByUserId(
      params.userId,
      title,
      body,
      {
        type: 'ai_item_proposal',
        itemId: params.itemId,
        persona: 'business',
        url: links.path,
      },
      { priority: 'high', sound: 'default', channelId: 'default' }
    );
    void this.orchestrator.notify({
      type: 'ai.proposal.ready',
      category: 'actionable',
      recipientUserId: params.userId,
      locale: normalizeLanguage(u?.preferred_language),
      preferenceCategory: 'marketplace',
      entityType: 'item',
      entityId: params.itemId,
      channels: {
        whatsapp: {
          templateKey: 'ai_proposal_ready',
          ctaUrl: links.universal,
          variables: { itemName: params.itemName },
        },
      },
    });
  }

  async sendRentalListingAiProposalPush(params: {
    userId: string;
    listingId: string;
    rentalItemName: string;
  }): Promise<void> {
    const u = await this.getUserRowForEmail(params.userId);
    const { title, body } = buildRentalListingAiProposalPushMessage({
      rentalItemName: params.rentalItemName,
      preferredLanguage: u?.preferred_language,
    });
    await this.sendPushNotificationByUserId(
      params.userId,
      title,
      body,
      {
        type: 'ai_rental_proposal',
        listingId: params.listingId,
        persona: 'business',
      },
      { priority: 'high', sound: 'default', channelId: 'default' }
    );
  }

  /**
   * Notify a previously-offered agent that the order was taken by another
   * courier, so the app can dismiss the active offer screen.
   */
  async sendOrderOfferCancelledPush(params: {
    userId: string;
    title: string;
    body: string;
    orderId: string;
  }): Promise<{ webSent: number; expoSent: number }> {
    return this.sendPushNotificationByUserId(
      params.userId,
      params.title,
      params.body,
      {
        type: 'order_offer_cancelled',
        orderId: params.orderId,
        persona: 'agent',
      },
      ORDER_OFFER_CANCELLED_PUSH
    );
  }

  /**
   * Notify a client that dispatch escalation exhausted both search rounds
   * without finding an available agent. Tapping opens a fallback modal
   * (cancel or switch to pickup with the delivery fee waived).
   */
  async sendOrderNoAgentPush(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
    canSwitchToPickup: boolean;
  }): Promise<void> {
    const userId = params.clientUserId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const { title, body } = buildOrderNoAgentPushMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
      canSwitchToPickup: params.canSwitchToPickup,
    });
    try {
      await this.sendPushNotificationByUserId(userId, title, body, {
        type: 'order_no_agent',
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        persona: 'client',
        canSwitchToPickup: String(params.canSwitchToPickup),
      });
    } catch (error: any) {
      this.logger.warn(`sendOrderNoAgentPush failed: ${error?.message ?? String(error)}`);
    }
  }

  /**
   * Notify the customer when a delivery agent explicitly accepts/is assigned to
   * their order (or when a new agent is reassigned). Deduplicated at the DB level
   * via user_messages.notice_idempotency_key so retries never send duplicates.
   */
  async sendDeliveryAgentAssignedNotification(params: {
    clientUserId?: string | null;
    orderId: string;
    orderNumber: string;
    agentId: string;
    agentName: string;
    agentPhotoUrl?: string | null;
    estimatedDeliveryTime?: string | null;
    preferredLanguage?: string | null;
    isReassignment?: boolean;
    paymentRequested?: boolean;
    dedupeKey: string;
  }): Promise<{ sent: boolean; deduplicated: boolean }> {
    const userId = params.clientUserId?.trim();
    if (!userId) return { sent: false, deduplicated: false };

    const safePhotoUrl = sanitizePublicPushImageUrl(params.agentPhotoUrl);
    const { title, body } = buildDeliveryAgentAssignedPushMessage({
      orderNumber: params.orderNumber,
      agentName: params.agentName,
      preferredLanguage: params.preferredLanguage,
      isReassignment: params.isReassignment,
      paymentRequested: params.paymentRequested,
    });

    const message = JSON.stringify({
      i18nKey: params.isReassignment
        ? 'orders.agentAssigned.reassignedMessage'
        : 'orders.agentAssigned.message',
      params: {
        agentName: params.agentName,
        orderNumber: params.orderNumber,
      },
      title,
      body,
    });

    const payload: Record<string, unknown> = {
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      agentId: params.agentId,
      agentName: params.agentName,
      ...(safePhotoUrl ? { agentPhotoUrl: safePhotoUrl } : {}),
      ...(params.estimatedDeliveryTime
        ? { estimatedDeliveryTime: params.estimatedDeliveryTime }
        : {}),
      isReassignment: Boolean(params.isReassignment),
      paymentRequested: Boolean(params.paymentRequested),
    };

    try {
      const insertRes = await this.hasuraSystemService.executeMutation<{
        insert_user_messages_one?: { id: string } | null;
      }>(
        `mutation InsertAgentAssignedNotice($object: user_messages_insert_input!) {
          insert_user_messages_one(
            object: $object
            on_conflict: {
              constraint: user_messages_notice_idempotency_key_key
              update_columns: []
            }
          ) { id }
        }`,
        {
          object: {
            user_id: userId,
            entity_type: 'order',
            entity_id: params.orderId,
            message,
            message_type: 'DELIVERY_AGENT_ASSIGNED',
            message_payload: payload,
            is_immutable: true,
            notice_idempotency_key: params.dedupeKey,
          },
        }
      );

      // on_conflict do nothing returns null when this dedupeKey was already recorded.
      if (!insertRes?.insert_user_messages_one?.id) {
        return { sent: false, deduplicated: true };
      }
    } catch (error: any) {
      this.logger.warn(
        `InsertAgentAssignedNotice failed for order ${params.orderId}: ${error?.message ?? String(error)}`
      );
    }

    if (!this.configService.get<Configuration['push']>('push')?.enabled) {
      return { sent: true, deduplicated: false };
    }

    try {
      const pushData: Record<string, unknown> = {
        type: 'delivery_agent_assigned',
        url: `/orders/${params.orderId}`,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        persona: 'client',
        agentId: params.agentId,
        agentName: params.agentName,
        ...(safePhotoUrl ? { imageUrl: safePhotoUrl, agentPhotoUrl: safePhotoUrl } : {}),
        ...(params.estimatedDeliveryTime
          ? { estimatedDeliveryTime: params.estimatedDeliveryTime }
          : {}),
        isReassignment: String(Boolean(params.isReassignment)),
        paymentRequested: String(Boolean(params.paymentRequested)),
      };
      const pushOptions: ExpoPushOptions = safePhotoUrl
        ? {
            priority: 'high',
            sound: 'default',
            richContent: { image: safePhotoUrl },
            mutableContent: true,
          }
        : { priority: 'high', sound: 'default' };
      await this.sendPushNotificationByUserId(
        userId,
        title,
        body,
        pushData,
        pushOptions
      );
    } catch (error: any) {
      this.logger.warn(
        `sendDeliveryAgentAssignedNotification push failed: ${error?.message ?? String(error)}`
      );
    }
    return { sent: true, deduplicated: false };
  }

  /**
   * Notify the assigned agent that the client completed payment on a deferred
   * Pay Now delivery order, so they can now head to the store for pickup.
   */
  async sendAgentOrderPaidPush(params: {
    agentUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const userId = params.agentUserId?.trim();
    if (!userId) return;
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    const { title, body } = buildAgentOrderPaidPushMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
    });
    try {
      await this.sendPushNotificationByUserId(
        userId,
        title,
        body,
        {
          type: 'order_paid_ready_for_pickup',
          url: `/orders/${params.orderId}`,
          orderId: params.orderId,
          orderNumber: params.orderNumber,
          persona: 'agent',
        },
        { priority: 'high', sound: 'default' }
      );
    } catch (error: any) {
      this.logger.warn(
        `sendAgentOrderPaidPush failed: ${error?.message ?? String(error)}`
      );
    }
  }

  /**
   * Notify the merchant when a customer switches an order from delivery to store pickup.
   */
  async sendMerchantOrderSwitchedToPickupNotification(params: {
    businessUserId?: string | null;
    orderId: string;
    orderNumber: string;
    preferredLanguage?: string | null;
  }): Promise<void> {
    const userId = params.businessUserId?.trim();
    if (!userId) return;
    const { title, body } = buildMerchantSwitchedToPickupPushMessage({
      orderNumber: params.orderNumber,
      preferredLanguage: params.preferredLanguage,
    });
    const dedupeKey = `switch_to_pickup:${params.orderId}`;
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation InsertSwitchToPickupNotice($object: user_messages_insert_input!) {
          insert_user_messages_one(
            object: $object
            on_conflict: {
              constraint: user_messages_notice_idempotency_key_key
              update_columns: []
            }
          ) { id }
        }`,
        {
          object: {
            user_id: userId,
            entity_type: 'order',
            entity_id: params.orderId,
            message: JSON.stringify({
              i18nKey: 'orders.switchedToPickup.merchantMessage',
              params: { orderNumber: params.orderNumber },
              title,
              body,
            }),
            message_type: 'ORDER_SWITCHED_TO_PICKUP',
            message_payload: {
              orderId: params.orderId,
              orderNumber: params.orderNumber,
            },
            is_immutable: true,
            notice_idempotency_key: dedupeKey,
          },
        }
      );
    } catch (error: any) {
      this.logger.warn(
        `InsertSwitchToPickupNotice failed for ${params.orderId}: ${error?.message ?? String(error)}`
      );
    }
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(
        userId,
        title,
        body,
        {
          type: 'order_switched_to_pickup',
          url: `/orders/${params.orderId}`,
          orderId: params.orderId,
          orderNumber: params.orderNumber,
          persona: 'business',
        },
        { priority: 'high', sound: 'default' }
      );
    } catch (error: any) {
      this.logger.warn(
        `sendMerchantOrderSwitchedToPickupNotification push failed: ${error?.message ?? String(error)}`
      );
    }
  }

  /**
   * Send push to all Expo tokens for a user (by user id)
   */
  private async sendPushToExpoTokens(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, unknown>,
    pushOptions?: ExpoPushOptions
  ): Promise<number> {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    const tokenQuery = `
      query GetMobilePushTokens($userId: uuid!) {
        mobile_push_tokens(where: { user_id: { _eq: $userId } }) {
          expo_push_token
        }
      }
    `;
    try {
      const result = await this.hasuraSystemService.executeQuery(
        tokenQuery,
        { userId }
      );
      const rows = (result?.mobile_push_tokens as Array<{ expo_push_token: string }>) ?? [];
      const validTokens = rows
        .map((r) => r.expo_push_token)
        .filter((t) => Expo.isExpoPushToken(t));
      if (validTokens.length === 0) { 

        if(rows.length > 0) 
          this.logger.warn(`No valid Expo push tokens found for user ${userId}`); 
        return 0; 
      }
      const expo = this.getExpoClient();
      if (!expo) {
        if (pushConfig?.enabled) {
          this.logger.warn(
            `Expo push skipped: ${validTokens.length} valid token(s) for user ${userId} but Expo client is unavailable (check EXPO_ACCESS_TOKEN / SDK).`
          );
        }
        return 0;
      }
      const messages = validTokens.map((token) => ({
        to: token,
        title,
        body,
        data: data ?? {},
        ...(pushOptions?.priority ? { priority: pushOptions.priority } : {}),
        ...(pushOptions?.sound !== undefined ? { sound: pushOptions.sound } : {}),
        ...(pushOptions?.channelId ? { channelId: pushOptions.channelId } : {}),
        ...(pushOptions?.ttlSeconds !== undefined
          ? { ttl: pushOptions.ttlSeconds }
          : {}),
        ...(pushOptions?.richContent?.image
          ? { richContent: { image: pushOptions.richContent.image } }
          : {}),
        ...(pushOptions?.mutableContent ? { mutableContent: true } : {}),
      }));
      const chunks = expo.chunkPushNotifications(messages);
      let sent = 0;
      for (const chunk of chunks) {
        sent += await this.sendExpoPushChunk(chunk);
      }
      return sent;
    } catch (err) {
      this.logger.warn(
        `sendPushToExpoTokens failed: ${err instanceof Error ? err.message : String(err)}`
      );
      return 0;
    }
  }

  private async sendExpoPushChunk(chunk: ExpoPushMessage[]): Promise<number> {
    const expo = this.getExpoClient();
    if (!expo) return 0;
    try {
      const tickets = await expo.sendPushNotificationsAsync(chunk);
      return this.applyExpoPushTickets(chunk, tickets);
    } catch (sendErr: any) {
      this.logger.warn(
        `Expo push chunk failed: ${
          sendErr instanceof Error ? sendErr.message : String(sendErr)
        }`
      );
      return 0;
    }
  }

  private async applyExpoPushTickets(
    chunk: ExpoPushMessage[],
    tickets: ExpoPushTicket[]
  ): Promise<number> {
    let sent = 0;
    for (let i = 0; i < tickets.length; i++) {
      sent += await this.applyOneExpoTicket(this.expoTokenFromMessage(chunk[i]), tickets[i]);
    }
    return sent;
  }

  private expoTokenFromMessage(message?: ExpoPushMessage): string | undefined {
    return typeof message?.to === 'string' ? message.to : undefined;
  }

  private async applyOneExpoTicket(
    token: string | undefined,
    ticket: ExpoPushTicket
  ): Promise<number> {
    if (ticket.status === 'ok') return 1;
    const errorCode = ticket.status === 'error' ? ticket.details?.error : undefined;
    if (token && isExpiredExpoPushError(errorCode)) {
      await this.deleteExpiredExpoPushToken(token);
      return 0;
    }
    this.logger.warn(
      `Expo push failed for token ${token ?? 'unknown'}: ${errorCode ?? ticket.status}`
    );
    return 0;
  }

  private async deleteExpiredExpoPushToken(token: string): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation DeleteMobilePushToken($token: String!) {
          delete_mobile_push_tokens(where: { expo_push_token: { _eq: $token } }) {
            affected_rows
          }
        }`,
        { token }
      );
      this.logger.warn(`Removed expired Expo push token ${token}`);
    } catch (error: any) {
      this.logger.warn(
        `Failed to remove expired Expo push token ${token}: ${
          error?.message ?? error
        }`
      );
    }
  }

  /**
   * Save push subscription for a user (by DB user id / JWT x-hasura-user-id)
   */
  async savePushSubscription(
    userId: string,
    subscription: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
    }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const check = await this.hasuraSystemService.executeQuery<{
        users_by_pk: { id: string } | null;
      }>(`query U($id: uuid!) { users_by_pk(id: $id) { id } }`, {
        id: userId,
      });
      if (!check.users_by_pk) {
        return { success: false, error: 'User not found' };
      }

      const mutation = `
        mutation InsertPushSubscription($object: push_subscriptions_insert_input!) {
          insert_push_subscriptions_one(object: $object) {
            id
          }
        }
      `;
      await this.hasuraSystemService.executeMutation(mutation, {
        object: {
          user_id: userId,
          endpoint: subscription.endpoint,
          p256dh_key: subscription.keys.p256dh,
          auth_key: subscription.keys.auth,
        },
      });
      return { success: true };
    } catch (err: any) {
      this.logger.error('Failed to save push subscription', err);
      return {
        success: false,
        error: err?.message ?? 'Failed to save subscription',
      };
    }
  }

  /**
   * Save Expo push token for the current user (by DB user id).
   */
  async saveMobilePushToken(
    userId: string,
    expoPushToken: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!expoPushToken?.trim()) {
      return { success: false, error: 'Expo push token is required' };
    }
    if (!Expo.isExpoPushToken(expoPushToken)) {
      return { success: false, error: 'Invalid Expo push token' };
    }
    try {
      const check = await this.hasuraSystemService.executeQuery<{
        users_by_pk: { id: string } | null;
      }>(`query U($id: uuid!) { users_by_pk(id: $id) { id } }`, { id: userId });
      if (!check.users_by_pk) {
        return { success: false, error: 'User not found' };
      }
      const mutation = `
        mutation UpsertMobilePushToken($object: mobile_push_tokens_insert_input!) {
          insert_mobile_push_tokens_one(
            object: $object
            on_conflict: {
              constraint: uq_mobile_push_tokens_user_id
              update_columns: [expo_push_token, created_at]
            }
          ) {
            id
          }
        }
      `;
      await this.hasuraSystemService.executeMutation(mutation, {
        object: {
          user_id: userId,
          expo_push_token: expoPushToken.trim(),
          created_at: new Date().toISOString(),
        },
      });
      return { success: true };
    } catch (err: any) {
      if (err?.message?.includes('unique') || err?.message?.includes('duplicate')) {
        return { success: true };
      }
      this.logger.error('Failed to save mobile push token', err);
      return {
        success: false,
        error: err?.message ?? 'Failed to save token',
      };
    }
  }

  /**
   * Whether the user has any stored Expo tokens, and optionally whether a given token is stored.
   */
  async getExpoPushRegistrationStatus(
    userId: string,
    expoPushToken?: string
  ): Promise<{
    success: boolean;
    hasRegisteredTokens?: boolean;
    validTokenCount?: number;
    currentTokenRegistered?: boolean;
    error?: string;
  }> {
    try {
      const query = `
        query GetMobilePushTokensForStatus($userId: uuid!) {
          mobile_push_tokens(where: { user_id: { _eq: $userId } }) {
            expo_push_token
          }
        }
      `;
      const result = await this.hasuraSystemService.executeQuery<{
        mobile_push_tokens: Array<{ expo_push_token: string }>;
      }>(query, { userId });
      const rows = result?.mobile_push_tokens ?? [];
      const validTokens = rows
        .map((r) => r.expo_push_token)
        .filter((t) => Expo.isExpoPushToken(t));
      const trimmed = expoPushToken?.trim();
      const status: {
        success: boolean;
        hasRegisteredTokens?: boolean;
        validTokenCount?: number;
        currentTokenRegistered?: boolean;
        error?: string;
      } = {
        success: true,
        hasRegisteredTokens: validTokens.length > 0,
        validTokenCount: validTokens.length,
      };
      if (trimmed && Expo.isExpoPushToken(trimmed)) {
        status.currentTokenRegistered = validTokens.includes(trimmed);
      }
      return status;
    } catch (err: any) {
      this.logger.error('Failed to get Expo push registration status', err);
      return {
        success: false,
        error: err?.message ?? 'Failed to load push token status',
      };
    }
  }

  /** Business dashboard “you will miss orders” health check. */
  async getBusinessReachability(userId: string): Promise<{
    hasPush: boolean;
    whatsappReady: boolean;
    locationAlertPhoneSet: boolean;
  }> {
    const expo = await this.getExpoPushRegistrationStatus(userId);
    const webPushCount = await this.countWebPushSubscriptions(userId);
    const prefs = await this.loadReachabilityPrefs(userId);
    const locationAlertPhoneSet = await this.businessHasLocationAlertPhone(
      userId
    );
    return {
      hasPush: !!expo.hasRegisteredTokens || webPushCount > 0,
      whatsappReady: !!(prefs.whatsappEnabled && prefs.phoneNumber?.trim()),
      locationAlertPhoneSet,
    };
  }

  private async countWebPushSubscriptions(userId: string): Promise<number> {
    try {
      const result = await this.hasuraSystemService.executeQuery<{
        push_subscriptions_aggregate: { aggregate: { count: number } | null };
      }>(
        `query WebPushCount($userId: uuid!) {
          push_subscriptions_aggregate(where: { user_id: { _eq: $userId } }) {
            aggregate { count }
          }
        }`,
        { userId }
      );
      return result?.push_subscriptions_aggregate?.aggregate?.count ?? 0;
    } catch {
      return 0;
    }
  }

  private async loadReachabilityPrefs(userId: string): Promise<{
    whatsappEnabled: boolean;
    phoneNumber: string | null;
  }> {
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        users_by_pk?: { phone_number?: string | null };
        user_notification_preferences: Array<{
          whatsapp_enabled?: boolean | null;
        }>;
      }>(
        `query ReachPrefs($id: uuid!) {
          users_by_pk(id: $id) { phone_number }
          user_notification_preferences(where: { user_id: { _eq: $id } }, limit: 1) {
            whatsapp_enabled
          }
        }`,
        { id: userId }
      );
      return {
        whatsappEnabled:
          res.user_notification_preferences?.[0]?.whatsapp_enabled !== false,
        phoneNumber: res.users_by_pk?.phone_number ?? null,
      };
    } catch {
      return { whatsappEnabled: false, phoneNumber: null };
    }
  }

  private async businessHasLocationAlertPhone(userId: string): Promise<boolean> {
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        businesses: Array<{
          business_locations: Array<{ order_alert_phone?: string | null }>;
        }>;
      }>(
        `query BizAlertPhone($uid: uuid!) {
          businesses(where: { user_id: { _eq: $uid } }, limit: 1) {
            business_locations(where: { is_active: { _eq: true } }) {
              order_alert_phone
            }
          }
        }`,
        { uid: userId }
      );
      const locs = res.businesses?.[0]?.business_locations ?? [];
      return locs.some((l) => !!normalizeAlertPhone(l.order_alert_phone));
    } catch {
      return false;
    }
  }

  /**
   * Send a test push notification to web and/or mobile subscriptions for the current user.
   */
  async sendTestPushNotification(
    userId: string,
    title?: string,
    body?: string
  ): Promise<{ sent: boolean; subscriptionsCount: number; sentCount?: number; error?: string }> {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    if (!pushConfig) {
      return {
        sent: false,
        subscriptionsCount: 0,
        error: 'Push config not available',
      };
    }
    if (!pushConfig.enabled) {
      return {
        sent: false,
        subscriptionsCount: 0,
        error: 'Push notifications are disabled (PUSH_NOTIFICATIONS_ENABLED is not true)',
      };
    }

    try {
      const check = await this.hasuraSystemService.executeQuery<{
        users_by_pk: { id: string } | null;
      }>(`query U($id: uuid!) { users_by_pk(id: $id) { id } }`, { id: userId });
      if (!check.users_by_pk) {
        return { sent: false, subscriptionsCount: 0, error: 'User not found' };
      }

      const [subResult, tokenResult] = await Promise.all([
        this.hasuraSystemService.executeQuery(
          `query GetPushSubscriptions($userId: uuid!) {
            push_subscriptions(where: { user_id: { _eq: $userId } }) {
              id endpoint p256dh_key auth_key
            }
          }`,
          { userId }
        ),
        this.hasuraSystemService.executeQuery(
          `query GetMobilePushTokens($userId: uuid!) {
            mobile_push_tokens(where: { user_id: { _eq: $userId } }) {
              expo_push_token
            }
          }`,
          { userId }
        ),
      ]);

      const subs = (subResult?.push_subscriptions as Array<{
        id: string;
        endpoint: string;
        p256dh_key: string;
        auth_key: string;
      }>) ?? [];
      const tokenRows = (tokenResult?.mobile_push_tokens as Array<{ expo_push_token: string }>) ?? [];
      const mobileTokens = tokenRows
        .map((r) => r.expo_push_token)
        .filter((t) => Expo.isExpoPushToken(t));
      const totalSubs = subs.length + mobileTokens.length;

      if (totalSubs === 0) {
        return {
          sent: false,
          subscriptionsCount: 0,
          error: 'No push subscriptions for this user. Subscribe from the app or register a push token first.',
        };
      }

      const payloadTitle = title ?? 'Test notification';
      const payloadBody = body ?? 'This is a test push from Rendasua.';
      const payloadData = {
        type: 'test',
        orderId: `test-${Date.now()}`,
      };
      const { webSent, expoSent } = await this.sendPushNotificationByUserId(
        userId,
        payloadTitle,
        payloadBody,
        payloadData
      );
      const sentCount = webSent + expoSent;
      return {
        sent: sentCount > 0,
        subscriptionsCount: totalSubs,
        sentCount,
        ...(sentCount < totalSubs && {
          error: `Sent to ${sentCount}/${totalSubs} subscription(s); some may have expired.`,
        }),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`sendTestPushNotification failed: ${message}`);
      return {
        sent: false,
        subscriptionsCount: 0,
        error: message,
      };
    }
  }

  /**
   * Send push notification to all subscriptions for a user (lookup by email).
   * Sends to web push subscriptions (if VAPID configured) and to Expo mobile tokens when available.
   */
  private async sendPushNotificationByEmail(
    email: string,
    title: string,
    body: string,
    data?: Record<string, unknown>,
    options?: { skipIfUserId?: string }
  ): Promise<void> {
    const pushConfig = this.configService.get<Configuration['push']>('push');
    if (!pushConfig?.enabled) return;

    try {
      const userQuery = `
        query GetUserByEmail($email: String!) {
          users(where: { email: { _eq: $email } }, limit: 1) {
            id
          }
        }
      `;
      const userResult = await this.hasuraSystemService.executeQuery(
        userQuery,
        { email }
      );
      const users = (userResult?.users as { id: string }[]) ?? [];
      if (users.length === 0) return;
      const resolvedId = users[0].id;
      if (options?.skipIfUserId && resolvedId === options.skipIfUserId) {
        return;
      }
      await this.sendPushNotificationByUserId(resolvedId, title, body, data);
    } catch (err) {
      this.logger.warn(
        `sendPushNotificationByEmail failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  /**
   * Send email using Resend transactional template
   */
  /**
   * Resend validates each variable against the template's declared types in the
   * dashboard (e.g. money fields are often `string`). Coerce numbers to strings.
   */
  private serializeResendVariables(
    variables: Record<string, string | number | boolean | null | undefined>
  ): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(variables)) {
      if (value === undefined) continue;
      if (value === null) {
        out[key] = '';
        continue;
      }
      if (typeof value === 'boolean') {
        out[key] = value ? 'true' : 'false';
        continue;
      }
      if (typeof value === 'number') {
        out[key] = String(value);
        continue;
      }
      out[key] = value;
    }
    return out;
  }

  private async sendEmail(params: {
    to: string;
    templateKey: string;
    variables: Record<string, string | number | boolean | null | undefined>;
  }): Promise<void> {
    this.initializeResend();
    if (!this.resendClient) {
      this.logger.warn('Resend not configured, skipping email send');
      return;
    }
    const { to, templateKey, variables } = params;
    if (!to) throw new Error('Recipient email address is required');
    const templateId = this.resendTemplateIds[templateKey]?.trim();
    if (!templateId) {
      this.logger.warn(
        `No Resend template id for key "${templateKey}" — run npm run sync:resend-templates`
      );
      return;
    }
    const templateVariables = this.serializeResendVariables(variables);
    try {
      const { error } = await this.resendClient.emails.send({
        from: this.fromEmail,
        to: [to],
        template: {
          id: templateId,
          variables: templateVariables as Record<string, string | number>,
        },
      });
      if (error) {
        throw new Error(JSON.stringify(error));
      }
      this.logger.log(`Email sent to ${maskEmailForLog(to)} (template ${templateKey})`);
    } catch (error: any) {
      this.logger.error(
        `Failed to send email to ${maskEmailForLog(to)}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      throw error;
    }
  }

  async sendMerchantEngagementHtmlEmail(params: {
    to: string;
    subject: string;
    html: string;
  }): Promise<boolean> {
    this.initializeResend();
    if (!this.resendClient || !params.to) return false;
    try {
      const { error } = await this.resendClient.emails.send({
        from: this.fromEmail,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      });
      if (error) throw new Error(JSON.stringify(error));
      return true;
    } catch (error: any) {
      this.logger.error(
        `Merchant engagement email failed: ${error?.message ?? error}`
      );
      return false;
    }
  }

  async sendMerchantAgreementCopyEmail(params: {
    to: string;
    businessName: string;
    signerLegalName: string;
    agreementVersion: string;
    pdfGenerated?: boolean;
  }): Promise<void> {
    this.initializeResend();
    if (!this.resendClient || !params.to) {
      this.logger.warn('Skipping merchant agreement email — Resend or recipient missing');
      return;
    }
    const safeSigner = escapeHtmlForEmail(params.signerLegalName);
    const safeBiz = escapeHtmlForEmail(params.businessName);
    const safeVer = escapeHtmlForEmail(params.agreementVersion);
    const copyLine =
      params.pdfGenerated === false
        ? '<p style="margin:0 0 12px 0;">Your acceptance is recorded. A signed PDF copy will appear in your document library once it is ready.</p>'
        : '<p style="margin:0 0 12px 0;">A signed copy has been saved to your document library on Rendasua.</p>';
    const html = renderBrandedEmailHtml({
      locale: 'en',
      eyebrow: 'Merchant agreement',
      title: 'Merchant agreement accepted',
      subtitle: params.businessName,
      bodyHtml: `<p style="margin:0 0 12px 0;">Hello ${safeSigner},</p><p style="margin:0 0 12px 0;">Thank you for accepting the Rendasua Merchant Partnership Agreement (version ${safeVer}) on behalf of <strong>${safeBiz}</strong>.</p>${copyLine}<p style="margin:0;color:#64748B;font-size:14px;">Next step: upload a government-issued ID in Documents so we can verify your account.</p>`,
      ctaLabel: 'Open merchant agreement',
      ctaUrl: this.appWebUrl('/business/merchant-agreement'),
    });
    try {
      const { error } = await this.resendClient.emails.send({
        from: this.fromEmail,
        to: [params.to],
        subject: `Merchant agreement accepted — ${params.businessName}`,
        html,
      });
      if (error) throw new Error(JSON.stringify(error));
    } catch (error: any) {
      this.logger.error(
        `Merchant agreement email failed: ${error?.message ?? error}`
      );
    }
  }

  async sendMerchantActivatedEmail(params: {
    to: string;
    businessName: string;
  }): Promise<void> {
    await this.sendSimpleLifecycleEmail({
      to: params.to,
      subject: `Your store is now accepting orders — ${params.businessName}`,
      html: renderBrandedEmailHtml({
        locale: 'en',
        eyebrow: 'Store active',
        title: 'Your store is now accepting orders',
        subtitle: params.businessName,
        bodyHtml: `<p style="margin:0 0 12px 0;">Great news! <strong>${escapeHtmlForEmail(params.businessName)}</strong> is now active on Rendasua.</p><p style="margin:0;">Customers can browse your products and place orders. Open your dashboard to manage incoming orders.</p>`,
        ctaLabel: 'Open business dashboard',
        ctaUrl: this.appWebUrl('/business/dashboard'),
      }),
    });
  }

  async sendMerchantPaymentReviewPendingEmail(params: {
    to: string;
    businessName: string;
  }): Promise<void> {
    await this.sendSimpleLifecycleEmail({
      to: params.to,
      subject: `Verified badge under review — ${params.businessName}`,
      html: renderBrandedEmailHtml({
        locale: 'en',
        eyebrow: 'Verification update',
        title: 'Verified badge under review',
        subtitle: params.businessName,
        bodyHtml: `<p style="margin:0 0 12px 0;">We are reviewing identification for <strong>${escapeHtmlForEmail(params.businessName)}</strong>.</p><p style="margin:0;">Your store can already accept orders. Once approved, a Verified badge will appear on your storefront.</p>`,
        ctaLabel: 'Open business dashboard',
        ctaUrl: this.appWebUrl('/business/dashboard'),
      }),
    });
  }

  async sendMerchantPaymentVerificationFailedEmail(params: {
    to: string;
    businessName: string;
    reason?: string | null;
  }): Promise<void> {
    const reasonLine = params.reason?.trim()
      ? `<p style="margin:0 0 12px 0;padding:12px 14px;background-color:#FEF2F2;border-left:4px solid #DC2626;border-radius:6px;color:#991B1B;font-size:14px;"><strong>Reason:</strong> ${escapeHtmlForEmail(params.reason.trim())}</p>`
      : '';
    await this.sendSimpleLifecycleEmail({
      to: params.to,
      subject: `Verified badge needs attention — ${params.businessName}`,
      html: renderBrandedEmailHtml({
        locale: 'en',
        eyebrow: 'Verification update',
        title: 'Verified badge needs attention',
        subtitle: params.businessName,
        accentColor: '#DC2626',
        bodyHtml: `<p style="margin:0 0 12px 0;">We could not approve identification for <strong>${escapeHtmlForEmail(params.businessName)}</strong>.</p>${reasonLine}<p style="margin:0;">Your store can still accept orders. Upload a clearer ID that matches your profile name to earn the Verified badge.</p>`,
        ctaLabel: 'Upload ID document',
        ctaUrl: this.appWebUrl('/documents'),
      }),
    });
  }

  async sendAdminMerchantReviewPendingEmail(params: {
    businessName: string;
    businessId: string;
  }): Promise<void> {
    const adminTo =
      process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
    await this.sendSimpleLifecycleEmail({
      to: adminTo,
      subject: `Merchant awaiting verified-badge review — ${params.businessName}`,
      html: renderBrandedEmailHtml({
        locale: 'en',
        eyebrow: 'Admin review',
        title: 'Merchant awaiting Verified badge review',
        subtitle: params.businessName,
        bodyHtml: `<p style="margin:0;">Business <strong>${escapeHtmlForEmail(params.businessName)}</strong> needs identity review for the Verified badge.</p>`,
        ctaLabel: 'Open Admin Businesses',
        ctaUrl: this.appWebUrl('/admin/businesses'),
      }),
    });
  }

  async sendAdminContractDeclinedEmail(params: {
    businessId: string;
    signerEmail: string;
  }): Promise<void> {
    const adminTo =
      process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
    await this.sendSimpleLifecycleEmail({
      to: adminTo,
      subject: 'Merchant declined partnership agreement',
      html: renderBrandedEmailHtml({
        locale: 'en',
        eyebrow: 'Admin alert',
        title: 'Merchant declined partnership agreement',
        bodyHtml: `<p style="margin:0 0 10px 0;">A merchant declined the partnership agreement.</p><p style="margin:0;"><strong>Signer:</strong> ${escapeHtmlForEmail(params.signerEmail)}</p>`,
        ctaLabel: 'Open Admin Businesses',
        ctaUrl: this.appWebUrl('/admin/businesses'),
      }),
    });
  }

  async sendAdminContractProcessingFailedEmail(params: {
    businessId: string;
    reason: string;
  }): Promise<void> {
    const adminTo =
      process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
    await this.sendSimpleLifecycleEmail({
      to: adminTo,
      subject: 'Merchant contract processing failed',
      html: `
        <p>Contract processing failed for business <strong>${params.businessId}</strong>.</p>
        <p>Reason: ${params.reason}</p>
      `,
    });
  }

  /**
   * Alerts export reviewers (superusers + order managers) that a buyer
   * submitted or resubmitted an export order. Email + push, like the other
   * superuser review alerts. Never throws.
   */
  async notifyAdminsExportOrderSubmitted(
    params: ExportOrderAdminAlertParams
  ): Promise<{ recipients: number }> {
    try {
      const recipients = buildOrderRiskRecipients({
        staff: await this.rbacService.listUsersWithRoles(),
        roleKeys: [PlatformRoles.SUPERUSER, PlatformRoles.ORDER_MANAGER],
      });
      const links = this.deepLinkService.adminExportOrder(params.orderId);
      const copy = buildExportOrderAdminAlert(
        params,
        this.deepLinkService.webUrl(links.path)
      );
      for (const recipient of recipients) {
        try {
          if (recipient.email) {
            await this.sendSimpleLifecycleEmail({
              to: recipient.email,
              subject: copy.subject,
              html: copy.html,
            });
          }
          await this.sendPushNotificationByUserId(
            recipient.userId,
            copy.pushTitle,
            copy.pushBody,
            {
              type: 'admin_export_order_submitted',
              exportOrderId: params.orderId,
              bcNumber: params.bcNumber ?? '',
              url: links.path,
            }
          );
        } catch (error: any) {
          this.logger.warn(
            `notifyAdminsExportOrderSubmitted recipient ${recipient.userId}: ${error?.message ?? String(error)}`
          );
        }
      }
      return { recipients: recipients.length };
    } catch (error: any) {
      this.logger.error(
        `notifyAdminsExportOrderSubmitted: ${error?.message ?? String(error)}`
      );
      return { recipients: 0 };
    }
  }

  async notifySuperusersIdDocumentUploaded(params: {
    userId: string;
    displayName: string;
    persona: 'business' | 'agent';
    documentType: string;
    uploadId: string;
    reason?: string;
    adminUrl?: string;
  }): Promise<void> {
    try {
      const recipients = await this.listSuperuserRecipients();
      const displayName = params.displayName || 'Account';
      const adminUrl =
        params.adminUrl ||
        (params.persona === 'agent' ? '/admin/agents' : '/admin/businesses');
      const safeName = escapeHtmlForEmail(displayName);
      const safeDoc = escapeHtmlForEmail(
        formatIdDocumentTypeLabel(params.documentType)
      );
      const safeReason = params.reason
        ? escapeHtmlForEmail(params.reason)
        : null;
      const personaLabel = params.persona === 'agent' ? 'Agent' : 'Business';
      const subject = `ID document needs review — ${displayName}`;
      const html = renderBrandedEmailHtml({
        locale: 'en',
        eyebrow: 'Admin verification',
        title: 'ID document needs review',
        subtitle: displayName,
        bodyHtml: `<p style="margin:0 0 12px 0;">${personaLabel} <strong>${safeName}</strong> uploaded a <strong>${safeDoc}</strong> that needs manual verification.</p>${safeReason ? `<p style="margin:0;"><strong>AI outcome:</strong> ${safeReason}</p>` : ''}`,
        ctaLabel: 'Review in Admin',
        ctaUrl: this.appWebUrl(adminUrl),
      });
      const title = 'ID document needs review';
      const reasonSuffix = params.reason?.trim()
        ? ` AI: ${params.reason.trim()}`
        : '';
      const body = `${displayName} uploaded ${formatIdDocumentTypeLabel(params.documentType)} for manual review.${reasonSuffix}`;
      for (const recipient of recipients) {
        if (recipient.email) {
          await this.sendSimpleLifecycleEmail({
            to: recipient.email,
            subject,
            html,
          });
        }
        await this.sendPushNotificationByUserId(recipient.userId, title, body, {
          type: 'admin_id_uploaded',
          uploadId: params.uploadId,
          userId: params.userId,
          persona: params.persona,
          reason: params.reason ?? '',
          url: adminUrl,
        });
      }
    } catch (error: any) {
      this.logger.error(
        `notifySuperusersIdDocumentUploaded: ${error?.message ?? String(error)}`
      );
    }
  }

  /**
   * Alerts one randomly chosen order ops staff member (superuser or order
   * manager, country-filtered) that an order needs intervention, plus the
   * agent who referred the merchant when present.
   * Returns the per-recipient channel attempts so the incident can record them.
   */
  async notifyOpsOrderRisk(
    params: OrderRiskAlertParams
  ): Promise<ChannelAttemptResult[]> {
    try {
      const recipients = await this.listOrderRiskRecipients(params);
      const requests = recipients.map((recipient) =>
        this.buildOrderRiskNotifyRequest(params, recipient)
      );
      const results = await this.orchestrator.notifyMany(requests);
      return results.flatMap((result) => result.attempts);
    } catch (error: any) {
      this.logger.error(
        `notifyOpsOrderRisk: ${error?.message ?? String(error)}`
      );
      return [];
    }
  }

  private async listOrderRiskRecipients(
    params: Pick<OrderRiskAlertParams, 'action'>
  ): Promise<OrderRiskRecipient[]> {
    const agentUserId = params.action?.referringAgentUserId?.trim();
    const [staff, agent, countryCode] = await Promise.all([
      this.rbacService.listUsersWithRoles(),
      agentUserId ? this.getUserRowForEmail(agentUserId) : null,
      this.geoScope.normalizeCountry(params.action?.shopCountryCode),
    ]);
    return buildOrderRiskRecipients({
      staff,
      roleKeys: [PlatformRoles.SUPERUSER, PlatformRoles.ORDER_MANAGER],
      orderCountryCode: countryCode,
      orderStateName: params.action?.shopStateName,
      referringAgentUserId: agentUserId,
      referringAgentLanguage: agent?.preferred_language,
      singleStaffRecipient: true,
    });
  }

  private buildOrderRiskNotifyRequest(
    params: OrderRiskAlertParams,
    recipient: OrderRiskRecipient
  ): NotifyRequest {
    const links = this.deepLinkService.adminOrder(params.orderId);
    const push = buildOrderRiskSuperuserPushMessage(params);
    const email = buildOrderRiskSuperuserEmail({
      ...params,
      adminUrl: links.universal,
    });
    return {
      type: 'admin.order_risk',
      category: 'actionable',
      recipientUserId: recipient.userId,
      locale: normalizeLanguage(recipient.preferredLanguage),
      preferenceCategory: 'order_updates',
      entityType: 'order_risk_incident',
      entityId: params.incidentId,
      dedupeKey: `order_risk:${params.incidentId}:${params.severity}`,
      channels: {
        push: {
          ...push,
          interruptible: params.severity === 'critical',
          data: {
            type: 'admin_order_risk',
            orderId: params.orderId,
            orderNumber: params.orderNumber,
            riskType: params.riskType,
            severity: params.severity,
            incidentId: params.incidentId,
            url: links.path,
          },
        },
        whatsapp: {
          templateKey: 'admin_order_risk',
          ctaUrl: links.universal,
          variables: {
            orderNumber: params.orderNumber,
            riskLabel: orderRiskLabel(params.riskType),
            reason: buildOrderRiskActionSummary(params.reason, params.action),
          },
        },
        email: recipient.email
          ? { to: recipient.email, subject: email.subject, html: email.html }
          : undefined,
      },
    };
  }

  /**
   * Ops alert for a failed delivery that needs a human follow-up with the seller or the
   * agent (platform-funded refund, short clawback, disputed or unanswered return).
   * Same recipients as order-risk alerts (superusers / order managers, country-filtered,
   * one staff member); push + email through the orchestrator.
   */
  async notifyOpsFailedDeliveryFollowup(params: {
    orderId: string;
    orderNumber: string;
    reason: FailedDeliveryFollowupReason;
    fault?: string | null;
    amountLabel?: string | null;
    action?: OrderRiskActionContext;
  }): Promise<number> {
    try {
      const recipients = await this.listOrderRiskRecipients({
        action: params.action,
      });
      const links = this.deepLinkService.adminOrder(params.orderId);
      const requests: NotifyRequest[] = recipients.map((recipient) => {
        const copy = {
          orderNumber: params.orderNumber,
          reason: params.reason,
          fault: params.fault,
          amountLabel: params.amountLabel,
        };
        const push = buildFailedDeliveryFollowupPush({
          ...copy,
          preferredLanguage: recipient.preferredLanguage,
        });
        const email = buildFailedDeliveryFollowupEmail({
          ...copy,
          adminUrl: links.universal,
        });
        return {
          type: 'admin.failed_delivery_followup',
          category: 'actionable',
          recipientUserId: recipient.userId,
          locale: normalizeLanguage(recipient.preferredLanguage),
          preferenceCategory: 'order_updates',
          entityType: 'order',
          entityId: params.orderId,
          dedupeKey: `failed_delivery_followup:${params.orderId}:${params.reason}:${recipient.userId}`,
          channels: {
            push: {
              ...push,
              interruptible: true,
              data: {
                type: 'admin_failed_delivery_followup',
                orderId: params.orderId,
                orderNumber: params.orderNumber,
                reason: params.reason,
                url: links.path,
              },
            },
            email: recipient.email
              ? { to: recipient.email, subject: email.subject, html: email.html }
              : undefined,
          },
        } as NotifyRequest;
      });
      const results = await this.orchestrator.notifyMany(requests);
      return results.length;
    } catch (error: any) {
      this.logger.error(
        `notifyOpsFailedDeliveryFollowup: ${error?.message ?? String(error)}`
      );
      return 0;
    }
  }

  /**
   * Push for the failed-delivery return: the agent is asked to bring the item back, and
   * the seller is asked to accept or dispute it once handed over. Orchestrator push
   * only; one per (order, stage, user).
   */
  async sendFailedDeliveryReturnPush(params: {
    orderId: string;
    orderNumber: string;
    persona: FailedDeliveryReturnPersona;
    stage: FailedDeliveryReturnStage;
    recipient: { userId?: string | null; preferredLanguage?: string | null };
    earningsAtStake?: boolean;
  }): Promise<boolean> {
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return false;
    const userId = params.recipient.userId?.trim();
    if (!userId) return false;
    const links = this.deepLinkService.order(params.orderId);
    const copy = buildFailedDeliveryReturnPush({
      persona: params.persona,
      stage: params.stage,
      orderNumber: params.orderNumber,
      earningsAtStake: params.earningsAtStake,
      preferredLanguage: params.recipient.preferredLanguage,
    });
    const type =
      params.stage === 'requested' ? 'order.return.requested' : 'order.return.handed_over';
    const results = await this.orchestrator.notifyMany([
      {
        type,
        category: 'actionable',
        recipientUserId: userId,
        locale: normalizeLanguage(params.recipient.preferredLanguage),
        preferenceCategory: 'order_updates',
        entityType: 'order',
        entityId: params.orderId,
        dedupeKey: `${type}:${params.orderId}:${userId}`,
        channels: {
          push: {
            title: copy.title,
            body: copy.body,
            interruptible: false,
            data: {
              type: 'order_status',
              url: links.path,
              orderId: params.orderId,
              orderNumber: params.orderNumber,
              event: params.stage === 'requested' ? 'return_requested' : 'return_handed_over',
              persona: params.persona,
            },
          },
        },
      } as NotifyRequest,
    ]);
    return results.some((result) =>
      result.attempts.some(
        (attempt) => attempt.status === 'sent' || attempt.status === 'delivered'
      )
    );
  }

  async notifyWhatsAppInboxInbound(params: {
    conversationId: string;
    preview: string;
    customerPhone: string;
  }): Promise<void> {
    try {
      await this.deliverWhatsAppInboxPush(params);
    } catch (error: any) {
      this.logger.error(
        `notifyWhatsAppInboxInbound: ${error?.message ?? String(error)}`
      );
    }
  }

  private async deliverWhatsAppInboxPush(params: {
    conversationId: string;
    preview: string;
    customerPhone: string;
  }): Promise<void> {
    const recipients = await this.listWhatsAppInboxRecipients();
    const links = this.deepLinkService.whatsAppInbox(params.conversationId);
    for (const recipient of recipients) {
      const copy = buildWhatsAppInboxPushCopy({
        preview: params.preview,
        customerPhone: params.customerPhone,
        preferredLanguage: recipient.preferredLanguage,
      });
      await this.sendPushNotificationByUserId(
        recipient.userId,
        copy.title,
        copy.body,
        {
          type: 'whatsapp_inbox_message',
          conversationId: params.conversationId,
          url: links.path,
        }
      );
    }
  }

  private async listWhatsAppInboxRecipients(): Promise<OrderRiskRecipient[]> {
    return buildOrderRiskRecipients({
      staff: await this.rbacService.listUsersWithRoles(),
      roleKeys: WHATSAPP_INBOX_STAFF_ROLES,
    });
  }

  async notifySuperusersItemAiReviewFailed(params: {
    itemId: string;
    itemName: string;
    reason: string;
  }): Promise<void> {
    try {
      const recipients = await this.listSuperuserRecipients();
      const title = 'AI review failed — manual audit needed';
      const body = `Sale item "${params.itemName || params.itemId}" needs manual review after AI pipeline error.`;
      for (const recipient of recipients) {
        await this.sendPushNotificationByUserId(recipient.userId, title, body, {
          type: 'admin_ai_review_failed',
          itemId: params.itemId,
          reason: params.reason,
          url: '/admin/items/moderation',
        });
      }
    } catch (error: any) {
      this.logger.error(
        `notifySuperusersItemAiReviewFailed: ${error?.message ?? String(error)}`
      );
    }
  }

  async notifySuperusersListingAiReviewFailed(params: {
    listingId: string;
    listingName: string;
    reason: string;
  }): Promise<void> {
    try {
      const recipients = await this.listSuperuserRecipients();
      const title = 'AI review failed — manual audit needed';
      const body = `Rental listing "${params.listingName || params.listingId}" needs manual review after AI pipeline error.`;
      for (const recipient of recipients) {
        await this.sendPushNotificationByUserId(recipient.userId, title, body, {
          type: 'admin_ai_review_failed',
          listingId: params.listingId,
          reason: params.reason,
          url: '/admin/rentals/moderation',
        });
      }
    } catch (error: any) {
      this.logger.error(
        `notifySuperusersListingAiReviewFailed: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendBusinessIdDocumentApprovedEmail(params: {
    businessUserId: string;
    documentType: string;
  }): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(params.businessUserId);
      const locale = normalizeLanguage(u?.preferred_language);
      const docLabel = formatIdDocumentTypeLabel(params.documentType, locale);
      const title =
        locale === 'fr' ? "Pièce d'identité approuvée" : 'ID document approved';
      const body =
        locale === 'fr'
          ? `Votre ${docLabel} a été approuvée. Vous pouvez poursuivre la vérification dans l'application.`
          : `Your ${docLabel} has been approved. You can continue verification in the app.`;
      const links = this.deepLinkService.verification();
      await this.sendPushNotificationByUserId(params.businessUserId, title, body, {
        type: 'id_document_approved',
        documentType: params.documentType,
        url: links.path,
      });
      if (!u?.email) {
        this.logger.warn(
          'Business ID approved email skipped: missing recipient email'
        );
        return;
      }
      const docsUrl = this.appWebUrl('/documents');
      if (locale === 'fr') {
        await this.sendSimpleLifecycleEmail({
          to: u.email,
          subject: `Pièce d’identité approuvée — ${docLabel} — Rendasua`,
          html: renderBrandedEmailHtml({
            locale: 'fr',
            eyebrow: 'Vérification',
            title: 'Pièce d’identité approuvée',
            subtitle: docLabel,
            bodyHtml: `<p style="margin:0 0 12px 0;">Votre <strong>${escapeHtmlForEmail(docLabel)}</strong> a été approuvée.</p><p style="margin:0;">Vous pouvez poursuivre la vérification de votre compte marchand sur Rendasua.</p>`,
            ctaLabel: 'Ouvrir mes documents',
            ctaUrl: docsUrl,
          }),
        });
        return;
      }
      await this.sendSimpleLifecycleEmail({
        to: u.email,
        subject: `ID document approved — ${docLabel} — Rendasua`,
        html: renderBrandedEmailHtml({
          locale: 'en',
          eyebrow: 'Verification',
          title: 'ID document approved',
          subtitle: docLabel,
          bodyHtml: `<p style="margin:0 0 12px 0;">Your <strong>${escapeHtmlForEmail(docLabel)}</strong> has been approved.</p><p style="margin:0;">You can continue merchant verification on Rendasua.</p>`,
          ctaLabel: 'Open my documents',
          ctaUrl: docsUrl,
        }),
      });
    } catch (error: any) {
      this.logger.error(
        `sendBusinessIdDocumentApprovedEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  async sendBusinessIdDocumentRejectedEmail(params: {
    businessUserId: string;
    documentType: string;
    reason: string;
  }): Promise<void> {
    try {
      const u = await this.getUserRowForEmail(params.businessUserId);
      const locale = normalizeLanguage(u?.preferred_language);
      const docLabel = formatIdDocumentTypeLabel(params.documentType, locale);
      const reasonText = params.reason.trim();
      const title =
        locale === 'fr' ? "Pièce d'identité refusée" : 'ID document rejected';
      const body =
        locale === 'fr'
          ? `Votre ${docLabel} a été refusée${reasonText ? ` : ${reasonText}` : ''}. Téléversez une nouvelle pièce dans Documents.`
          : `Your ${docLabel} was rejected${reasonText ? `: ${reasonText}` : ''}. Upload a new ID in Documents.`;
      const links = this.deepLinkService.verification();
      const waResult = await this.orchestrator.notify({
        type: 'verification.rejected',
        category: 'actionable',
        recipientUserId: params.businessUserId,
        locale,
        preferenceCategory: 'order_updates',
        channels: {
          push: {
            title,
            body,
            data: {
              type: 'id_document_rejected',
              documentType: params.documentType,
              reason: reasonText,
              url: links.path,
            },
          },
          whatsapp: {
            templateKey: 'verification_attention',
            ctaUrl: links.universal,
            variables: {
              reason: reasonText || docLabel,
            },
          },
        },
      });
      if (this.orchestrator.whatsAppSucceeded(waResult)) {
        return;
      }
      if (!u?.email) {
        this.logger.warn(
          'Business ID rejected email skipped: missing recipient email'
        );
        return;
      }
      const reason = escapeHtmlForEmail(reasonText);
      const docsUrl = this.appWebUrl('/documents');
      if (locale === 'fr') {
        await this.sendSimpleLifecycleEmail({
          to: u.email,
          subject: `Pièce d’identité refusée — ${docLabel} — Rendasua`,
          html: renderBrandedEmailHtml({
            locale: 'fr',
            eyebrow: 'Vérification',
            title: 'Pièce d’identité refusée',
            subtitle: docLabel,
            accentColor: '#DC2626',
            bodyHtml: `<p style="margin:0 0 12px 0;">Votre <strong>${escapeHtmlForEmail(docLabel)}</strong> a été refusée.</p><p style="margin:0 0 12px 0;padding:12px 14px;background-color:#FEF2F2;border-left:4px solid #DC2626;border-radius:6px;color:#991B1B;font-size:14px;"><strong>Motif&nbsp;:</strong> ${reason}</p><p style="margin:0;">Veuillez téléverser une nouvelle pièce d’identité depuis Documents sur Rendasua.</p>`,
            ctaLabel: 'Téléverser une nouvelle pièce',
            ctaUrl: docsUrl,
          }),
        });
        return;
      }
      await this.sendSimpleLifecycleEmail({
        to: u.email,
        subject: `ID document rejected — ${docLabel} — Rendasua`,
        html: renderBrandedEmailHtml({
          locale: 'en',
          eyebrow: 'Verification',
          title: 'ID document rejected',
          subtitle: docLabel,
          accentColor: '#DC2626',
          bodyHtml: `<p style="margin:0 0 12px 0;">Your <strong>${escapeHtmlForEmail(docLabel)}</strong> has been rejected.</p><p style="margin:0 0 12px 0;padding:12px 14px;background-color:#FEF2F2;border-left:4px solid #DC2626;border-radius:6px;color:#991B1B;font-size:14px;"><strong>Reason:</strong> ${reason}</p><p style="margin:0;">Please upload a new ID document from Documents on Rendasua.</p>`,
          ctaLabel: 'Upload new ID document',
          ctaUrl: docsUrl,
        }),
      });
    } catch (error: any) {
      this.logger.error(
        `sendBusinessIdDocumentRejectedEmail: ${error?.message ?? String(error)}`
      );
    }
  }

  /** Ops alert for a failed Stripe auto-payout (deduped by the caller). Never throws. */
  async notifyAdminsStripeAutoPayoutFailed(
    params: StripeAutoPayoutAdminAlertParams
  ): Promise<void> {
    try {
      const recipients = await this.listSuperuserRecipients();
      const copy = buildStripeAutoPayoutAdminAlert({
        ...params,
        adminUrl: this.appWebUrl('/admin/withdrawal-requests'),
      });
      const adminTo = process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
      const emails = new Set<string>([adminTo]);
      for (const recipient of recipients) {
        if (recipient.email) emails.add(recipient.email);
      }
      for (const to of emails) {
        await this.sendSimpleLifecycleEmail({ to, subject: copy.subject, html: copy.html });
      }
      for (const recipient of recipients) {
        try {
          await this.sendPushNotificationByUserId(recipient.userId, copy.pushTitle, copy.pushBody, {
            type: 'admin_stripe_auto_payout_failed',
            accountId: params.accountId,
            reason: params.reason,
          });
        } catch (error: any) {
          this.logger.warn(`notifyAdminsStripeAutoPayoutFailed push ${recipient.userId}: ${error?.message ?? String(error)}`);
        }
      }
    } catch (error: any) {
      this.logger.error(`notifyAdminsStripeAutoPayoutFailed: ${error?.message ?? String(error)}`);
    }
  }

  /** Ask a merchant/agent to finish Stripe verification so their wallet can be paid out. Never throws. */
  async notifyStripeVerificationNeededForPayout(params: {
    userId: string;
    amount: number;
    currency: string;
  }): Promise<void> {
    try {
      const user = await this.getUserRowForEmail(params.userId);
      const copy = buildStripeVerificationNeededMessage({
        amount: params.amount,
        currency: params.currency,
        preferredLanguage: user?.preferred_language,
        walletUrl: this.appWebUrl('/accounts'),
      });
      const links = this.deepLinkService.wallet();
      await this.sendPushNotificationByUserId(params.userId, copy.title, copy.body, {
        url: links.path,
        event: 'stripe_verification_needed',
      }).catch((error: any) =>
        this.logger.warn(`notifyStripeVerificationNeededForPayout push ${params.userId}: ${error?.message ?? String(error)}`)
      );
      if (user?.email) {
        await this.sendSimpleLifecycleEmail({ to: user.email, subject: copy.subject, html: copy.html });
      }
    } catch (error: any) {
      this.logger.error(`notifyStripeVerificationNeededForPayout: ${error?.message ?? String(error)}`);
    }
  }

  private async listSuperuserRecipients(): Promise<OrderRiskRecipient[]> {
    return buildOrderRiskRecipients({
      staff: await this.rbacService.listUsersWithRoles(),
      roleKeys: [PlatformRoles.SUPERUSER],
    });
  }

  private appWebUrl(path: string): string {
    const normalized = path.startsWith('/') ? path : '/' + path;
    if (this.deepLinkService && typeof this.deepLinkService.webUrl === 'function') {
      return this.appWebUrl(normalized);
    }
    const base = (
      this.configService?.get?.('publicAppUrl') || 'https://app.rendasua.com'
    ).replace(/\/$/, '');
    return base + normalized;
  }

  private async sendSimpleLifecycleEmail(params: {
    to: string;
    subject: string;
    html: string;
  }): Promise<void> {
    this.initializeResend();
    if (!this.resendClient || !params.to) return;
    try {
      const { error } = await this.resendClient.emails.send({
        from: this.fromEmail,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      });
      if (error) throw new Error(JSON.stringify(error));
    } catch (error: any) {
      this.logger.error(
        `Lifecycle email failed: ${error?.message ?? error}`
      );
    }
  }

  /**
   * Get template key for order status
   */
  private getTemplateKey(status: string): string {
    const statusMap: Record<string, string> = {
      confirmed: 'order_confirmed',
      preparing: 'order_preparing',
      ready_for_pickup: 'order_ready_for_pickup',
      assigned_to_agent: 'order_assigned',
      picked_up: 'order_picked_up',
      in_transit: 'order_in_transit',
      out_for_delivery: 'order_out_for_delivery',
      delivered: 'order_delivered',
      complete: 'order_complete',
      cancelled: 'order_cancelled',
      failed: 'order_failed',
      refunded: 'order_refunded',
    };

    return statusMap[status] || 'order_status_change';
  }

  private async fanOutOrderCreatedToDelegates(data: NotificationData) {
    const delegates = await this.listOrderManagerDelegates(data.businessLocationId);
    const interruptible = data.acceptanceMode !== 'scheduled';
    for (const delegate of delegates) {
      if (delegate.userId === data.businessUserId) continue;
      const fr = normalizeLanguage(delegate.preferredLanguage) === 'fr';
      await this.sendPushNotificationByUserId(
        delegate.userId,
        fr ? `Nouvelle commande ${data.orderNumber}` : `New order ${data.orderNumber}`,
        data.clientName
          ? fr
            ? `De la part de ${data.clientName}`
            : `From ${data.clientName}`
          : fr
            ? 'Un client a passé une commande'
            : 'A customer placed an order',
        {
          url: `/delegate/orders/${data.orderId}`,
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          event: interruptible ? 'order_created' : 'order_scheduled',
          locationId: data.businessLocationId,
        },
        interruptible ? MERCHANT_INCOMING_ORDER_PUSH : undefined
      ).catch((error: any) => {
        this.logger.warn(`Delegate order-created push failed: ${error?.message}`);
      });
    }
  }

  private async fanOutOrderStatusToDelegates(
    data: NotificationData,
    actorUserId?: string | null
  ) {
    const delegates = await this.listOrderManagerDelegates(data.businessLocationId);
    for (const delegate of delegates) {
      if (delegate.userId === data.businessUserId) continue;
      if (actorUserId && delegate.userId === actorUserId) continue;
      const locale = normalizeLanguage(delegate.preferredLanguage);
      const label = this.whatsAppStatusLabel(data.orderStatus, locale);
      await this.sendPushNotificationByUserId(
        delegate.userId,
        locale === 'fr' ? `Commande ${data.orderNumber}` : `Order ${data.orderNumber}`,
        locale === 'fr' ? `Statut\u00A0: ${label}` : `Status: ${label}`,
        {
          url: `/delegate/orders/${data.orderId}`,
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          event: 'order_status',
          locationId: data.businessLocationId,
        }
      ).catch((error: any) => {
        this.logger.warn(`Delegate order-status push failed: ${error?.message}`);
      });
    }
  }

  private async fanOutPushToOrderManagers(
    locationId: string | null | undefined,
    payload: {
      title: string;
      body: string;
      /** Builds the copy in a delegate's own language (title/body above are the owner's). */
      copyFor?: (locale: EmailLocale) => { title: string; body: string };
      data: Record<string, string | undefined>;
      excludeUserId?: string;
      expoOptions?: ExpoPushOptions;
    }
  ): Promise<boolean> {
    const delegates = await this.listOrderManagerDelegates(locationId);
    const data = this.delegateFanOutData(locationId, payload);
    let delivered = false;
    for (const delegate of delegates) {
      if (payload.excludeUserId && delegate.userId === payload.excludeUserId) {
        continue;
      }
      const copy = payload.copyFor
        ? payload.copyFor(normalizeLanguage(delegate.preferredLanguage))
        : payload;
      delivered =
        (await this.pushOneDelegate(
          delegate.userId,
          { ...payload, title: copy.title, body: copy.body },
          data
        )) || delivered;
    }
    return delivered;
  }

  private delegateFanOutData(
    locationId: string | null | undefined,
    payload: { data: Record<string, string | undefined> }
  ): Record<string, string | undefined> {
    const orderId = payload.data.orderId;
    return {
      ...payload.data,
      url: orderId ? `/delegate/orders/${orderId}` : payload.data.url,
      locationId: locationId ?? payload.data.locationId,
    };
  }

  private async pushOneDelegate(
    userId: string,
    payload: { title: string; body: string; expoOptions?: ExpoPushOptions },
    data: Record<string, string | undefined>
  ): Promise<boolean> {
    try {
      const counts = await this.sendPushNotificationByUserId(
        userId,
        payload.title,
        payload.body,
        data,
        payload.expoOptions
      );
      return counts.webSent + counts.expoSent > 0;
    } catch (error: any) {
      this.logger.warn(`Delegate fan-out push failed: ${error?.message}`);
      return false;
    }
  }

  private async listOrderManagerDelegates(
    locationId?: string | null
  ): Promise<OrderManagerDelegate[]> {
    if (!locationId || !(await this.isLocationDelegationsEnabled())) return [];
    try {
      const rows = await this.queryActiveLocationDelegates(locationId);
      return rows
        .filter((row) => this.roleHasOrdersManage(row.role))
        .map((row) => ({
          userId: row.user_id,
          preferredLanguage: row.user?.preferred_language ?? null,
        }));
    } catch (error: any) {
      this.logger.warn(`listOrderManagerDelegates failed: ${error?.message}`);
      return [];
    }
  }

  private async queryActiveLocationDelegates(locationId: string) {
    const result = await this.hasuraSystemService.executeQuery<{
      location_delegations: Array<{
        user_id: string;
        user?: { preferred_language?: string | null } | null;
        role?: {
          role_permissions?: Array<{ permission?: { key?: string } | null }>;
        } | null;
      }>;
    }>(
      `
      query OrderManagerDelegates($locationId: uuid!) {
        location_delegations(
          where: {
            business_location_id: { _eq: $locationId }
            status: { _eq: "active" }
          }
        ) {
          user_id
          user { preferred_language }
          role { role_permissions { permission { key } } }
        }
      }
    `,
      { locationId }
    );
    return result.location_delegations ?? [];
  }

  private roleHasOrdersManage(role?: {
    role_permissions?: Array<{ permission?: { key?: string } | null }>;
  } | null): boolean {
    return (role?.role_permissions ?? []).some(
      (rp) => rp.permission?.key === 'delegation.orders.manage'
    );
  }

  private async isLocationDelegationsEnabled(): Promise<boolean> {
    try {
      const result = await this.hasuraSystemService.executeQuery<{
        application_configurations: Array<{ boolean_value?: boolean | null }>;
      }>(
        `
        query LocationDelegationsFlag {
          application_configurations(
            where: { config_key: { _eq: "location_delegations" }, status: { _eq: "active" } }
            limit: 1
          ) { boolean_value }
        }
      `
      );
      return result.application_configurations?.[0]?.boolean_value === true;
    } catch {
      return false;
    }
  }

  /**
   * Get recipients for specific order status
   */
  private getRecipientsForStatus(
    status: string,
    data: NotificationData
  ): OrderStatusRecipient[] {
    const recipients: OrderStatusRecipient[] = [];
    const cuid = data.clientUserId;
    const buid = data.businessUserId;
    const auid = data.assignedAgentUserId;

    switch (status) {
      case 'pending':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        break;
      case 'confirmed':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        break;
      case 'preparing':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        break;
      case 'ready_for_pickup':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        break;
      case 'assigned_to_agent':
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'picked_up':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'in_transit':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'out_for_delivery':
      case 'awaiting_client_confirmation':
      case 'pending_auto_complete':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'disputed':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'delivered':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'complete':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'cancelled':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'failed':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        if (data.agentEmail) {
          recipients.push({
            email: data.agentEmail,
            type: 'agent',
            userId: auid,
          });
        }
        break;
      case 'refunded':
        recipients.push(
          { email: data.clientEmail, type: 'client', userId: cuid },
          { email: data.businessEmail, type: 'business', userId: buid }
        );
        break;
    }

    return recipients;
  }

  private isClientOrderStatusSmsEvent(status: string): boolean {
    return status === 'delivered' || status === 'complete' || status === 'cancelled';
  }

  private smsNotificationsEnabled(): boolean {
    const sms = this.configService.get<Configuration['sms']>('sms');
    return sms?.enabled === true;
  }

  /**
   * Trusted internal callers (e.g. notify-agents Lambda) send SMS through the same Orange path.
   */
  async sendInternalSms(
    to: string,
    message: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.smsNotificationsEnabled()) {
      return { success: false, error: 'SMS notifications are disabled (SMS_ENABLED)' };
    }
    const trimmedTo = to?.trim();
    const trimmedMsg = message?.trim();
    if (!trimmedTo || !trimmedMsg) {
      return { success: false, error: 'Missing recipient or message' };
    }
    return this.smsService.sendSms({ to: trimmedTo, message: trimmedMsg });
  }

  private stringifyPushDataForExpo(data?: Record<string, unknown>): Record<string, unknown> {
    if (!data) return {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined || v === null) continue;
      out[k] = typeof v === 'string' ? v : String(v);
    }
    return out;
  }

  /**
   * Trusted internal callers (e.g. notify-agents Lambda) send Expo + web push by Hasura users.id.
   */
  async sendInternalPushByUserId(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, unknown>,
    expoOptions?: ExpoPushOptions
  ): Promise<{ success: boolean; webSent: number; expoSent: number; error?: string }> {
    const pushCfg = this.configService.get<Configuration['push']>('push');
    if (!pushCfg?.enabled) return { success: true, webSent: 0, expoSent: 0 };
    const uid = userId?.trim();
    if (!uid) {
      return { success: false, webSent: 0, expoSent: 0, error: 'userId is required' };
    }
    return this.runInternalPushDelivery(uid, title, body, data, expoOptions);
  }

  private async runInternalPushDelivery(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, unknown>,
    expoOptions?: ExpoPushOptions
  ): Promise<{ success: boolean; webSent: number; expoSent: number; error?: string }> {
    try {
      const normalized = this.stringifyPushDataForExpo(data);
      const { webSent, expoSent } = await this.sendPushNotificationByUserId(
        userId,
        title.trim() || 'Rendasua',
        body.trim(),
        normalized,
        expoOptions
      );
      return { success: true, webSent, expoSent };
    } catch (error: unknown) {
      const err = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        webSent: 0,
        expoSent: 0,
        error: err,
      };
    }
  }

  private isClientOrderAlertStatus(status: string): boolean {
    return status === 'confirmed' || status === 'ready_for_pickup';
  }

  private async notifyClientOrderStatusEmailOrSms(
    data: NotificationData,
    templateKey: string,
    itemsVariant: 'default' | 'agentAssigned',
    options?: { deliveredViaPush?: boolean }
  ): Promise<void> {
    if (options?.deliveredViaPush) {
      return;
    }
    // For confirmed / ready_for_pickup, do not skip email just because a push
    // token exists — only skip when push actually delivered (handled above).
    if (
      !this.isClientOrderAlertStatus(data.orderStatus) &&
      (await this.shouldUsePushOnlyForUser(data.clientUserId))
    ) {
      return;
    }
    const clientEmail = data.clientEmail?.trim();
    if (clientEmail) {
      const baseKey = `client_${templateKey}`;
      const locale = this.languageForRecipient(data, 'client');
      const mapKey = this.mapKeyForLanguage(baseKey, locale);
      if (!this.resendTemplateIds[mapKey]) {
        this.logger.warn(
          `No Resend template for ${mapKey}; skipping client email for order ${data.orderNumber}`
        );
        return;
      }
      try {
        await this.sendEmail({
          to: clientEmail,
          templateKey: mapKey,
          variables: buildResendTemplateVariables(data, 'client', locale, {
            orderItemsVariant: itemsVariant,
            actionUrl: this.appWebUrl(
              data.orderStatus === 'delivered'
                ? '/orders/' + data.orderId + '/confirm?persona=client'
                : '/orders/' + data.orderId
            ),
          }),
        });
      } catch (error: unknown) {
        this.logger.warn(
          `Failed to send order status email to client for order ${data.orderNumber}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      return;
    }
    this.logger.warn(
      `Skipped order status email (client) for order ${data.orderNumber}: no recipient email`
    );
    await this.maybeSendClientOrderStatusSms(data);
  }

  private async maybeSendClientOrderStatusSms(data: NotificationData): Promise<void> {
    if (!this.smsNotificationsEnabled()) return;
    const status = data.orderStatus;
    if (!this.isClientOrderStatusSmsEvent(status)) return;
    const phone = data.clientPhone?.trim();
    if (!phone) return;
    if (await this.shouldDeferCompleteSmsToFirstOrderLoyalty(data)) return;
    const locale = this.languageForRecipient(data, 'client');
    const body = this.buildClientOrderStatusSmsBody(data, locale);
    if (!body) return;
    await this.sendOrangeSmsQuiet(phone, body);
  }

  private buildClientOrderStatusSmsBody(
    data: NotificationData,
    locale: EmailLocale
  ): string | null {
    const n = data.orderNumber;
    switch (data.orderStatus) {
      case 'delivered':
        return smsOrderDelivered(n, locale);
      case 'complete':
        return smsOrderComplete(n, locale);
      case 'cancelled':
        return smsOrderCancelled(n, locale);
      default:
        return null;
    }
  }

  private async shouldDeferCompleteSmsToFirstOrderLoyalty(
    data: NotificationData
  ): Promise<boolean> {
    if (data.orderStatus !== 'complete') return false;
    if (!data.clientId) return false;
    const count = await this.countCompletedOrdersForClient(data.clientId);
    if (count !== 1) return false;
    const hasCode = await this.hasFirstOrderDiscountCodeForClientOrder(
      data.clientId,
      data.orderId
    );
    return !hasCode;
  }

  private async countCompletedOrdersForClient(clientId: string): Promise<number> {
    const query = `
      query CountCompletedForSms($clientId: uuid!) {
        orders_aggregate(
          where: { client_id: { _eq: $clientId }, current_status: { _eq: "complete" } }
        ) {
          aggregate { count }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<{
      orders_aggregate: { aggregate: { count: number } | null } | null;
    }>(query, { clientId });
    return res.orders_aggregate?.aggregate?.count ?? 0;
  }

  private async hasFirstOrderDiscountCodeForClientOrder(
    clientId: string,
    orderId: string
  ): Promise<boolean> {
    const query = `
      query HasFirstOrderCodeSms($clientId: uuid!, $orderId: uuid!) {
        order_discount_codes_aggregate(
          where: {
            created_for_client_id: { _eq: $clientId },
            created_for_order_id: { _eq: $orderId },
            discount_type: { _eq: "first_order_discount_code" }
          }
        ) {
          aggregate { count }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<{
      order_discount_codes_aggregate: { aggregate: { count: number } | null } | null;
    }>(query, { clientId, orderId });
    return (res.order_discount_codes_aggregate?.aggregate?.count ?? 0) > 0;
  }

  private async sendOrangeSmsQuiet(to: string, body: string): Promise<void> {
    try {
      const result = await this.smsService.sendSms({ to, message: body });
      if (result.success) {
        this.logger.log(`Order SMS sent via Orange to ${maskPhoneForLog(to)}`);
      } else {
        this.logger.warn(`Order SMS failed: ${result.error ?? 'unknown'}`);
      }
    } catch (err: unknown) {
      this.logger.warn(
        `Order SMS error: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  async sendFirstOrderCompletedSms(params: {
    to: string;
    preferredLanguage?: string | null;
    orderNumber: string;
    discountCode: string;
  }): Promise<void> {
    if (!this.smsNotificationsEnabled()) return;
    const phone = params.to.trim();
    if (!phone) return;
    const locale = normalizeLanguage(params.preferredLanguage);
    const body = smsFirstOrderShareCode(
      params.orderNumber,
      params.discountCode,
      locale
    );
    await this.sendOrangeSmsQuiet(phone, body);
  }

  async sendClientPaymentFailedSms(params: {
    to: string;
    preferredLanguage?: string | null;
    orderNumber: string;
  }): Promise<void> {
    if (!this.smsNotificationsEnabled()) return;
    const phone = params.to.trim();
    if (!phone) return;
    const locale = normalizeLanguage(params.preferredLanguage);
    const body = smsPaymentFailed(params.orderNumber, locale);
    await this.sendOrangeSmsQuiet(phone, body);
  }

  /**
   * Send proximity order notification to agent
   */
  async sendProximityOrderNotification(
    agentEmail: string,
    agentName: string,
    orderData: {
      orderId: string;
      orderNumber: string;
      businessName: string;
      businessAddress: string;
    },
    preferredLanguage?: string
  ): Promise<void> {
    try {
      if (!agentEmail) {
        this.logger.warn('Agent email is required for proximity notification');
        return;
      }

      const locale = normalizeLanguage(preferredLanguage);
      const msg =
        locale === 'fr'
          ? `Une nouvelle commande (${orderData.orderNumber}) a été passée chez ${orderData.businessName}, situé à ${orderData.businessAddress}. Vous êtes à moins de 10 km de ce lieu.`
          : `A new order (${orderData.orderNumber}) has been placed at ${orderData.businessName}, located at ${orderData.businessAddress}. You are within 10km of this location.`;
      const variables = buildProximityVariables(
        agentName,
        orderData,
        msg,
        this.appWebUrl('/orders/' + orderData.orderId)
      );
      await this.sendEmail({
        to: agentEmail,
        templateKey: this.mapKeyForLanguage('agent_order_proximity', locale),
        variables,
      });

      this.logger.log(
        `Proximity notification sent to agent ${maskEmailForLog(agentEmail)} for order ${orderData.orderNumber}`
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to send proximity notification to ${maskEmailForLog(agentEmail)}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      // Don't throw - this runs in background
    }
  }

  /** Manual withdrawal request status change: in-app message + push, in the user's language. Never throws. */
  async notifyWithdrawalRequestStatus(params: {
    userId: string;
    requestId: string;
    status: 'pending' | 'approved' | 'paid' | 'rejected' | 'cancelled';
    amount: number;
    currency: string;
    reason?: string | null;
    reference?: string | null;
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId) return;
    let lang: string | null = null;
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        users_by_pk: { preferred_language: string | null } | null;
      }>(
        `query WithdrawalRequestUserLang($id: uuid!) { users_by_pk(id: $id) { preferred_language } }`,
        { id: userId }
      );
      lang = res.users_by_pk?.preferred_language ?? null;
    } catch {
      lang = null;
    }
    const fr = String(lang ?? '').toLowerCase().startsWith('fr');
    let amount = `${params.amount} ${params.currency}`;
    try {
      amount = new Intl.NumberFormat(fr ? 'fr-FR' : 'en-US', {
        style: 'currency',
        currency: params.currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(params.amount);
    } catch {
      // keep plain fallback
    }
    const reason = (params.reason ?? '').trim();
    const reference = (params.reference ?? '').trim();
    const copy: Record<string, { title: string; body: string }> = fr
      ? {
          pending: {
            title: 'Demande de retrait reçue',
            body: `Votre demande de retrait de ${amount} a été envoyée. Le montant est réservé jusqu’à son traitement.`,
          },
          approved: {
            title: 'Demande de retrait approuvée',
            body: `Votre demande de retrait de ${amount} a été approuvée. Le paiement sera effectué sous peu.`,
          },
          paid: {
            title: 'Retrait payé',
            body: `Votre retrait de ${amount} a été payé${reference ? ` (référence\u00a0: ${reference})` : ''}.`,
          },
          rejected: {
            title: 'Demande de retrait refusée',
            body: `Votre demande de retrait de ${amount} a été refusée${reason ? `\u00a0: ${reason}` : ''}. Le montant a été remis dans votre portefeuille.`,
          },
          cancelled: {
            title: 'Demande de retrait annulée',
            body: `Votre demande de retrait de ${amount} a été annulée. Le montant a été remis dans votre portefeuille.`,
          },
        }
      : {
          pending: {
            title: 'Withdrawal request received',
            body: `Your withdrawal request for ${amount} was sent. The amount is reserved until it is processed.`,
          },
          approved: {
            title: 'Withdrawal request approved',
            body: `Your withdrawal request for ${amount} was approved. Payment will be sent shortly.`,
          },
          paid: {
            title: 'Withdrawal paid',
            body: `Your withdrawal of ${amount} was paid${reference ? ` (reference: ${reference})` : ''}.`,
          },
          rejected: {
            title: 'Withdrawal request rejected',
            body: `Your withdrawal request for ${amount} was rejected${reason ? `: ${reason}` : ''}. The amount is back in your wallet.`,
          },
          cancelled: {
            title: 'Withdrawal request cancelled',
            body: `Your withdrawal request for ${amount} was cancelled. The amount is back in your wallet.`,
          },
        };
    const { title, body } = copy[params.status] ?? copy.pending;
    const path = this.deepLinkService.wallet().path;
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation InsertWithdrawalRequestMessage($object: user_messages_insert_input!) {
          insert_user_messages_one(object: $object) { id }
        }`,
        {
          object: {
            user_id: userId,
            entity_type: 'account',
            entity_id: params.requestId,
            message_type: `WITHDRAWAL_REQUEST_${params.status.toUpperCase()}`,
            message: body,
            message_payload: { path, event: `withdrawal_request_${params.status}`, title },
          },
        }
      );
    } catch (error: any) {
      this.logger.warn(`notifyWithdrawalRequestStatus in-app failed: ${error?.message ?? error}`);
    }
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(userId, title, body, {
        url: path,
        event: `withdrawal_request_${params.status}`,
        requestId: params.requestId,
      });
    } catch (error: any) {
      this.logger.warn(`notifyWithdrawalRequestStatus push failed: ${error?.message ?? error}`);
    }
  }

  /** New manual withdrawal request: alert superusers (push + admin email). Never throws. */
  async notifyAdminsWithdrawalRequestCreated(params: {
    requestId: string;
    amount: number;
    currency: string;
    countryCode: string | null;
  }): Promise<void> {
    try {
      const recipients = await this.listSuperuserRecipients();
      const amount = `${params.amount} ${params.currency}`;
      const market = params.countryCode ?? '-';
      const adminTo = process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
      const emails = new Set<string>([adminTo]);
      for (const recipient of recipients) {
        if (recipient.email) emails.add(recipient.email);
      }
      for (const to of emails) {
        await this.sendSimpleLifecycleEmail({
          to,
          subject: `New withdrawal request: ${amount}`,
          html: renderBrandedEmailHtml({
            locale: 'en',
            eyebrow: 'Admin payout review',
            title: 'New manual withdrawal request',
            subtitle: `${amount} (${market})`,
            bodyHtml: `<p style="margin:0;">A manual withdrawal request for <strong>${escapeHtmlForEmail(amount)}</strong> (market ${escapeHtmlForEmail(market)}) is waiting for review.</p>`,
            ctaLabel: 'Review withdrawal requests',
            ctaUrl: this.appWebUrl('/admin/withdrawal-requests'),
          }),
        });
      }
      for (const recipient of recipients) {
        try {
          await this.sendPushNotificationByUserId(
            recipient.userId,
            'New withdrawal request',
            `${amount} (${market}) is waiting for review.`,
            { type: 'admin_withdrawal_request_created', requestId: params.requestId }
          );
        } catch (error: any) {
          this.logger.warn(`notifyAdminsWithdrawalRequestCreated push: ${error?.message ?? String(error)}`);
        }
      }
    } catch (error: any) {
      this.logger.error(`notifyAdminsWithdrawalRequestCreated: ${error?.message ?? String(error)}`);
    }
  }


  /** Agent cash reimbursement approved/rejected by Rendasua: in-app + push to the agent. Never throws. */
  async notifyAgentCashReimbursementStatus(params: {
    userId: string;
    orderId: string;
    status: 'approved' | 'rejected';
    amount: number;
    currency: string;
    reason?: string | null;
  }): Promise<void> {
    const userId = params.userId?.trim();
    if (!userId) return;
    let lang: string | null = null;
    let orderNumber = '';
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        users_by_pk: { preferred_language: string | null } | null;
        orders_by_pk: { order_number: string | null } | null;
      }>(
        `query AgentCashReimbursementNotifyContext($id: uuid!, $orderId: uuid!) {
          users_by_pk(id: $id) { preferred_language }
          orders_by_pk(id: $orderId) { order_number }
        }`,
        { id: userId, orderId: params.orderId }
      );
      lang = res.users_by_pk?.preferred_language ?? null;
      orderNumber = res.orders_by_pk?.order_number ?? '';
    } catch {
      lang = null;
    }
    const fr = String(lang ?? '').toLowerCase().startsWith('fr');
    let amount = `${params.amount} ${params.currency}`;
    try {
      amount = new Intl.NumberFormat(fr ? 'fr-FR' : 'en-US', {
        style: 'currency',
        currency: params.currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(params.amount);
    } catch {
      // keep plain fallback
    }
    const reason = (params.reason ?? '').trim();
    const orderRef = orderNumber ? `#${orderNumber}` : '';
    let title: string;
    let body: string;
    if (params.status === 'approved') {
      title = fr ? 'Remboursement approuvé' : 'Reimbursement approved';
      body = fr
        ? `Rendasua a approuvé votre remboursement de ${amount}${orderRef ? ` pour la commande ${orderRef}` : ''}. Le montant a été ajouté à votre portefeuille.`
        : `Rendasua approved your reimbursement of ${amount}${orderRef ? ` for order ${orderRef}` : ''}. It was added to your wallet.`;
    } else {
      title = fr ? 'Remboursement refusé' : 'Reimbursement rejected';
      body = fr
        ? `Rendasua a refusé votre remboursement de ${amount}${orderRef ? ` pour la commande ${orderRef}` : ''}${reason ? `\u00a0: ${reason}` : ''}.`
        : `Rendasua rejected your reimbursement of ${amount}${orderRef ? ` for order ${orderRef}` : ''}${reason ? `: ${reason}` : ''}.`;
    }
    const path = this.deepLinkService.order(params.orderId).path;
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation InsertAgentCashReimbursementMessage($object: user_messages_insert_input!) {
          insert_user_messages_one(
            object: $object
            on_conflict: { constraint: user_messages_notice_idempotency_key_key, update_columns: [] }
          ) { id }
        }`,
        {
          object: {
            user_id: userId,
            entity_type: 'order',
            entity_id: params.orderId,
            message_type: `AGENT_CASH_REIMBURSEMENT_${params.status.toUpperCase()}`,
            message: body,
            notice_idempotency_key: `agent-cash-reimbursement-${params.status}:${params.orderId}`,
            message_payload: { path, event: `agent_cash_reimbursement_${params.status}`, title },
          },
        }
      );
    } catch (error: any) {
      this.logger.warn(`notifyAgentCashReimbursementStatus in-app failed: ${error?.message ?? error}`);
    }
    if (!this.configService.get<Configuration['push']>('push')?.enabled) return;
    try {
      await this.sendPushNotificationByUserId(userId, title, body, {
        url: path,
        event: `agent_cash_reimbursement_${params.status}`,
        orderId: params.orderId,
      });
    } catch (error: any) {
      this.logger.warn(`notifyAgentCashReimbursementStatus push failed: ${error?.message ?? error}`);
    }
  }

  /** New pending agent cash reimbursement: alert superusers (push + admin email). Never throws. */
  async notifyAdminsAgentCashReimbursementPending(params: {
    reimbursementId: string;
    orderId: string;
    amount: number;
    currency: string;
    countryCode: string | null;
  }): Promise<void> {
    try {
      const recipients = await this.listSuperuserRecipients();
      const amount = `${params.amount} ${params.currency}`;
      const market = params.countryCode ?? '-';
      const adminTo = process.env.ADMIN_NOTIFICATION_EMAIL || 'support@rendasua.com';
      const emails = new Set<string>([adminTo]);
      for (const recipient of recipients) {
        if (recipient.email) emails.add(recipient.email);
      }
      for (const to of emails) {
        await this.sendSimpleLifecycleEmail({
          to,
          subject: `Agent reimbursement to review: ${amount}`,
          html: renderBrandedEmailHtml({
            locale: 'en',
            eyebrow: 'Admin payout review',
            title: 'Agent reimbursement awaiting review',
            subtitle: `${amount} (${market})`,
            bodyHtml: `<p style="margin:0;">An agent reimbursement of <strong>${escapeHtmlForEmail(amount)}</strong> (market ${escapeHtmlForEmail(market)}) for a failed pay-on-delivery order is waiting for review.</p>`,
            ctaLabel: 'Review cash reimbursements',
            ctaUrl: this.appWebUrl('/admin/cash-reimbursements'),
          }),
        });
      }
      for (const recipient of recipients) {
        try {
          await this.sendPushNotificationByUserId(
            recipient.userId,
            'Agent reimbursement to review',
            `${amount} (${market}) is waiting for approval.`,
            {
              type: 'admin_agent_cash_reimbursement_pending',
              reimbursementId: params.reimbursementId,
              orderId: params.orderId,
            }
          );
        } catch (error: any) {
          this.logger.warn(`notifyAdminsAgentCashReimbursementPending push: ${error?.message ?? String(error)}`);
        }
      }
    } catch (error: any) {
      this.logger.error(`notifyAdminsAgentCashReimbursementPending: ${error?.message ?? String(error)}`);
    }
  }
}

/** Prefix for partner inquiries sent from the public /exports/{cc} page. */
export function productInterestPartnerLabel(
  fr: boolean,
  viewerCountryCode?: string | null
): string {
  const market = viewerCountryCode?.trim().toUpperCase();
  if (fr) {
    return market
      ? `[Demande partenaire depuis la page publique des exports · marché\u00a0: ${market}]`
      : '[Demande partenaire depuis la page publique des exports]';
  }
  return market
    ? `[Partner inquiry from the public exports page · market: ${market}]`
    : '[Partner inquiry from the public exports page]';
}
