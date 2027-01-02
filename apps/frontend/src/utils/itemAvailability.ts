const HOURS_24_MS = 24 * 60 * 60 * 1000;
const PENDING_KEY = 'rendasua.pending_item_inquiry.v1';
const PENDING_TTL_MS = 30 * 60 * 1000;

export type ItemConversationStatus = 'open' | 'available' | 'unavailable' | 'closed';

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
}

export interface ItemConversationMessage {
  id: string;
  conversationId: string;
  senderUserId: string | null;
  senderRole: 'client' | 'merchant' | 'system';
  messageType: string;
  body: string;
  wasMasked: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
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

export interface ItemConversationDetail {
  conversation: ItemConversationSummary;
  messages: ItemConversationMessage[];
  shopAverageResponseMinutes: number | null;
  similarItems: SimilarItemSummary[];
  negotiationEligible?: boolean;
  negotiationDisabledReason?: string | null;
  activeOffer?: WebItemPriceOffer | null;
  activeNegotiatedPrice?: WebItemNegotiatedPrice | null;
  offerHistory?: WebItemPriceOffer[];
}

import type { WebItemNegotiatedPrice, WebItemPriceOffer } from '../components/item-conversations/OfferThreadCards';

export interface ItemAvailabilityMeta {
  businessInventoryId: string;
  isRestaurant: boolean;
  availabilityConfirmedAt: string | null;
  shopAverageResponseMinutes: number | null;
  existingConversationId: string | null;
  existingConversationStatus: ItemConversationStatus | null;
  negotiationEligible?: boolean;
  negotiationDisabledReason?: string | null;
  activeOffer?: WebItemPriceOffer | null;
  activeNegotiatedPrice?: WebItemNegotiatedPrice | null;
}

export interface PendingWebItemInquiry {
  businessInventoryId: string;
  question: string;
  note: string;
  savedAt: number;
}

export function isAvailabilityConfirmedToday(
  confirmedAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!confirmedAt) return false;
  const ts = Date.parse(confirmedAt);
  if (!Number.isFinite(ts)) return false;
  const diff = now.getTime() - ts;
  return diff >= 0 && diff <= HOURS_24_MS;
}

export function formatShopResponseTime(
  minutes: number | null | undefined,
  lang = 'en'
): string | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return null;
  const isFr = lang.toLowerCase().startsWith('fr');
  if (minutes < 60) {
    const rounded = Math.max(5, Math.round(minutes / 5) * 5);
    return isFr
      ? `Cette boutique répond généralement en moins de ${rounded} min.`
      : `This shop usually answers within ${rounded} min.`;
  }
  const hours = Math.max(1, Math.round(minutes / 60));
  if (isFr) {
    return hours === 1
      ? 'Cette boutique répond généralement en moins d’1 heure.'
      : `Cette boutique répond généralement en moins de ${hours} heures.`;
  }
  return hours === 1
    ? 'This shop usually answers within 1 hour.'
    : `This shop usually answers within ${hours} hours.`;
}

const HINT_URL_RE = /(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|\b[a-z0-9-]+\.(?:com|net|org|cm|ga|cd|ca|fr)\b)/i;
const HINT_EMAIL_RE = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/;
const HINT_PHONE_RE = /(?:\+|\b00)?\d[\d\s().-]{6,16}\d\b/;

export function containsContactInfoHint(text: string): boolean {
  if (!text.trim()) return false;
  if (HINT_EMAIL_RE.test(text) || HINT_URL_RE.test(text)) return true;
  const phoneMatch = text.match(HINT_PHONE_RE);
  if (!phoneMatch) return false;
  const digits = phoneMatch[0].replace(/\D/g, '').length;
  if (digits < 7) return false;
  const after = text.slice((phoneMatch.index ?? 0) + phoneMatch[0].length);
  if (/^\s*(?:xaf|xof|fcfa|cfa|cdf|usd|cad|eur)\b/i.test(after)) return false;
  return true;
}

export function savePendingWebInquiry(inquiry: Omit<PendingWebItemInquiry, 'savedAt'>): void {
  try {
    sessionStorage.setItem(
      PENDING_KEY,
      JSON.stringify({ ...inquiry, savedAt: Date.now() })
    );
  } catch {
    // ignore storage errors
  }
}

export function loadPendingWebInquiry(): PendingWebItemInquiry | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingWebItemInquiry;
    if (!parsed?.businessInventoryId || Date.now() - parsed.savedAt > PENDING_TTL_MS) {
      sessionStorage.removeItem(PENDING_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingWebInquiry(): void {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // ignore
  }
}
