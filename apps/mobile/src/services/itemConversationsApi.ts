import { apiRequest } from './apiClient';

export type ItemConversationStatus = 'open' | 'available' | 'unavailable' | 'closed';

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

export interface ItemConversationMessage {
  id: string;
  conversationId: string;
  senderUserId: string | null;
  senderRole: 'client' | 'merchant' | 'system';
  messageType: ItemConversationMessageType;
  body: string;
  wasMasked: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ItemConversationItemSummary {
  businessInventoryId: string;
  itemId: string;
  name: string;
  imageUrl: string | null;
  buyerPrice: number | null;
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

export interface ItemConversationSummary {
  id: string;
  businessInventoryId: string;
  itemId: string;
  businessId: string;
  businessLocationId: string;
  clientUserId: string;
  merchantUserId: string;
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
  item: ItemConversationItemSummary;
  createdAt: string;
  updatedAt: string;
}

export interface SimilarItemSummary {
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

export interface ItemPriceOffer {
  id: string;
  conversationId: string;
  businessInventoryId: string;
  itemId: string;
  currency: string;
  quantity: number;
  listedUnitPrice: number;
  /** Merchant listed-price basis (merchant view only; null on client view). */
  merchantListedUnitPrice: number | null;
  currentAmount: number;
  /** Offer converted to merchant listed-price basis (merchant view only; null on client view). */
  merchantAmount: number | null;
  merchantNetAmount: number | null;
  lastActorRole: 'client' | 'merchant';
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

export interface ItemNegotiatedPrice {
  id: string;
  offerId: string;
  conversationId: string;
  businessInventoryId: string;
  itemId: string;
  agreedUnitPrice: number;
  /** Agreed price in merchant listed-price basis (merchant view only; null on client view). */
  merchantAgreedUnitPrice: number | null;
  merchantNetAmount: number | null;
  currency: string;
  quantity: number;
  status: NegotiatedPriceStatus;
  expiresAt: string;
  consumedOrderId: string | null;
  consumedAt: string | null;
  createdAt: string;
}

export interface ItemConversationDetail {
  conversation: ItemConversationSummary;
  messages: ItemConversationMessage[];
  shopAverageResponseMinutes: number | null;
  similarItems: SimilarItemSummary[];
  negotiationEligible?: boolean;
  negotiationDisabledReason?: NegotiationEligibilityReason | null;
  activeOffer?: ItemPriceOffer | null;
  activeNegotiatedPrice?: ItemNegotiatedPrice | null;
  offerHistory?: ItemPriceOffer[];
}

export interface ItemAvailabilityMeta {
  businessInventoryId: string;
  isRestaurant: boolean;
  availabilityConfirmedAt: string | null;
  shopAverageResponseMinutes: number | null;
  existingConversationId: string | null;
  existingConversationStatus: ItemConversationStatus | null;
  negotiationEligible?: boolean;
  negotiationDisabledReason?: NegotiationEligibilityReason | null;
  activeOffer?: ItemPriceOffer | null;
  activeNegotiatedPrice?: ItemNegotiatedPrice | null;
}

export interface ListItemConversationsResponse {
  conversations: ItemConversationSummary[];
  counts: {
    all: number;
    unread: number;
    available: number;
    needsReply: number;
  };
}

export async function getItemAvailabilityMeta(
  inventoryId: string
): Promise<ItemAvailabilityMeta> {
  return apiRequest<ItemAvailabilityMeta>(
    `/item-conversations/item-meta/${inventoryId}`,
    { method: 'GET' }
  );
}

export async function createItemInquiry(params: {
  businessInventoryId: string;
  question?: string;
  note?: string;
}): Promise<{
  conversation: ItemConversationSummary;
  message: ItemConversationMessage;
  shopAverageResponseMinutes: number | null;
}> {
  return apiRequest('/item-conversations', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function listItemConversations(params?: {
  role?: 'client' | 'merchant';
  filter?: 'all' | 'unread' | 'available' | 'needs_reply';
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<ListItemConversationsResponse> {
  const qs = new URLSearchParams();
  if (params?.role) qs.set('role', params.role);
  if (params?.filter) qs.set('filter', params.filter);
  if (params?.search) qs.set('search', params.search);
  if (params?.limit != null) qs.set('limit', String(params.limit));
  if (params?.offset != null) qs.set('offset', String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<ListItemConversationsResponse>(`/item-conversations${suffix}`, {
    method: 'GET',
  });
}

export async function getItemConversationUnreadCount(): Promise<{
  clientUnreadCount: number;
  merchantUnreadCount: number;
  totalUnreadCount: number;
}> {
  return apiRequest('/item-conversations/unread-count', { method: 'GET' });
}

export async function getItemConversation(
  conversationId: string
): Promise<ItemConversationDetail> {
  return apiRequest<ItemConversationDetail>(
    `/item-conversations/${conversationId}`,
    { method: 'GET' }
  );
}

export async function sendItemConversationMessage(
  conversationId: string,
  body: string
): Promise<{
  message: ItemConversationMessage;
  conversation: ItemConversationSummary;
}> {
  return apiRequest(`/item-conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

export async function respondToItemInquiry(
  conversationId: string,
  params: {
    action: 'available' | 'unavailable';
    note?: string;
    markOutOfStock?: boolean;
  }
): Promise<{
  conversation: ItemConversationSummary;
  message: ItemConversationMessage;
  markedOutOfStock: boolean;
}> {
  return apiRequest(`/item-conversations/${conversationId}/respond`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function markItemConversationRead(
  conversationId: string
): Promise<void> {
  await apiRequest<void>(`/item-conversations/${conversationId}/read`, {
    method: 'POST',
  });
}


export async function proposePriceOffer(params: {
  businessInventoryId: string;
  amount: number;
  quantity?: number;
  note?: string;
}): Promise<{
  conversationId: string;
  offer: ItemPriceOffer;
  message: ItemConversationMessage;
  systemMessage: ItemConversationMessage | null;
  autoDeclined: boolean;
}> {
  return apiRequest('/item-conversations/offers', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function counterPriceOffer(
  offerId: string,
  params: { amount: number; note?: string }
): Promise<{
  offer: ItemPriceOffer;
  message: ItemConversationMessage;
  systemMessage: ItemConversationMessage | null;
  autoDeclined: boolean;
}> {
  return apiRequest(`/item-conversations/offers/${offerId}/counter`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function acceptPriceOffer(
  offerId: string,
  params?: { note?: string }
): Promise<{
  offer: ItemPriceOffer;
  negotiatedPrice: ItemNegotiatedPrice;
  message: ItemConversationMessage;
}> {
  return apiRequest(`/item-conversations/offers/${offerId}/accept`, {
    method: 'POST',
    body: JSON.stringify(params ?? {}),
  });
}

export async function declinePriceOffer(
  offerId: string,
  params?: { note?: string }
): Promise<{
  offer: ItemPriceOffer;
  message: ItemConversationMessage;
}> {
  return apiRequest(`/item-conversations/offers/${offerId}/decline`, {
    method: 'POST',
    body: JSON.stringify(params ?? {}),
  });
}

export async function listActiveNegotiatedPrices(): Promise<ItemNegotiatedPrice[]> {
  return apiRequest<ItemNegotiatedPrice[]>('/item-conversations/negotiated-prices/active', {
    method: 'GET',
  });
}

export const itemConversationsApi = {
  getItemAvailabilityMeta,
  proposePriceOffer,
  counterPriceOffer,
  acceptPriceOffer,
  declinePriceOffer,
  listActiveNegotiatedPrices,
  createItemInquiry,
  listItemConversations,
  getItemConversationUnreadCount,
  getItemConversation,
  sendItemConversationMessage,
  respondToItemInquiry,
  markItemConversationRead,
};
