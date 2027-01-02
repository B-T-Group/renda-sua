import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ItemPriceNegotiationsService } from './item-price-negotiations.service';
import { maskContactInfo } from './contact-masking.util';
import { viewerPriceBody } from './viewer-price-message';
import {
  buildAvailabilityConfirmedPushCopy,
  buildAvailabilityUnavailablePushCopy,
  buildNewInquiryPushCopy,
  buildNewMessagePushCopy,
} from './item-conversations-push.messages';
import type {
  CreateItemInquiryDto,
  ItemAvailabilityMetaDto,
  ItemConversationDetailDto,
  ItemConversationItemSummaryDto,
  ItemConversationMessageDto,
  ItemConversationMessageType,
  ItemConversationSenderRole,
  ItemConversationStatus,
  ItemConversationSummaryDto,
  ListItemConversationsResponseDto,
  RespondToItemInquiryDto,
  SimilarItemDto,
} from './item-conversations.types';

export const MAX_DAILY_INQUIRIES_PER_CLIENT = 15;
const MAX_BODY_LENGTH = 1000;

/**
 * On-hand quantity that leaves sellable stock at 0 without wiping units already
 * reserved on open orders. Completion decrements both `quantity` and
 * `reserved_quantity`; setting on-hand to 0 while reserved > 0 goes negative.
 */
export function onHandQuantityForZeroAvailable(reservedQuantity: unknown): number {
  const reserved = Math.floor(Number(reservedQuantity) || 0);
  return reserved > 0 ? reserved : 0;
}

const DEFAULT_QUESTION = 'Is this still available?';
const PREVIEW_MAX_LEN = 120;

interface RawInventoryRow {
  id: string;
  item_id: string;
  business_location_id: string;
  selling_price: number;
  buyer_price?: number | null;
  client_price?: number | null;
  is_active: boolean;
  quantity: number;
  reserved_quantity?: number | null;
  computed_available_quantity?: number | null;
  availability_confirmed_at?: string | null;
  business_location: {
    id: string;
    name?: string | null;
    is_restaurant?: boolean | null;
    location_type?: string | null;
    business_id: string;
    address?: { city?: string | null } | null;
    business: {
      id: string;
      name: string;
      user_id: string;
    };
  };
  item: {
    id: string;
    name: string;
    currency?: string | null;
    is_cooked_food?: boolean | null;
    item_sub_category_id?: string | null;
    item_sub_category?: {
      id: string;
      item_category_id?: string | null;
    } | null;
    item_images?: Array<{
      image_url?: string | null;
      display_url?: string | null;
    }>;
  };
}

interface RawConversationRow {
  id: string;
  business_inventory_id: string;
  item_id: string;
  business_id: string;
  business_location_id: string;
  client_user_id: string;
  merchant_user_id: string;
  client_first_name: string;
  status: ItemConversationStatus;
  inquiry_opened_at: string;
  first_merchant_reply_at: string | null;
  availability_confirmed_at: string | null;
  reminder_sent_at: string | null;
  closed_at: string | null;
  close_reason: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  preview_messages?: Pick<
    RawMessageRow,
    'message_type' | 'body' | 'metadata'
  >[];
  client_last_read_at: string | null;
  merchant_last_read_at: string | null;
  client_unread_count: number;
  merchant_unread_count: number;
  created_at: string;
  updated_at: string;
  business_inventory?: {
    id: string;
    selling_price: number;
    buyer_price?: number | null;
    client_price?: number | null;
    is_active: boolean;
    computed_available_quantity?: number | null;
    availability_confirmed_at?: string | null;
  } | null;
  item?: {
    id: string;
    name: string;
    currency?: string | null;
    item_sub_category_id?: string | null;
    item_sub_category?: { item_category_id?: string | null } | null;
    item_images?: Array<{ image_url?: string | null; display_url?: string | null }>;
  } | null;
  business?: {
    id: string;
    name: string;
  } | null;
  business_location?: {
    id: string;
    name?: string | null;
    address?: { city?: string | null } | null;
  } | null;
}

interface RawMessageRow {
  id: string;
  conversation_id: string;
  sender_user_id: string | null;
  sender_role: ItemConversationSenderRole;
  message_type: ItemConversationMessageType;
  body: string;
  was_masked: boolean;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

const CONVERSATION_FIELDS = `
  id
  business_inventory_id
  item_id
  business_id
  business_location_id
  client_user_id
  merchant_user_id
  client_first_name
  status
  inquiry_opened_at
  first_merchant_reply_at
  availability_confirmed_at
  reminder_sent_at
  closed_at
  close_reason
  last_message_at
  last_message_preview
  client_last_read_at
  merchant_last_read_at
  client_unread_count
  merchant_unread_count
  created_at
  updated_at
  business_inventory {
    id
    selling_price
    buyer_price
    client_price
    is_active
    computed_available_quantity
    availability_confirmed_at
  }
  item {
    id
    name
    currency
    item_sub_category_id
    item_sub_category {
      item_category_id
    }
    item_images(limit: 1, order_by: { display_order: asc }) {
      image_url
      display_url
    }
  }
  business {
    id
    name
  }
  business_location {
    id
    name
    address {
      city
    }
  }
`;

function isRestaurantInventory(inv: RawInventoryRow): boolean {
  return (
    inv.business_location?.is_restaurant === true ||
    inv.business_location?.location_type === 'restaurant' ||
    inv.item?.is_cooked_food === true
  );
}

function truncatePreview(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= PREVIEW_MAX_LEN) return clean;
  return `${clean.slice(0, PREVIEW_MAX_LEN - 1)}…`;
}

