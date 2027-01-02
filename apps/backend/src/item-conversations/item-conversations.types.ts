export type ItemConversationStatus = 'open' | 'available' | 'unavailable' | 'closed';

export type ItemConversationSenderRole = 'client' | 'merchant' | 'system';

/**
 * Extensible message type enum.
 * Phase 1 uses: text, inquiry_asked, availability_confirmed,
 * availability_unavailable, conversation_closed.
 * Phase 2 price offers reserve: price_offer, price_counter, price_accepted, price_rejected.
 */
export type ItemConversationMessageType =
  | 'text'
  | 'inquiry_asked'
  | 'availability_confirmed'
  | 'availability_unavailable'
  | 'conversation_closed'
  | 'price_offer'
  | 'price_counter'
  | 'price_accepted'
  | 'price_rejected';

export interface ItemConversationMessageDto {
  id: string;
  conversationId: string;
  senderUserId: string | null;
  senderRole: ItemConversationSenderRole;
  messageType: ItemConversationMessageType;
  body: string;
  wasMasked: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ItemConversationItemSummaryDto {
  businessInventoryId: string;
  itemId: string;
  name: string;
  imageUrl: string | null;
  /** Buyer price (selling_price + commission) for client view; null on merchant view if not needed. */
  buyerPrice: number | null;
  /** Merchant selling price for merchant view; null on client view. */
  sellingPrice: number | null;
  currency: string;
  isActive: boolean;
  availableQuantity: number;
  availabilityConfirmedAt: string | null;
  businessId: string;
  businessName: string;
  locationId: string;
  locationName: string | null;
  locationCity: string | null;
}

export interface ItemConversationSummaryDto {
  id: string;
  businessInventoryId: string;
  itemId: string;
  businessId: string;
  businessLocationId: string;
  clientUserId: string;
  merchantUserId: string;
  /** First name only — merchants never receive client phone or email. */
  clientFirstName: string;
  status: ItemConversationStatus;
  inquiryOpenedAt: string;
  firstMerchantReplyAt: string | null;
  availabilityConfirmedAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  unreadCount: number;
  viewerRole: 'client' | 'merchant';
  item: ItemConversationItemSummaryDto;
  createdAt: string;
  updatedAt: string;
}

export interface SimilarItemDto {
  businessInventoryId: string;
  itemId: string;
  name: string;
  imageUrl: string | null;
  buyerPrice: number;
  currency: string;
  businessName: string;
  locationCity: string | null;
  availabilityConfirmedAt: string | null;
}

export interface ItemConversationDetailDto {
  conversation: ItemConversationSummaryDto;
  messages: ItemConversationMessageDto[];
  /** Null when the shop has no real response history yet (never invented). */
  shopAverageResponseMinutes: number | null;
  similarItems: SimilarItemDto[];
}

export interface ItemAvailabilityMetaDto {
  businessInventoryId: string;
  isRestaurant: boolean;
  availabilityConfirmedAt: string | null;
  /** Null when the shop has no real response history yet (never invented). */
  shopAverageResponseMinutes: number | null;
  existingConversationId: string | null;
  existingConversationStatus: ItemConversationStatus | null;
}

export interface CreateItemInquiryDto {
  businessInventoryId: string;
  question?: string;
  note?: string;
}

export interface SendItemConversationMessageDto {
  body: string;
}

export interface RespondToItemInquiryDto {
  action: 'available' | 'unavailable';
  note?: string;
  markOutOfStock?: boolean;
}

export interface ListItemConversationsResponseDto {
  conversations: ItemConversationSummaryDto[];
  counts: {
    all: number;
    unread: number;
    available: number;
    needsReply: number;
  };
}
