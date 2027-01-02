import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  buildInquiryAutoClosedPushCopy,
  buildInquiryReminderPushCopy,
} from './item-conversations-push.messages';
import { ItemConversationsService } from './item-conversations.service';

export const REMINDER_AFTER_HOURS = 4;
export const AUTO_CLOSE_AFTER_HOURS = 24;

interface PendingSlaRow {
  id: string;
  client_user_id: string;
  merchant_user_id: string;
  client_first_name: string;
  item?: { name?: string | null } | null;
  business?: { name?: string | null } | null;
}

@Injectable()
export class ItemConversationsCronService {
  private readonly logger = new Logger(ItemConversationsCronService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService,
    private readonly conversations: ItemConversationsService
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async handleSlaSweep(): Promise<void> {
    try {
      const [reminded, closed] = await Promise.all([
        this.sendMerchantReminders(new Date()),
        this.autoCloseUnanswered(new Date()),
      ]);
      if (reminded > 0 || closed > 0) {
        this.logger.log(
          `item-conversations SLA sweep: reminded=${reminded} closed=${closed}`
        );
      }
    } catch (error: unknown) {
      this.logger.warn(
        `item-conversations SLA sweep failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Sends a 4-hour reminder push + in-app notice to merchants who have not yet
   * replied to an open availability inquiry. Multi-instance safe via conditional
   * update on reminder_sent_at IS NULL.
   */
  async sendMerchantReminders(now: Date): Promise<number> {
    const reminderCutoff = new Date(
      now.getTime() - REMINDER_AFTER_HOURS * 60 * 60 * 1000
    ).toISOString();
    const closeCutoff = new Date(
      now.getTime() - AUTO_CLOSE_AFTER_HOURS * 60 * 60 * 1000
    ).toISOString();

    const res = await this.hasura.executeQuery<{
      item_conversations: PendingSlaRow[];
    }>(
      `query PendingInquiryReminders($reminderCutoff: timestamptz!, $closeCutoff: timestamptz!) {
        item_conversations(
          where: {
            status: { _eq: "open" }
            first_merchant_reply_at: { _is_null: true }
            reminder_sent_at: { _is_null: true }
            inquiry_opened_at: { _lte: $reminderCutoff, _gt: $closeCutoff }
          }
          limit: 50
        ) {
          id
          client_user_id
          merchant_user_id
          client_first_name
          item { name }
          business { name }
        }
      }`,
      { reminderCutoff, closeCutoff }
    );

    let sent = 0;
    const nowIso = now.toISOString();
    for (const row of res.item_conversations ?? []) {
      const claimed = await this.hasura.executeMutation<{
        update_item_conversations: { affected_rows: number };
      }>(
        `mutation ClaimInquiryReminder($id: uuid!, $now: timestamptz!) {
          update_item_conversations(
            where: {
              id: { _eq: $id }
              status: { _eq: "open" }
              reminder_sent_at: { _is_null: true }
            }
            _set: { reminder_sent_at: $now, updated_at: $now }
          ) { affected_rows }
        }`,
        { id: row.id, now: nowIso }
      );
      if ((claimed.update_item_conversations?.affected_rows ?? 0) === 0) {
        continue;
      }

      const merchantLang = await this.conversations.loadUserPreferredLanguage(
        row.merchant_user_id
      );
      const copy = buildInquiryReminderPushCopy({
        clientFirstName: row.client_first_name,
        itemName: row.item?.name ?? 'Item',
        preferredLanguage: merchantLang,
      });

      await this.notifications.sendItemConversationNotification({
        recipientUserId: row.merchant_user_id,
        conversationId: row.id,
        messageType: 'ITEM_AVAILABILITY_REMINDER',
        title: copy.title,
        body: copy.body,
        persona: 'business',
        event: 'reminder_4h',
        idempotencyKey: `item_conv_reminder:${row.id}:${nowIso.slice(0, 10)}`,
      });
      sent++;
    }
    return sent;
  }

  /**
   * Auto-closes open inquiries unanswered after 24 hours, appends a system
   * event, and notifies the client with similar items. Multi-instance safe via
   * conditional update on status = 'open'.
   */
  async autoCloseUnanswered(now: Date): Promise<number> {
    const closeCutoff = new Date(
      now.getTime() - AUTO_CLOSE_AFTER_HOURS * 60 * 60 * 1000
    ).toISOString();

    const res = await this.hasura.executeQuery<{
      item_conversations: PendingSlaRow[];
    }>(
      `query PendingInquiryAutoClose($closeCutoff: timestamptz!) {
        item_conversations(
          where: {
            status: { _eq: "open" }
            first_merchant_reply_at: { _is_null: true }
            inquiry_opened_at: { _lte: $closeCutoff }
          }
          limit: 50
        ) {
          id
          client_user_id
          merchant_user_id
          client_first_name
          item { name }
          business { name }
        }
      }`,
      { closeCutoff }
    );

    let closed = 0;
    const nowIso = now.toISOString();
    for (const row of res.item_conversations ?? []) {
      const businessName = row.business?.name ?? 'The shop';
      const systemBody = `${businessName} did not reply within 24 hours, so this question is now closed.`;

      const claimed = await this.hasura.executeMutation<{
        update_item_conversations: { affected_rows: number };
      }>(
        `mutation ClaimInquiryAutoClose($id: uuid!, $now: timestamptz!, $preview: String!) {
          update_item_conversations(
            where: {
              id: { _eq: $id }
              status: { _eq: "open" }
              first_merchant_reply_at: { _is_null: true }
            }
            _set: {
              status: "closed"
              closed_at: $now
              close_reason: "no_reply_24h"
              last_message_at: $now
              last_message_preview: $preview
              updated_at: $now
            }
            _inc: { client_unread_count: 1 }
          ) { affected_rows }
        }`,
        { id: row.id, now: nowIso, preview: systemBody }
      );
      if ((claimed.update_item_conversations?.affected_rows ?? 0) === 0) {
        continue;
      }

      await this.conversations.insertMessage({
        conversationId: row.id,
        senderUserId: null,
        senderRole: 'system',
        messageType: 'conversation_closed',
        body: systemBody,
        wasMasked: false,
        metadata: { reason: 'no_reply_24h' },
      });

      const clientLang = await this.conversations.loadUserPreferredLanguage(
        row.client_user_id
      );
      const copy = buildInquiryAutoClosedPushCopy({
        businessName,
        itemName: row.item?.name ?? 'Item',
        preferredLanguage: clientLang,
      });

      await this.notifications.sendItemConversationNotification({
        recipientUserId: row.client_user_id,
        conversationId: row.id,
        messageType: 'ITEM_AVAILABILITY_CLOSED',
        title: copy.title,
        body: copy.body,
        persona: 'client',
        event: 'closed_24h',
        idempotencyKey: `item_conv_closed:${row.id}:${nowIso.slice(0, 10)}`,
      });
      closed++;
    }
    return closed;
  }
}