@Injectable()
export class ItemConversationsService {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly negotiations?: ItemPriceNegotiationsService
  ) {}

  async getItemMeta(
    inventoryId: string,
    viewerUserId?: string
  ): Promise<ItemAvailabilityMetaDto> {
    const inv = await this.loadInventory(inventoryId);
    const isRestaurant = isRestaurantInventory(inv);
    const [shopAverageResponseMinutes, existing, negotiationMeta] = await Promise.all([
      this.getShopAverageResponseMinutes(inv.business_location.business_id),
      viewerUserId
        ? this.findConversationByClientAndInventory(viewerUserId, inventoryId)
        : Promise.resolve(null),
      this.negotiations
        ? this.negotiations.getItemNegotiationMeta(inventoryId, viewerUserId)
        : Promise.resolve(null),
    ]);

    return {
      businessInventoryId: inv.id,
      isRestaurant,
      availabilityConfirmedAt: inv.availability_confirmed_at ?? null,
      shopAverageResponseMinutes,
      existingConversationId: existing?.id ?? null,
      existingConversationStatus: existing?.status ?? null,
      ...(negotiationMeta ?? {}),
    };
  }

  async createInquiry(
    clientUserId: string,
    dto: CreateItemInquiryDto
  ): Promise<{
    conversation: ItemConversationSummaryDto;
    message: ItemConversationMessageDto;
    shopAverageResponseMinutes: number | null;
  }> {
    if (!dto.businessInventoryId?.trim()) {
      throw new BadRequestException('businessInventoryId is required');
    }

    const inv = await this.loadInventory(dto.businessInventoryId.trim());
    if (!inv.is_active) {
      throw new BadRequestException('This item is no longer active');
    }
    if (isRestaurantInventory(inv)) {
      throw new BadRequestException(
        'Availability questions are not available for restaurant menu items'
      );
    }

    const merchantUserId = inv.business_location.business.user_id;
    if (merchantUserId === clientUserId) {
      throw new ForbiddenException('You cannot ask about your own item');
    }

    // Rate limit 1: one open inquiry per (client, item)
    const existing = await this.findConversationByClientAndInventory(
      clientUserId,
      inv.id
    );
    if (existing && existing.status === 'open') {
      throw new ConflictException({
        code: 'OPEN_INQUIRY_EXISTS',
        message: 'You already have an open availability question for this item',
        conversationId: existing.id,
      });
    }

    // Rate limit 2: daily cap per client
    await this.assertDailyInquiryLimit(clientUserId);

    const questionRaw = (dto.question ?? DEFAULT_QUESTION).trim() || DEFAULT_QUESTION;
    const noteRaw = (dto.note ?? '').trim();
    const combinedRaw = noteRaw ? `${questionRaw}\n${noteRaw}` : questionRaw;
    if (combinedRaw.length > MAX_BODY_LENGTH) {
      throw new BadRequestException('Question is too long');
    }

    const masked = maskContactInfo(combinedRaw);
    const clientFirstName = await this.loadUserFirstName(clientUserId);
    const now = new Date().toISOString();
    const preview = truncatePreview(masked.text);

    let conversationRow: RawConversationRow;
    if (existing) {
      // Reopen existing conversation for this (client, inventory) pair
      const res = await this.hasura.executeMutation<{
        update_item_conversations_by_pk: RawConversationRow;
      }>(
        `mutation ReopenItemConversation(
          $id: uuid!
          $now: timestamptz!
          $preview: String!
          $clientFirstName: String!
        ) {
          update_item_conversations_by_pk(
            pk_columns: { id: $id }
            _set: {
              status: "open"
              client_first_name: $clientFirstName
              inquiry_opened_at: $now
              first_merchant_reply_at: null
              reminder_sent_at: null
              closed_at: null
              close_reason: null
              last_message_at: $now
              last_message_preview: $preview
              client_last_read_at: $now
              client_unread_count: 0
              updated_at: $now
            }
            _inc: { merchant_unread_count: 1 }
          ) {
            ${CONVERSATION_FIELDS}
          }
        }`,
        { id: existing.id, now, preview, clientFirstName }
      );
      conversationRow = res.update_item_conversations_by_pk;
    } else {
      const res = await this.hasura.executeMutation<{
        insert_item_conversations_one: RawConversationRow;
      }>(
        `mutation CreateItemConversation($object: item_conversations_insert_input!) {
          insert_item_conversations_one(object: $object) {
            ${CONVERSATION_FIELDS}
          }
        }`,
        {
          object: {
            business_inventory_id: inv.id,
            item_id: inv.item_id,
            business_id: inv.business_location.business_id,
            business_location_id: inv.business_location_id,
            client_user_id: clientUserId,
            merchant_user_id: merchantUserId,
            client_first_name: clientFirstName,
            status: 'open',
            inquiry_opened_at: now,
            last_message_at: now,
            last_message_preview: preview,
            client_last_read_at: now,
            client_unread_count: 0,
            merchant_unread_count: 1,
          },
        }
      );
      conversationRow = res.insert_item_conversations_one;
    }

    const messageRow = await this.insertMessage({
      conversationId: conversationRow.id,
      senderUserId: clientUserId,
      senderRole: 'client',
      messageType: 'inquiry_asked',
      body: masked.text,
      wasMasked: masked.wasMasked,
      metadata: masked.wasMasked ? { maskedKinds: masked.maskedKinds } : {},
    });

    const shopAverageResponseMinutes = await this.getShopAverageResponseMinutes(
      inv.business_location.business_id
    );

    // Notify merchant (push + in-app)
    const merchantLang = await this.loadUserPreferredLanguage(merchantUserId);
    const pushCopy = buildNewInquiryPushCopy({
      clientFirstName,
      itemName: inv.item.name,
      questionPreview: preview,
      preferredLanguage: merchantLang,
    });
    await this.notifications.sendItemConversationNotification({
      recipientUserId: merchantUserId,
      conversationId: conversationRow.id,
      messageType: 'ITEM_AVAILABILITY_INQUIRY',
      title: pushCopy.title,
      body: pushCopy.body,
      persona: 'business',
      event: 'inquiry_asked',
      idempotencyKey: `item_conv_inquiry:${messageRow.id}`,
    });

    return {
      conversation: this.toSummaryDto(conversationRow, 'client'),
      message: this.toMessageDto(messageRow),
      shopAverageResponseMinutes,
    };
  }

  async listConversations(
    userId: string,
    params: {
      role?: 'client' | 'merchant';
      filter?: 'all' | 'unread' | 'available' | 'needs_reply';
      search?: string;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<ListItemConversationsResponseDto> {
    const role = params.role === 'merchant' ? 'merchant' : 'client';
    const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const ownerWhere =
      role === 'merchant'
        ? { merchant_user_id: { _eq: userId } }
        : { client_user_id: { _eq: userId } };

    const res = await this.hasura.executeQuery<{
      item_conversations: RawConversationRow[];
    }>(
      `query ListItemConversations($where: item_conversations_bool_exp!, $limit: Int!, $offset: Int!) {
        item_conversations(
          where: $where
          order_by: { last_message_at: desc }
          limit: $limit
          offset: $offset
        ) {
          ${CONVERSATION_FIELDS}
          preview_messages: messages(order_by: [{ created_at: desc }, { id: desc }], limit: 1) {
            message_type
            body
            metadata
          }
        }
      }`,
      { where: ownerWhere, limit: 100, offset: 0 }
    );

    const allRows = res.item_conversations ?? [];
    const allDtos = allRows.map((row) => this.toSummaryDto(row, role));

    const counts = {
      all: allDtos.length,
      unread: allDtos.filter((c) => c.unreadCount > 0).length,
      available: allDtos.filter((c) => c.status === 'available').length,
      needsReply: allDtos.filter((c) => c.status === 'open').length,
    };

    let filtered = allDtos;
    if (params.filter === 'unread') {
      filtered = filtered.filter((c) => c.unreadCount > 0);
    } else if (params.filter === 'available') {
      filtered = filtered.filter((c) => c.status === 'available');
    } else if (params.filter === 'needs_reply') {
      filtered = filtered.filter((c) => c.status === 'open');
    }

    const q = (params.search ?? '').trim().toLowerCase();
    if (q) {
      filtered = filtered.filter(
        (c) =>
          c.item.name.toLowerCase().includes(q) ||
          c.item.businessName.toLowerCase().includes(q) ||
          c.clientFirstName.toLowerCase().includes(q) ||
          (c.lastMessagePreview ?? '').toLowerCase().includes(q)
      );
    }

    return {
      conversations: filtered.slice(offset, offset + limit),
      counts,
    };
  }

  async getUnreadCount(userId: string): Promise<{
    clientUnreadCount: number;
    merchantUnreadCount: number;
    totalUnreadCount: number;
  }> {
    const res = await this.hasura.executeQuery<{
      client_agg: { aggregate: { sum: { client_unread_count: number | null } | null } | null };
      merchant_agg: { aggregate: { sum: { merchant_unread_count: number | null } | null } | null };
    }>(
      `query ItemConversationUnreadCounts($userId: uuid!) {
        client_agg: item_conversations_aggregate(
          where: { client_user_id: { _eq: $userId }, client_unread_count: { _gt: 0 } }
        ) {
          aggregate { sum { client_unread_count } }
        }
        merchant_agg: item_conversations_aggregate(
          where: { merchant_user_id: { _eq: $userId }, merchant_unread_count: { _gt: 0 } }
        ) {
          aggregate { sum { merchant_unread_count } }
        }
      }`,
      { userId }
    );

    const clientUnreadCount = Number(res.client_agg?.aggregate?.sum?.client_unread_count ?? 0);
    const merchantUnreadCount = Number(res.merchant_agg?.aggregate?.sum?.merchant_unread_count ?? 0);
    return {
      clientUnreadCount,
      merchantUnreadCount,
      totalUnreadCount: clientUnreadCount + merchantUnreadCount,
    };
  }

  async getConversation(
    userId: string,
    conversationId: string
  ): Promise<ItemConversationDetailDto> {
    const row = await this.loadConversationOrThrow(conversationId);
    const viewerRole = this.resolveParticipantRole(row, userId);

    const [messages, shopAverageResponseMinutes, similarItems, negotiationState] = await Promise.all([
      this.loadMessages(conversationId),
      this.getShopAverageResponseMinutes(row.business_id),
      viewerRole === 'client' && (row.status === 'unavailable' || row.status === 'closed')
        ? this.loadSimilarItems(
            row.business_inventory_id,
            row.item?.item_sub_category_id ?? null,
            row.item?.item_sub_category?.item_category_id ?? null
          )
        : Promise.resolve([]),
      this.negotiations
        ? this.negotiations.getConversationNegotiationState({
            conversationId,
            businessInventoryId: row.business_inventory_id,
            viewerRole,
          })
        : Promise.resolve(null),
    ]);

    return {
      conversation: this.toSummaryDto(row, viewerRole),
      messages: messages.map((m) => this.toMessageDto(m, viewerRole)),
      shopAverageResponseMinutes,
      similarItems,
      ...(negotiationState
        ? {
            negotiationEligible: negotiationState.negotiationEligible,
            negotiationDisabledReason: negotiationState.negotiationDisabledReason,
            activeOffer: negotiationState.activeOffer,
            activeNegotiatedPrice: negotiationState.activeNegotiatedPrice,
            offerHistory: negotiationState.offerHistory,
          }
        : {}),
    };
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    rawBody: string
  ): Promise<{
    message: ItemConversationMessageDto;
    conversation: ItemConversationSummaryDto;
  }> {
    const trimmed = (rawBody ?? '').trim();
    if (!trimmed) {
      throw new BadRequestException('Message body cannot be empty');
    }
    if (trimmed.length > MAX_BODY_LENGTH) {
      throw new BadRequestException('Message is too long');
    }

    const row = await this.loadConversationOrThrow(conversationId);
    const senderRole = this.resolveParticipantRole(row, userId);

    if (row.status === 'closed') {
      throw new BadRequestException('This conversation is closed');
    }

    const masked = maskContactInfo(trimmed);
    const now = new Date().toISOString();
    const preview = truncatePreview(masked.text);

    const messageRow = await this.insertMessage({
      conversationId: row.id,
      senderUserId: userId,
      senderRole,
      messageType: 'text',
      body: masked.text,
      wasMasked: masked.wasMasked,
      metadata: masked.wasMasked ? { maskedKinds: masked.maskedKinds } : {},
    });

    const isMerchant = senderRole === 'merchant';
    const setFields: Record<string, unknown> = {
      last_message_at: now,
      last_message_preview: preview,
      updated_at: now,
    };
    if (isMerchant) {
      setFields.merchant_last_read_at = now;
      setFields.merchant_unread_count = 0;
      if (!row.first_merchant_reply_at) {
        setFields.first_merchant_reply_at = now;
      }
    } else {
      setFields.client_last_read_at = now;
      setFields.client_unread_count = 0;
    }

    const incFields = isMerchant
      ? { client_unread_count: 1 }
      : { merchant_unread_count: 1 };

    const updated = await this.hasura.executeMutation<{
      update_item_conversations_by_pk: RawConversationRow;
    }>(
      `mutation UpdateConvAfterMessage(
        $id: uuid!
        $set: item_conversations_set_input!
        $inc: item_conversations_inc_input!
      ) {
        update_item_conversations_by_pk(
          pk_columns: { id: $id }
          _set: $set
          _inc: $inc
        ) {
          ${CONVERSATION_FIELDS}
        }
      }`,
      { id: row.id, set: setFields, inc: incFields }
    );

    const recipientUserId = isMerchant ? row.client_user_id : row.merchant_user_id;
    const recipientPersona = isMerchant ? 'client' : 'business';
    const recipientLang = await this.loadUserPreferredLanguage(recipientUserId);
    const senderDisplayName = isMerchant
      ? row.business?.name ?? 'Shop'
      : row.client_first_name;

    const pushCopy = buildNewMessagePushCopy({
      senderDisplayName,
      itemName: row.item?.name ?? 'Item',
      bodyPreview: preview,
      preferredLanguage: recipientLang,
    });

    await this.notifications.sendItemConversationNotification({
      recipientUserId,
      conversationId: row.id,
      messageType: 'ITEM_CONVERSATION_MESSAGE',
      title: pushCopy.title,
      body: pushCopy.body,
      persona: recipientPersona,
      event: 'message',
      idempotencyKey: `item_conv_msg:${messageRow.id}`,
    });

    return {
      message: this.toMessageDto(messageRow),
      conversation: this.toSummaryDto(updated.update_item_conversations_by_pk, senderRole),
    };
  }

  async respondToInquiry(
    merchantUserId: string,
    conversationId: string,
    dto: RespondToItemInquiryDto
  ): Promise<{
    conversation: ItemConversationSummaryDto;
    message: ItemConversationMessageDto;
    markedOutOfStock: boolean;
  }> {
    if (dto.action !== 'available' && dto.action !== 'unavailable') {
      throw new BadRequestException('action must be available or unavailable');
    }

    const row = await this.loadConversationOrThrow(conversationId);
    if (row.merchant_user_id !== merchantUserId) {
      throw new ForbiddenException('Only the merchant can respond to availability inquiries');
    }
    if (row.status === 'closed') {
      throw new BadRequestException('This conversation is already closed');
    }

    const now = new Date().toISOString();
    const isAvailable = dto.action === 'available';
    const defaultNote = isAvailable
      ? 'Yes, this item is available.'
      : 'Sorry, this item is currently unavailable.';
    const rawNote = (dto.note ?? '').trim() || defaultNote;
    if (rawNote.length > MAX_BODY_LENGTH) {
      throw new BadRequestException('Response note is too long');
    }
    const masked = maskContactInfo(rawNote);
    const preview = truncatePreview(masked.text);
    const markOutOfStock = !isAvailable && dto.markOutOfStock === true;

    if (isAvailable) {
      await this.confirmInventoryAvailability(row.business_inventory_id, now);
    } else if (markOutOfStock) {
      await this.markInventoryOutOfStock(row.business_inventory_id);
    }

    const messageType: ItemConversationMessageType = isAvailable
      ? 'availability_confirmed'
      : 'availability_unavailable';

    const messageRow = await this.insertMessage({
      conversationId: row.id,
      senderUserId: merchantUserId,
      senderRole: 'merchant',
      messageType,
      body: masked.text,
      wasMasked: masked.wasMasked,
      metadata: {
        ...(markOutOfStock ? { markedOutOfStock: true } : {}),
        ...(masked.wasMasked ? { maskedKinds: masked.maskedKinds } : {}),
      },
    });

    const convSet: Record<string, unknown> = {
      status: isAvailable ? 'available' : 'unavailable',
      last_message_at: now,
      last_message_preview: preview,
      merchant_last_read_at: now,
      merchant_unread_count: 0,
      updated_at: now,
    };
    if (!row.first_merchant_reply_at) {
      convSet.first_merchant_reply_at = now;
    }
    if (isAvailable) {
      convSet.availability_confirmed_at = now;
    }

    const updated = await this.hasura.executeMutation<{
      update_item_conversations_by_pk: RawConversationRow;
    }>(
      `mutation UpdateConvAfterRespond(
        $id: uuid!
        $set: item_conversations_set_input!
      ) {
        update_item_conversations_by_pk(
          pk_columns: { id: $id }
          _set: $set
          _inc: { client_unread_count: 1 }
        ) {
          ${CONVERSATION_FIELDS}
        }
      }`,
      { id: row.id, set: convSet }
    );

    const clientLang = await this.loadUserPreferredLanguage(row.client_user_id);
    const businessName = row.business?.name ?? 'Shop';
    const itemName = row.item?.name ?? 'Item';
    const pushCopy = isAvailable
      ? buildAvailabilityConfirmedPushCopy({
          businessName,
          itemName,
          preferredLanguage: clientLang,
        })
      : buildAvailabilityUnavailablePushCopy({
          businessName,
          itemName,
          preferredLanguage: clientLang,
        });

    await this.notifications.sendItemConversationNotification({
      recipientUserId: row.client_user_id,
      conversationId: row.id,
      messageType: isAvailable
        ? 'ITEM_AVAILABILITY_CONFIRMED'
        : 'ITEM_AVAILABILITY_UNAVAILABLE',
      title: pushCopy.title,
      body: pushCopy.body,
      persona: 'client',
      event: isAvailable ? 'availability_confirmed' : 'availability_unavailable',
      idempotencyKey: `item_conv_respond:${messageRow.id}`,
    });

    return {
      conversation: this.toSummaryDto(updated.update_item_conversations_by_pk, 'merchant'),
      message: this.toMessageDto(messageRow),
      markedOutOfStock: markOutOfStock,
    };
  }

  async markRead(userId: string, conversationId: string): Promise<void> {
    const row = await this.loadConversationOrThrow(conversationId);
    const role = this.resolveParticipantRole(row, userId);
    const now = new Date().toISOString();

    const set =
      role === 'merchant'
        ? { merchant_last_read_at: now, merchant_unread_count: 0 }
        : { client_last_read_at: now, client_unread_count: 0 };

    await this.hasura.executeMutation(
      `mutation MarkItemConvRead($id: uuid!, $set: item_conversations_set_input!) {
        update_item_conversations_by_pk(pk_columns: { id: $id }, _set: $set) { id }
      }`,
      { id: row.id, set }
    );
  }

  /**
   * Computes real average response time in minutes for a business based on
   * answered inquiries. Returns null when there is no response history.
   */
  async getShopAverageResponseMinutes(businessId: string): Promise<number | null> {
    const res = await this.hasura.executeQuery<{
      item_conversations: Array<{
        inquiry_opened_at: string;
        first_merchant_reply_at: string | null;
      }>;
    }>(
      `query ShopResponseHistory($businessId: uuid!) {
        item_conversations(
          where: {
            business_id: { _eq: $businessId }
            first_merchant_reply_at: { _is_null: false }
          }
          order_by: { first_merchant_reply_at: desc }
          limit: 50
        ) {
          inquiry_opened_at
          first_merchant_reply_at
        }
      }`,
      { businessId }
    );

    const rows = (res.item_conversations ?? []).filter((r) => r.first_merchant_reply_at);
    if (rows.length === 0) return null;

    let totalMs = 0;
    let validCount = 0;
    for (const r of rows) {
      const opened = Date.parse(r.inquiry_opened_at);
      if (!r.first_merchant_reply_at) continue;
      const replied = Date.parse(r.first_merchant_reply_at);
      if (Number.isFinite(opened) && Number.isFinite(replied) && replied >= opened) {
        totalMs += replied - opened;
        validCount++;
      }
    }
    if (validCount === 0) return null;
    return Math.max(1, Math.round(totalMs / validCount / 60000));
  }

  async loadSimilarItems(
    excludeInventoryId: string,
    subCategoryId: string | null,
    categoryId: string | null
  ): Promise<SimilarItemDto[]> {
    if (!subCategoryId && !categoryId) return [];

    const where: Record<string, unknown> = {
      id: { _neq: excludeInventoryId },
      is_active: { _eq: true },
      quantity: { _gt: 0 },
      item: {
        is_active: { _eq: true },
        moderation_status: { _eq: 'approved' },
        is_cooked_food: { _eq: false },
        ...(subCategoryId
          ? { item_sub_category_id: { _eq: subCategoryId } }
          : { item_sub_category: { item_category_id: { _eq: categoryId } } }),
      },
      business_location: {
        is_active: { _eq: true },
        is_restaurant: { _eq: false },
      },
    };

    const res = await this.hasura.executeQuery<{
      business_inventory: Array<{
        id: string;
        item_id: string;
        selling_price: number;
        buyer_price?: number | null;
        client_price?: number | null;
        availability_confirmed_at?: string | null;
        item: {
          id: string;
          name: string;
          currency?: string | null;
          item_images?: Array<{ image_url?: string | null; display_url?: string | null }>;
        };
        business_location: {
          address?: { city?: string | null } | null;
          business: { name: string };
        };
      }>;
    }>(
      `query SimilarInventoryItems($where: business_inventory_bool_exp!) {
        business_inventory(
          where: $where
          order_by: [{ availability_confirmed_at: desc_nulls_last }, { updated_at: desc }]
          limit: 6
        ) {
          id
          item_id
          selling_price
          buyer_price
          client_price
          availability_confirmed_at
          item {
            id
            name
            currency
            item_images(limit: 1, order_by: { display_order: asc }) {
              image_url
              display_url
            }
          }
          business_location {
            address { city }
            business { name }
          }
        }
      }`,
      { where }
    );

    const rows = res.business_inventory ?? [];
    if (rows.length === 0 && subCategoryId && categoryId) {
      // Fallback to broader category if subcategory had no other active items
      return this.loadSimilarItems(excludeInventoryId, null, categoryId);
    }

    return rows.map((r) => {
      const img = r.item.item_images?.[0];
      return {
        businessInventoryId: r.id,
        itemId: r.item_id,
        name: r.item.name,
        imageUrl: img?.display_url ?? img?.image_url ?? null,
        buyerPrice: Number(r.client_price ?? r.buyer_price ?? r.selling_price ?? 0),
        currency: r.item.currency ?? 'XAF',
        businessName: r.business_location.business.name,
        locationCity: r.business_location.address?.city ?? null,
        availabilityConfirmedAt: r.availability_confirmed_at ?? null,
      };
    });
  }

  private resolveParticipantRole(
    row: RawConversationRow,
    userId: string
  ): 'client' | 'merchant' {
    if (row.client_user_id === userId) return 'client';
    if (row.merchant_user_id === userId) return 'merchant';
    throw new ForbiddenException('You are not a participant in this conversation');
  }

  private async assertDailyInquiryLimit(clientUserId: string): Promise<void> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const res = await this.hasura.executeQuery<{
      item_conversations_aggregate: { aggregate: { count: number } | null };
    }>(
      `query ClientDailyInquiries($clientUserId: uuid!, $since: timestamptz!) {
        item_conversations_aggregate(
          where: {
            client_user_id: { _eq: $clientUserId }
            inquiry_opened_at: { _gte: $since }
          }
        ) {
          aggregate { count }
        }
      }`,
      { clientUserId, since }
    );

    const count = Number(res.item_conversations_aggregate?.aggregate?.count ?? 0);
    if (count >= MAX_DAILY_INQUIRIES_PER_CLIENT) {
      throw new HttpException(
        'You have reached the daily limit for availability questions. Please try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  private async loadInventory(inventoryId: string): Promise<RawInventoryRow> {
    const res = await this.hasura.executeQuery<{
      business_inventory_by_pk: RawInventoryRow | null;
    }>(
      `query LoadInventoryForInquiry($id: uuid!) {
        business_inventory_by_pk(id: $id) {
          id
          item_id
          business_location_id
          selling_price
          buyer_price
          client_price
          is_active
          quantity
          reserved_quantity
          computed_available_quantity
          availability_confirmed_at
          business_location {
            id
            name
            is_restaurant
            location_type
            business_id
            address { city }
            business {
              id
              name
              user_id
            }
          }
          item {
            id
            name
            currency
            is_cooked_food
            item_sub_category_id
            item_sub_category {
              id
              item_category_id
            }
            item_images(limit: 1, order_by: { display_order: asc }) {
              image_url
              display_url
            }
          }
        }
      }`,
      { id: inventoryId }
    );
    if (!res.business_inventory_by_pk) {
      throw new NotFoundException('Item not found');
    }
    return res.business_inventory_by_pk;
  }

  private async confirmInventoryAvailability(
    inventoryId: string,
    now: string
  ): Promise<void> {
    await this.hasura.executeMutation(
      `mutation ConfirmInventoryAvailability($id: uuid!, $now: timestamptz!) {
        update_business_inventory_by_pk(
          pk_columns: { id: $id }
          _set: { availability_confirmed_at: $now }
        ) { id }
      }`,
      { id: inventoryId, now }
    );
  }

  /**
   * Zeros sellable stock while keeping on-hand equal to reserved units so
   * later order completion does not drive quantity negative.
   */
  private async markInventoryOutOfStock(inventoryId: string): Promise<void> {
    // Compare-and-set so a reservation, cancellation, or completion between the
    // read and the write cannot leave an incorrect on-hand quantity.
    for (let attempt = 0; attempt < 3; attempt++) {
      const inv = await this.loadInventory(inventoryId);
      const quantity = onHandQuantityForZeroAvailable(inv.reserved_quantity);
      const where = {
        id: { _eq: inventoryId },
        reserved_quantity:
          inv.reserved_quantity == null
            ? { _is_null: true }
            : { _eq: Number(inv.reserved_quantity) },
        quantity: { _eq: inv.quantity },
      };
      const result = await this.hasura.executeMutation<{
        update_business_inventory: { affected_rows: number } | null;
      }>(
        `mutation MarkInventoryOutOfStock(
          $where: business_inventory_bool_exp!
          $quantity: Int!
        ) {
          update_business_inventory(
            where: $where
            _set: { quantity: $quantity }
          ) { affected_rows }
        }`,
        { where, quantity }
      );
      if (result?.update_business_inventory?.affected_rows === 1) {
        return;
      }
    }
    throw new ConflictException(
      'Inventory changed while marking this item out of stock. Please try again.'
    );
  }

  private async findConversationByClientAndInventory(
    clientUserId: string,
    businessInventoryId: string
  ): Promise<RawConversationRow | null> {
    const res = await this.hasura.executeQuery<{
      item_conversations: RawConversationRow[];
    }>(
      `query FindClientItemConversation($clientUserId: uuid!, $businessInventoryId: uuid!) {
        item_conversations(
          where: {
            client_user_id: { _eq: $clientUserId }
            business_inventory_id: { _eq: $businessInventoryId }
          }
          limit: 1
        ) {
          ${CONVERSATION_FIELDS}
        }
      }`,
      { clientUserId, businessInventoryId }
    );
    return res.item_conversations?.[0] ?? null;
  }

  private async loadConversationOrThrow(id: string): Promise<RawConversationRow> {
    const res = await this.hasura.executeQuery<{
      item_conversations_by_pk: RawConversationRow | null;
    }>(
      `query GetItemConversationByPk($id: uuid!) {
        item_conversations_by_pk(id: $id) {
          ${CONVERSATION_FIELDS}
        }
      }`,
      { id }
    );
    if (!res.item_conversations_by_pk) {
      throw new NotFoundException('Conversation not found');
    }
    return res.item_conversations_by_pk;
  }

  private async loadMessages(conversationId: string): Promise<RawMessageRow[]> {
    const res = await this.hasura.executeQuery<{
      item_conversation_messages: RawMessageRow[];
    }>(
      `query LoadItemConversationMessages($conversationId: uuid!) {
        item_conversation_messages(
          where: { conversation_id: { _eq: $conversationId } }
          order_by: { created_at: asc }
          limit: 200
        ) {
          id
          conversation_id
          sender_user_id
          sender_role
          message_type
          body
          was_masked
          metadata
          created_at
        }
      }`,
      { conversationId }
    );
    return res.item_conversation_messages ?? [];
  }

  async insertMessage(params: {
    conversationId: string;
    senderUserId: string | null;
    senderRole: ItemConversationSenderRole;
    messageType: ItemConversationMessageType;
    body: string;
    wasMasked: boolean;
    metadata?: Record<string, unknown>;
  }): Promise<RawMessageRow> {
    const res = await this.hasura.executeMutation<{
      insert_item_conversation_messages_one: RawMessageRow;
    }>(
      `mutation InsertItemConversationMessage($object: item_conversation_messages_insert_input!) {
        insert_item_conversation_messages_one(object: $object) {
          id
          conversation_id
          sender_user_id
          sender_role
          message_type
          body
          was_masked
          metadata
          created_at
        }
      }`,
      {
        object: {
          conversation_id: params.conversationId,
          sender_user_id: params.senderUserId,
          sender_role: params.senderRole,
          message_type: params.messageType,
          body: params.body,
          was_masked: params.wasMasked,
          metadata: params.metadata ?? {},
        },
      }
    );
    return res.insert_item_conversation_messages_one;
  }

  private async loadUserFirstName(userId: string): Promise<string> {
    const res = await this.hasura.executeQuery<{
      users_by_pk: { first_name?: string | null } | null;
    }>(
      `query LoadUserFirstName($id: uuid!) {
        users_by_pk(id: $id) { first_name }
      }`,
      { id: userId }
    );
    const first = (res.users_by_pk?.first_name ?? '').trim();
    return first || 'Client';
  }

  async loadUserPreferredLanguage(userId: string): Promise<string | null> {
    const res = await this.hasura.executeQuery<{
      users_by_pk: { preferred_language?: string | null } | null;
    }>(
      `query LoadUserLang($id: uuid!) {
        users_by_pk(id: $id) { preferred_language }
      }`,
      { id: userId }
    );
    return res.users_by_pk?.preferred_language ?? null;
  }

  private toSummaryDto(
    row: RawConversationRow,
    viewerRole: 'client' | 'merchant'
  ): ItemConversationSummaryDto {
    const inv = row.business_inventory;
    const img = row.item?.item_images?.[0];
    const buyerPrice =
      inv != null
        ? Number(inv.client_price ?? inv.buyer_price ?? inv.selling_price ?? 0)
        : null;
    const sellingPrice = inv != null ? Number(inv.selling_price ?? 0) : null;

    const item: ItemConversationItemSummaryDto = {
      businessInventoryId: row.business_inventory_id,
      itemId: row.item_id,
      name: row.item?.name ?? 'Item',
      imageUrl: img?.display_url ?? img?.image_url ?? null,
      // Business screens never see client service fee; expose buyerPrice to client and sellingPrice to merchant.
      buyerPrice: viewerRole === 'client' ? buyerPrice : null,
      sellingPrice: viewerRole === 'merchant' ? sellingPrice : null,
      currency: row.item?.currency ?? 'XAF',
      isActive: inv?.is_active ?? true,
      availableQuantity: Number(inv?.computed_available_quantity ?? 0),
      availabilityConfirmedAt:
        inv?.availability_confirmed_at ?? row.availability_confirmed_at ?? null,
      businessId: row.business_id,
      businessName: row.business?.name ?? 'Shop',
      locationId: row.business_location_id,
      locationName: row.business_location?.name ?? null,
      locationCity: row.business_location?.address?.city ?? null,
    };

    return {
      id: row.id,
      businessInventoryId: row.business_inventory_id,
      itemId: row.item_id,
      businessId: row.business_id,
      businessLocationId: row.business_location_id,
      clientUserId: row.client_user_id,
      merchantUserId: row.merchant_user_id,
      clientFirstName: row.client_first_name,
      status: row.status,
      inquiryOpenedAt: row.inquiry_opened_at,
      firstMerchantReplyAt: row.first_merchant_reply_at,
      availabilityConfirmedAt: row.availability_confirmed_at,
      closedAt: row.closed_at,
      closeReason: row.close_reason,
      lastMessageAt: row.last_message_at,
      lastMessagePreview:
        row.last_message_preview != null &&
        row.preview_messages?.[0] &&
        truncatePreview(row.preview_messages[0].body) ===
          row.last_message_preview
          ? truncatePreview(
              viewerPriceBody(row.preview_messages[0], viewerRole)
            )
          : row.last_message_preview,
      unreadCount:
        viewerRole === 'merchant'
          ? Number(row.merchant_unread_count ?? 0)
          : Number(row.client_unread_count ?? 0),
      viewerRole,
      item,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toMessageDto(
    row: RawMessageRow,
    viewerRole?: 'client' | 'merchant'
  ): ItemConversationMessageDto {
    const rawMeta = { ...(row.metadata ?? {}) };
    if (viewerRole === 'client') {
      delete rawMeta.merchantAmount;
      delete rawMeta.merchantListedUnitPrice;
      delete rawMeta.merchantAgreedUnitPrice;
    }
    return {
      id: row.id,
      conversationId: row.conversation_id,
      senderUserId: row.sender_user_id,
      senderRole: row.sender_role,
      messageType: row.message_type,
      body: viewerPriceBody(row, viewerRole),
      wasMasked: Boolean(row.was_masked),
      metadata: rawMeta,
      createdAt: row.created_at,
    };
  }
}
