export type ItemConversationStatus = 'open' | 'available' | 'unavailable' | 'closed';

export type ItemConversationSenderRole = 'client' | 'merchant' | 'system';

/**
 * Extensible message type enum.
 * Phase 1 uses: text, inquiry_asked, availability_confirmed,
 * availability_unavailable, conversation_closed.
 * Phase 2 price offers use: price_offer, price_counter, price_accepted,
 * price_rejected, price_expired.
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
  | 'price_rejected'
  | 'price_expired';

export type ItemOfferStatus =
  | 'pending'
  | 'countered'
  | 'accepted'
  | 'declined'
  | 'auto_declined'
  | 'expired';

export type NegotiatedPriceStatus = 'active' | 'consumed' | 'expired' | 'cancelled';

export type NegotiationEligibilityReason =
  | 'restaurant_excluded'
  | 'market_disabled'
  | 'item_disabled'
  | 'item_enabled'
  | 'location_default'
  | 'location_disabled';

export interface NegotiationEligibilityResult {
  eligible: boolean;
  reason: NegotiationEligibilityReason;
}

export interface ItemPriceOfferDto {
  id: string;
  conversationId: string;
  businessInventoryId: string;
  itemId: string;
  currency: string;
  quantity: number;
  listedUnitPrice: number;
  /** Merchant's listed-price basis (merchant view only; null on client view). */
  merchantListedUnitPrice: number | null;
  currentAmount: number;
  /** Offer converted to merchant's listed-price basis (merchant view only; null on client view). */
  merchantAmount: number | null;
  /**
   * Estimated merchant net unit price for this offer (shown ONLY to the merchant;
   * always null on client views; never includes client service fee).
   */
  merchantNetAmount: number | null;
  lastActorRole: 'client' | 'merchant';
  /** True when the current viewer is allowed to accept or counter this offer. */
  canRespond: boolean;
  counterCount: number;
  maxCounters: number;
  status: ItemOfferStatus;
  expiresAt: string;
  respondedAt: string | null;
  acceptedAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemNegotiatedPriceDto {
  id: string;
  offerId: string;
  conversationId: string;
  businessInventoryId: string;
  itemId: string;
  agreedUnitPrice: number;
  /** Agreed price in merchant's listed-price basis (merchant view only; null on client view). */
  merchantAgreedUnitPrice: number | null;
  /** Estimated merchant net unit price (merchant view only; null on client view). */
  merchantNetAmount: number | null;
  currency: string;
  quantity: number;
  status: NegotiatedPriceStatus;
  expiresAt: string;
  consumedOrderId: string | null;
  consumedAt: string | null;
  createdAt: string;
}

export interface CreatePriceOfferDto {
  businessInventoryId: string;
  amount: number;
  quantity?: number;
  note?: string;
}

export interface CounterPriceOfferDto {
  amount: number;
  note?: string;
}

export interface RespondPriceOfferDto {
  note?: string;
}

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
  negotiationEligible?: boolean;
  negotiationDisabledReason?: NegotiationEligibilityReason | null;
  activeOffer?: ItemPriceOfferDto | null;
  activeNegotiatedPrice?: ItemNegotiatedPriceDto | null;
  offerHistory?: ItemPriceOfferDto[];
}

export interface ItemAvailabilityMetaDto {
  businessInventoryId: string;
  isRestaurant: boolean;
  availabilityConfirmedAt: string | null;
  /** Null when the shop has no real response history yet (never invented). */
  shopAverageResponseMinutes: number | null;
  existingConversationId: string | null;
  existingConversationStatus: ItemConversationStatus | null;
  negotiationEligible?: boolean;
  negotiationDisabledReason?: NegotiationEligibilityReason | null;
  activeOffer?: ItemPriceOfferDto | null;
  activeNegotiatedPrice?: ItemNegotiatedPriceDto | null;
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
