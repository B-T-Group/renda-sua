import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { resolveItemCountry } from '../mobile-payments/item-country.util';
import { NotificationsService } from '../notifications/notifications.service';
import { maskContactInfo } from './contact-masking.util';
import type {
  CounterPriceOfferDto,
  CreatePriceOfferDto,
  ItemConversationMessageDto,
  ItemConversationMessageType,
  ItemNegotiatedPriceDto,
  ItemOfferStatus,
  ItemPriceOfferDto,
  NegotiationEligibilityResult,
  RespondPriceOfferDto,
} from './item-conversations.types';
import {
  buildAutoDeclinedSystemMessage,
  buildOfferAcceptedPushCopy,
  buildOfferCounteredPushCopy,
  buildOfferDeclinedPushCopy,
  buildOfferProposedPushCopy,
  formatOfferPrice,
} from './price-negotiation-push.messages';
import {
  MAX_DAILY_OFFERS_PER_CLIENT,
  MAX_NEGOTIATION_COUNTERS,
  NEGOTIATED_PRICE_HOLD_HOURS,
  OFFER_EXPIRY_HOURS,
  PRICE_NEGOTIATION_MARKET_CONFIG_KEY,
  assertValidOfferTransition,
  computeBuyerPriceFromMerchantOffer,
  computeMerchantBasisForBuyerOffer,
  computeMerchantNetForOffer,
  isOfferBelowMinimum,
  resolveNegotiationEligibility,
  validateOfferAmount,
} from './price-negotiation.util';

const MAX_NOTE_LENGTH = 500;
const PREVIEW_MAX_LEN = 120;

interface RawNegotiationInventory {
  id: string;
  item_variant_id?: string | null;
  item_id: string;
  business_location_id: string;
  selling_price: number;
  buyer_price?: number | null;
  client_price?: number | null;
  commission_bps?: number | null;
  is_active: boolean;
  quantity: number;
  computed_available_quantity?: number | null;
  business_location: {
    id: string;
    name?: string | null;
    is_restaurant?: boolean | null;
    location_type?: string | null;
    negotiation_enabled?: boolean | null;
    commission_pricing_mode?: string | null;
    business_id: string;
    address?: { country?: string | null; city?: string | null } | null;
    business: {
      id: string;
      name: string;
      user_id: string;
      user?: { country?: string | null } | null;
    };
  };
  item: {
    id: string;
    name: string;
    currency?: string | null;
    is_cooked_food?: boolean | null;
    negotiation_enabled?: boolean | null;
    min_negotiable_price?: number | null;
    max_order_quantity?: number | null;
  };
}

interface RawOfferRow {
  id: string;
  conversation_id: string;
  business_inventory_id: string;
  negotiated_inventory_id?: string | null;
  item_variant_id?: string | null;
  item_id: string;
  business_id: string;
  business_location_id: string;
  client_user_id: string;
  merchant_user_id: string;
  currency: string;
  quantity: number;
  listed_unit_price: number;
  merchant_listed_unit_price?: number | null;
  current_amount: number;
  merchant_amount?: number | null;
  last_actor_role: 'client' | 'merchant';
  counter_count: number;
  status: ItemOfferStatus;
  expires_at: string;
  responded_at: string | null;
  accepted_at: string | null;
  declined_at: string | null;
  decline_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface RawNegotiatedPriceRow {
  id: string;
  offer_id: string;
  conversation_id: string;
  business_inventory_id: string;
  negotiated_inventory_id?: string | null;
  item_variant_id?: string | null;
  item_id: string;
  business_id: string;
  business_location_id: string;
  client_user_id: string;
  merchant_user_id: string;
  agreed_unit_price: number;
  merchant_agreed_unit_price?: number | null;
  currency: string;
  quantity: number;
  status: 'active' | 'consumed' | 'expired' | 'cancelled';
  expires_at: string;
  consumed_order_id: string | null;
  consumed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CheckoutNegotiatedPriceHold {
  id: string;
  offerId: string;
  businessInventoryId: string;
  negotiatedInventoryId: string | null;
  itemVariantId: string | null;
  agreedUnitPrice: number;
  currency: string;
  quantity: number;
  status: 'active' | 'consumed' | 'expired' | 'cancelled';
  expiresAt: string;
}

const OFFER_FIELDS = `
  id
  conversation_id
  business_inventory_id
  negotiated_inventory_id
  item_variant_id
  item_id
  business_id
  business_location_id
  client_user_id
  merchant_user_id
  currency
  quantity
  listed_unit_price
  merchant_listed_unit_price
  current_amount
  merchant_amount
  last_actor_role
  counter_count
  status
  expires_at
  responded_at
  accepted_at
  declined_at
  decline_reason
  created_at
  updated_at
`;

const NEGOTIATED_PRICE_FIELDS = `
  id
  offer_id
  conversation_id
  business_inventory_id
  negotiated_inventory_id
  item_variant_id
  item_id
  business_id
  business_location_id
  client_user_id
  merchant_user_id
  agreed_unit_price
  merchant_agreed_unit_price
  currency
  quantity
  status
  expires_at
  consumed_order_id
  consumed_at
  created_at
  updated_at
`;

function isRestaurantInventory(inv: {
  business_location?: {
    is_restaurant?: boolean | null;
    location_type?: string | null;
  } | null;
  item?: { is_cooked_food?: boolean | null } | null;
}): boolean {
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

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('Uniqueness violation') ||
    msg.includes('duplicate key value') ||
    msg.includes('uq_item_price_offers_one_open_per_client_item') ||
    msg.includes('uq_item_negotiated_prices_one_active')
  );
}

@Injectable()
export class ItemPriceNegotiationsService {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService
  ) {}

  /**
   * Checks whether price negotiation is enabled for a market (country).
   * Stored in application_configurations with config_key = 'price_negotiation_enabled'
   * and country_code = ISO alpha-2. Defaults to false when absent or inactive.
   */
  async isMarketNegotiationEnabled(
    countryCode: string | null | undefined
  ): Promise<boolean> {
    const normalized = resolveItemCountry(countryCode, null);
    if (!normalized) return false;

    const res = await this.hasura.executeQuery<{
      application_configurations: Array<{ boolean_value?: boolean | null }>;
    }>(
      `query IsMarketNegotiationEnabled($key: String!, $country: String!) {
        application_configurations(
          where: {
            config_key: { _eq: $key }
            country_code: { _eq: $country }
            status: { _eq: "active" }
          }
          limit: 1
        ) {
          boolean_value
        }
      }`,
      { key: PRICE_NEGOTIATION_MARKET_CONFIG_KEY, country: normalized }
    );

    return res.application_configurations?.[0]?.boolean_value === true;
  }

  /**
   * Resolves price negotiation eligibility for an inventory item using the strict
   * Market -> Location -> Item precedence (restaurants always excluded).
   */
  async checkInventoryEligibility(inv: {
    business_location?: {
      is_restaurant?: boolean | null;
      location_type?: string | null;
      negotiation_enabled?: boolean | null;
      address?: { country?: string | null } | null;
      business?: { user?: { country?: string | null } | null } | null;
    } | null;
    item?: {
      is_cooked_food?: boolean | null;
      negotiation_enabled?: boolean | null;
    } | null;
  }): Promise<NegotiationEligibilityResult> {
    const isRestaurant = isRestaurantInventory(inv);
    if (isRestaurant) {
      return resolveNegotiationEligibility({
        isRestaurant: true,
        marketEnabled: false,
        locationNegotiationEnabled: false,
        itemNegotiationEnabled: null,
      });
    }

    const countryCode = resolveItemCountry(
      inv.business_location?.address?.country,
      inv.business_location?.business?.user?.country
    );
    const marketEnabled = await this.isMarketNegotiationEnabled(countryCode);

    return resolveNegotiationEligibility({
      isRestaurant: false,
      marketEnabled,
      locationNegotiationEnabled:
        inv.business_location?.negotiation_enabled === true,
      itemNegotiationEnabled: inv.item?.negotiation_enabled ?? null,
    });
  }

  async checkInventoryEligibilityById(
    businessInventoryId: string
  ): Promise<NegotiationEligibilityResult> {
    const inv = await this.loadInventory(businessInventoryId);
    return this.checkInventoryEligibility(inv);
  }

  /**
   * Client proposes a price for a negotiable item (creates or reuses item conversation).
   */
  async proposeOffer(
    clientUserId: string,
    dto: CreatePriceOfferDto
  ): Promise<{
    conversationId: string;
    offer: ItemPriceOfferDto;
    message: ItemConversationMessageDto;
    systemMessage: ItemConversationMessageDto | null;
    autoDeclined: boolean;
  }> {
    const inventoryId = dto.businessInventoryId?.trim();
    if (!inventoryId) {
      throw new BadRequestException('businessInventoryId is required');
    }

    const inv = await this.loadInventory(inventoryId);
    if (!inv.is_active) {
      throw new BadRequestException('This item is no longer active');
    }

    const merchantUserId = inv.business_location.business.user_id;
    if (merchantUserId === clientUserId) {
      throw new BadRequestException('You cannot negotiate on your own item');
    }

    const eligibility = await this.checkInventoryEligibility(inv);
    if (!eligibility.eligible) {
      throw new BadRequestException(
        this.eligibilityErrorMessage(eligibility.reason)
      );
    }

    await this.assertOfferRateLimit(clientUserId);

    const quantity = dto.quantity == null ? 1 : Number(dto.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new BadRequestException('Quantity must be a positive integer');
    }
    if (
      inv.item.max_order_quantity != null &&
      quantity > inv.item.max_order_quantity
    ) {
      throw new BadRequestException(
        `Requested quantity exceeds maximum order quantity (${inv.item.max_order_quantity})`
      );
    }
    const availableQty = Number(
      inv.computed_available_quantity ?? inv.quantity ?? 0
    );
    if (availableQty > 0 && quantity > availableQty) {
      throw new BadRequestException(
        `Requested quantity exceeds available stock (${availableQty})`
      );
    }

    const currency = (inv.item.currency ?? 'XAF').trim().toUpperCase();
    const listedBuyerPrice = Number(
      inv.client_price ?? inv.buyer_price ?? inv.selling_price ?? 0
    );
    if (!(listedBuyerPrice > 0)) {
      throw new BadRequestException('Item does not have a valid listed price');
    }

    const amount = validateOfferAmount({
      amount: dto.amount,
      listedUnitPrice: listedBuyerPrice,
      currency,
    });

    const now = new Date();
    const nowIso = now.toISOString();

    // Prevent proposing a new offer while client already holds an active agreed price
    const activeHold = await this.findActiveNegotiatedPrice(
      clientUserId,
      inv.id,
      now
    );
    if (activeHold) {
      throw new ConflictException(
        'You already have an accepted price for this item'
      );
    }

    // Expire any stale unswept open offers for this client+inventory so partial unique index never blocks a valid new offer
    await this.hasura.executeMutation(
      `mutation ExpireStaleOffersBeforeInsert(
        $clientUserId: uuid!
        $inventoryId: uuid!
        $now: timestamptz!
      ) {
        update_item_price_offers(
          where: {
            client_user_id: { _eq: $clientUserId }
            business_inventory_id: { _eq: $inventoryId }
            status: { _in: ["pending", "countered"] }
            expires_at: { _lte: $now }
          }
          _set: {
            status: "expired"
            decline_reason: "expired"
            declined_at: $now
            updated_at: $now
          }
        ) { affected_rows }
      }`,
      { clientUserId, inventoryId: inv.id, now: nowIso }
    );

    // Prevent duplicate open offers per client per item (also enforced by partial unique index)
    const openOffer = await this.findOpenOffer(clientUserId, inv.id, now);
    if (openOffer) {
      throw new ConflictException(
        'You already have an open offer for this item'
      );
    }

    const [clientProfile, merchantLang] = await Promise.all([
      this.loadUserProfile(clientUserId),
      this.loadUserPreferredLanguage(merchantUserId),
    ]);
    const clientFirstName = this.extractFirstName(
      clientProfile?.first_name,
      clientProfile?.last_name
    );

    const conversationId = await this.ensureConversation(
      clientUserId,
      merchantUserId,
      clientFirstName,
      inv,
      nowIso
    );

    const commissionRateBps = Number(inv.commission_bps ?? 0) || 0;
    const pricingMode = inv.business_location.commission_pricing_mode ?? null;
    const merchantListedUnitPrice = Number(inv.selling_price ?? 0) > 0
      ? Number(inv.selling_price)
      : computeMerchantBasisForBuyerOffer({
          offeredBuyerPrice: listedBuyerPrice,
          commissionRateBps,
          currency,
          pricingMode,
        });
    const merchantAmount = computeMerchantBasisForBuyerOffer({
      offeredBuyerPrice: amount,
      commissionRateBps,
      currency,
      pricingMode,
    });
    const belowMin = isOfferBelowMinimum({
      offeredBuyerPrice: amount,
      minNegotiablePrice: inv.item.min_negotiable_price,
      commissionRateBps,
      currency,
      pricingMode,
    });

    const noteText = dto.note?.trim() ?? '';
    if (noteText.length > MAX_NOTE_LENGTH) {
      throw new BadRequestException(
        `Note cannot exceed ${MAX_NOTE_LENGTH} characters`
      );
    }
    const maskedNote = noteText ? maskContactInfo(noteText) : null;
    const formattedPrice = formatOfferPrice(amount, currency);
    const offerBody = maskedNote?.text
      ? `Offered ${formattedPrice}: ${maskedNote.text}`
      : `Offered ${formattedPrice}`;

    const expiresAt = new Date(
      now.getTime() + OFFER_EXPIRY_HOURS * 60 * 60 * 1000
    ).toISOString();

    let insertedOffer: RawOfferRow;
    try {
      const offerRes = await this.hasura.executeMutation<{
        insert_item_price_offers_one: RawOfferRow;
      }>(
        `mutation InsertPriceOffer($object: item_price_offers_insert_input!) {
          insert_item_price_offers_one(object: $object) {
            ${OFFER_FIELDS}
          }
        }`,
        {
          object: {
            conversation_id: conversationId,
            business_inventory_id: inv.id,
            negotiated_inventory_id: inv.id,
            item_variant_id: inv.item_variant_id ?? null,
            item_id: inv.item.id,
            business_id: inv.business_location.business_id,
            business_location_id: inv.business_location.id,
            client_user_id: clientUserId,
            merchant_user_id: merchantUserId,
            currency,
            quantity,
            listed_unit_price: listedBuyerPrice,
            merchant_listed_unit_price: merchantListedUnitPrice,
            current_amount: amount,
            merchant_amount: merchantAmount,
            last_actor_role: 'client',
            counter_count: 0,
            status: belowMin ? 'auto_declined' : 'pending',
            expires_at: expiresAt,
            responded_at: belowMin ? nowIso : null,
            declined_at: belowMin ? nowIso : null,
            decline_reason: belowMin ? 'below_minimum' : null,
            created_at: nowIso,
            updated_at: nowIso,
          },
        }
      );
      insertedOffer = offerRes.insert_item_price_offers_one;
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(
          'You already have an open offer for this item'
        );
      }
      throw error;
    }

    const clientMessage = await this.appendMessage({
      conversationId,
      senderUserId: clientUserId,
      senderRole: 'client',
      messageType: 'price_offer',
      body: offerBody,
      wasMasked: maskedNote?.wasMasked ?? false,
      metadata: {
        offerId: insertedOffer.id,
        amount,
        merchantAmount,
        currency,
        quantity,
        listedUnitPrice: listedBuyerPrice,
        merchantListedUnitPrice,
        autoDeclined: belowMin,
      },
      nowIso,
    });

    if (belowMin) {
      const sysBody = buildAutoDeclinedSystemMessage({
        amount,
        currency,
        preferredLanguage: clientProfile?.preferred_language,
      });
      const systemMessage = await this.appendMessage({
        conversationId,
        senderUserId: null,
        senderRole: 'system',
        messageType: 'price_rejected',
        body: sysBody,
        wasMasked: false,
        metadata: {
          offerId: insertedOffer.id,
          reason: 'below_minimum',
          amount,
          merchantAmount,
          currency,
        },
        nowIso,
      });
      await this.touchConversation(conversationId, sysBody, null, nowIso);

      return {
        conversationId,
        offer: this.mapOfferDto(insertedOffer, 'client', commissionRateBps, pricingMode),
        message: clientMessage,
        systemMessage,
        autoDeclined: true,
      };
    }

    await this.touchConversation(conversationId, offerBody, 'merchant', nowIso);

    const copy = buildOfferProposedPushCopy({
      clientFirstName,
      itemName: inv.item.name,
      amount: merchantAmount,
      currency,
      preferredLanguage: merchantLang,
    });
    await this.notifications.sendItemConversationNotification({
      recipientUserId: merchantUserId,
      conversationId,
      messageType: 'ITEM_PRICE_OFFER',
      title: copy.title,
      body: copy.body,
      persona: 'business',
      event: 'item_price_offer',
      idempotencyKey: `price-offer:${insertedOffer.id}`,
    });

    return {
      conversationId,
      offer: this.mapOfferDto(insertedOffer, 'client', commissionRateBps, pricingMode),
      message: clientMessage,
      systemMessage: null,
      autoDeclined: false,
    };
  }

  /**
   * Counter-offer by the responding party (merchant or client).
   * Max 3 counter-offers per negotiation; atomic conditional update prevents races.
   */
  async counterOffer(
    actorUserId: string,
    offerId: string,
    dto: CounterPriceOfferDto
  ): Promise<{
    offer: ItemPriceOfferDto;
    message: ItemConversationMessageDto;
    systemMessage: ItemConversationMessageDto | null;
    autoDeclined: boolean;
  }> {
    const offer = await this.loadOffer(offerId);
    const actorRole = this.resolveActorRole(offer, actorUserId);
    const now = new Date();
    const nowIso = now.toISOString();

    assertValidOfferTransition({
      offer: {
        status: offer.status,
        lastActorRole: offer.last_actor_role,
        counterCount: offer.counter_count,
        expiresAt: offer.expires_at,
      },
      actorRole,
      action: 'counter',
      now,
    });

    const inv = await this.loadInventory(offer.business_inventory_id);
    if (
      !offer.negotiated_inventory_id ||
      offer.negotiated_inventory_id !== inv.id ||
      (offer.item_variant_id ?? null) !== (inv.item_variant_id ?? null)
    ) {
      throw new ConflictException(
        'This offer is no longer valid for this item variant. Please make a new offer.'
      );
    }
    const eligibility = await this.checkInventoryEligibility(inv);
    if (!eligibility.eligible) {
      throw new BadRequestException(
        this.eligibilityErrorMessage(eligibility.reason)
      );
    }

    const commissionRateBps = Number(inv.commission_bps ?? 0) || 0;
    const pricingMode = inv.business_location.commission_pricing_mode ?? null;
    const listedBuyerPrice = Number(offer.listed_unit_price);
    const merchantListedUnitPrice =
      offer.merchant_listed_unit_price != null && Number(offer.merchant_listed_unit_price) > 0
        ? Number(offer.merchant_listed_unit_price)
        : Number(inv.selling_price ?? 0) > 0
          ? Number(inv.selling_price)
          : computeMerchantBasisForBuyerOffer({
              offeredBuyerPrice: listedBuyerPrice,
              commissionRateBps,
              currency: offer.currency,
              pricingMode,
            });

    let amount: number;
    let merchantAmount: number;
    if (actorRole === 'merchant') {
      // Merchant enters counter-offers in their own listed-price basis (never buyer markup)
      merchantAmount = validateOfferAmount({
        amount: dto.amount,
        listedUnitPrice: merchantListedUnitPrice,
        currency: offer.currency,
      });
      amount = computeBuyerPriceFromMerchantOffer({
        merchantAmount,
        commissionRateBps,
        currency: offer.currency,
        pricingMode,
        listedBuyerPrice,
      });
    } else {
      // Client enters counter-offers in buyer-price terms
      amount = validateOfferAmount({
        amount: dto.amount,
        listedUnitPrice: listedBuyerPrice,
        currency: offer.currency,
      });
      merchantAmount = computeMerchantBasisForBuyerOffer({
        offeredBuyerPrice: amount,
        commissionRateBps,
        currency: offer.currency,
        pricingMode,
      });
    }

    const noteText = dto.note?.trim() ?? '';
    if (noteText.length > MAX_NOTE_LENGTH) {
      throw new BadRequestException(
        `Note cannot exceed ${MAX_NOTE_LENGTH} characters`
      );
    }
    const maskedNote = noteText ? maskContactInfo(noteText) : null;
    const formattedPrice = formatOfferPrice(
      actorRole === 'merchant' ? merchantAmount : amount,
      offer.currency
    );
    const counterBody = maskedNote?.text
      ? `Counter-offered ${formattedPrice}: ${maskedNote.text}`
      : `Counter-offered ${formattedPrice}`;

    // If client counters below merchant's private minimum, auto-decline atomically
    const belowMin =
      actorRole === 'client' &&
      isOfferBelowMinimum({
        offeredBuyerPrice: amount,
        minNegotiablePrice: inv.item.min_negotiable_price,
        commissionRateBps,
        currency: offer.currency,
        pricingMode,
      });

    if (belowMin) {
      const autoDeclineRes = await this.hasura.executeMutation<{
        update_item_price_offers: {
          affected_rows: number;
          returning: RawOfferRow[];
        };
      }>(
        `mutation AutoDeclineCounterOffer(
          $id: uuid!
          $actorRole: String!
          $expectedCounterCount: Int!
          $now: timestamptz!
          $amount: numeric!
          $merchantAmount: numeric!
        ) {
          update_item_price_offers(
            where: {
              id: { _eq: $id }
              status: { _in: ["pending", "countered"] }
              last_actor_role: { _neq: $actorRole }
              counter_count: { _eq: $expectedCounterCount }
              expires_at: { _gt: $now }
            }
            _set: {
              status: "auto_declined"
              current_amount: $amount
              merchant_amount: $merchantAmount
              last_actor_role: $actorRole
              responded_at: $now
              declined_at: $now
              decline_reason: "below_minimum"
              updated_at: $now
            }
          ) {
            affected_rows
            returning { ${OFFER_FIELDS} }
          }
        }`,
        {
          id: offer.id,
          actorRole,
          expectedCounterCount: offer.counter_count,
          now: nowIso,
          amount,
          merchantAmount,
        }
      );

      if ((autoDeclineRes.update_item_price_offers?.affected_rows ?? 0) === 0) {
        throw new ConflictException('Offer was already updated or expired');
      }
      const updated = autoDeclineRes.update_item_price_offers.returning[0];
      const clientLang = await this.loadUserPreferredLanguage(offer.client_user_id);

      const counterMsg = await this.appendMessage({
        conversationId: offer.conversation_id,
        senderUserId: actorUserId,
        senderRole: 'client',
        messageType: 'price_counter',
        body: counterBody,
        wasMasked: maskedNote?.wasMasked ?? false,
        metadata: {
          offerId: offer.id,
          amount,
          merchantAmount,
          currency: offer.currency,
          quantity: offer.quantity,
          autoDeclined: true,
        },
        nowIso,
      });

      const sysBody = buildAutoDeclinedSystemMessage({
        amount,
        currency: offer.currency,
        preferredLanguage: clientLang,
      });
      const systemMessage = await this.appendMessage({
        conversationId: offer.conversation_id,
        senderUserId: null,
        senderRole: 'system',
        messageType: 'price_rejected',
        body: sysBody,
        wasMasked: false,
        metadata: {
          offerId: offer.id,
          reason: 'below_minimum',
          amount,
          merchantAmount,
          currency: offer.currency,
        },
        nowIso,
      });
      await this.touchConversation(offer.conversation_id, sysBody, null, nowIso);

      return {
        offer: this.mapOfferDto(updated, actorRole, commissionRateBps, pricingMode),
        message: counterMsg,
        systemMessage,
        autoDeclined: true,
      };
    }

    const nextCounterCount = offer.counter_count + 1;
    const newExpiresAt = new Date(
      now.getTime() + OFFER_EXPIRY_HOURS * 60 * 60 * 1000
    ).toISOString();

    const updateRes = await this.hasura.executeMutation<{
      update_item_price_offers: {
        affected_rows: number;
        returning: RawOfferRow[];
      };
    }>(
      `mutation CounterPriceOffer(
        $id: uuid!
        $actorRole: String!
        $expectedCounterCount: Int!
        $nextCounterCount: Int!
        $amount: numeric!
        $merchantAmount: numeric!
        $now: timestamptz!
        $expiresAt: timestamptz!
      ) {
        update_item_price_offers(
          where: {
            id: { _eq: $id }
            status: { _in: ["pending", "countered"] }
            last_actor_role: { _neq: $actorRole }
            counter_count: { _eq: $expectedCounterCount }
            expires_at: { _gt: $now }
          }
          _set: {
            status: "countered"
            current_amount: $amount
            merchant_amount: $merchantAmount
            last_actor_role: $actorRole
            counter_count: $nextCounterCount
            expires_at: $expiresAt
            responded_at: $now
            updated_at: $now
          }
        ) {
          affected_rows
          returning { ${OFFER_FIELDS} }
        }
      }`,
      {
        id: offer.id,
        actorRole,
        expectedCounterCount: offer.counter_count,
        nextCounterCount,
        amount,
        merchantAmount,
        now: nowIso,
        expiresAt: newExpiresAt,
      }
    );

    if ((updateRes.update_item_price_offers?.affected_rows ?? 0) === 0) {
      throw new ConflictException('Offer was already updated or expired');
    }

    const updated = updateRes.update_item_price_offers.returning[0];
    const message = await this.appendMessage({
      conversationId: offer.conversation_id,
      senderUserId: actorUserId,
      senderRole: actorRole,
      messageType: 'price_counter',
      body: counterBody,
      wasMasked: maskedNote?.wasMasked ?? false,
      metadata: {
        offerId: offer.id,
        amount,
        merchantAmount,
        listedUnitPrice: listedBuyerPrice,
        merchantListedUnitPrice,
        currency: offer.currency,
        quantity: offer.quantity,
        counterCount: nextCounterCount,
      },
      nowIso,
    });

    const recipientRole = actorRole === 'client' ? 'merchant' : 'client';
    await this.touchConversation(
      offer.conversation_id,
      counterBody,
      recipientRole,
      nowIso
    );

    const recipientUserId =
      recipientRole === 'merchant' ? offer.merchant_user_id : offer.client_user_id;
    const [recipientLang, actorName] = await Promise.all([
      this.loadUserPreferredLanguage(recipientUserId),
      this.resolveActorDisplayName(actorRole, offer, inv),
    ]);
    const copy = buildOfferCounteredPushCopy({
      actorName,
      itemName: inv.item.name,
      amount: recipientRole === 'merchant' ? merchantAmount : amount,
      currency: offer.currency,
      preferredLanguage: recipientLang,
    });
    await this.notifications.sendItemConversationNotification({
      recipientUserId,
      conversationId: offer.conversation_id,
      messageType: 'ITEM_PRICE_COUNTER',
      title: copy.title,
      body: copy.body,
      persona: recipientRole === 'merchant' ? 'business' : 'client',
      event: 'item_price_counter',
      idempotencyKey: `price-counter:${offer.id}:${nextCounterCount}`,
    });

    return {
      offer: this.mapOfferDto(updated, actorRole, commissionRateBps, pricingMode),
      message,
      systemMessage: null,
      autoDeclined: false,
    };
  }

  /**
   * Accepts an open offer or counter-offer and atomically creates a 24-hour
   * exclusive negotiated price hold for that client and item.
   */
  async acceptOffer(
    actorUserId: string,
    offerId: string,
    dto?: RespondPriceOfferDto
  ): Promise<{
    offer: ItemPriceOfferDto;
    negotiatedPrice: ItemNegotiatedPriceDto;
    message: ItemConversationMessageDto;
  }> {
    const offer = await this.loadOffer(offerId);
    const actorRole = this.resolveActorRole(offer, actorUserId);
    const now = new Date();
    const nowIso = now.toISOString();

    assertValidOfferTransition({
      offer: {
        status: offer.status,
        lastActorRole: offer.last_actor_role,
        counterCount: offer.counter_count,
        expiresAt: offer.expires_at,
      },
      actorRole,
      action: 'accept',
      now,
    });

    const inv = await this.loadInventory(offer.business_inventory_id);
    if (
      !offer.negotiated_inventory_id ||
      offer.negotiated_inventory_id !== inv.id ||
      (offer.item_variant_id ?? null) !== (inv.item_variant_id ?? null)
    ) {
      throw new ConflictException(
        'This offer is no longer valid for this item variant. Please make a new offer.'
      );
    }
    const eligibility = await this.checkInventoryEligibility(inv);
    if (!eligibility.eligible) {
      throw new BadRequestException(
        this.eligibilityErrorMessage(eligibility.reason)
      );
    }

    const noteText = dto?.note?.trim() ?? '';
    if (noteText.length > MAX_NOTE_LENGTH) {
      throw new BadRequestException(
        `Note cannot exceed ${MAX_NOTE_LENGTH} characters`
      );
    }
    const maskedNote = noteText ? maskContactInfo(noteText) : null;

    // Atomic state transition — prevents double-accept from creating two held prices
    const acceptRes = await this.hasura.executeMutation<{
      update_item_price_offers: {
        affected_rows: number;
        returning: RawOfferRow[];
      };
    }>(
      `mutation AcceptPriceOffer(
        $id: uuid!
        $actorRole: String!
        $now: timestamptz!
      ) {
        update_item_price_offers(
          where: {
            id: { _eq: $id }
            status: { _in: ["pending", "countered"] }
            last_actor_role: { _neq: $actorRole }
            expires_at: { _gt: $now }
          }
          _set: {
            status: "accepted"
            accepted_at: $now
            responded_at: $now
            updated_at: $now
          }
        ) {
          affected_rows
          returning { ${OFFER_FIELDS} }
        }
      }`,
      { id: offer.id, actorRole, now: nowIso }
    );

    if ((acceptRes.update_item_price_offers?.affected_rows ?? 0) === 0) {
      throw new ConflictException(
        'Offer has already been accepted or is no longer open'
      );
    }

    const updatedOffer = acceptRes.update_item_price_offers.returning[0];
    const commissionRateBps = Number(inv.commission_bps ?? 0) || 0;
    const pricingMode = inv.business_location.commission_pricing_mode ?? null;
    const agreedAmount = Number(updatedOffer.current_amount);
    const merchantAgreedAmount =
      updatedOffer.merchant_amount != null && Number(updatedOffer.merchant_amount) > 0
        ? Number(updatedOffer.merchant_amount)
        : computeMerchantBasisForBuyerOffer({
            offeredBuyerPrice: agreedAmount,
            commissionRateBps,
            currency: updatedOffer.currency,
            pricingMode,
          });
    const holdExpiresAt = new Date(
      now.getTime() + NEGOTIATED_PRICE_HOLD_HOURS * 60 * 60 * 1000
    ).toISOString();

    // Expire any stale active holds for this client+inventory before inserting
    await this.hasura.executeMutation(
      `mutation ExpireStaleHoldsBeforeInsert(
        $clientUserId: uuid!
        $inventoryId: uuid!
        $now: timestamptz!
      ) {
        update_item_negotiated_prices(
          where: {
            client_user_id: { _eq: $clientUserId }
            business_inventory_id: { _eq: $inventoryId }
            status: { _eq: "active" }
            expires_at: { _lte: $now }
          }
          _set: { status: "expired", updated_at: $now }
        ) { affected_rows }
      }`,
      {
        clientUserId: offer.client_user_id,
        inventoryId: offer.business_inventory_id,
        now: nowIso,
      }
    );

    const holdRes = await this.hasura.executeMutation<{
      insert_item_negotiated_prices_one: RawNegotiatedPriceRow | null;
    }>(
      `mutation InsertNegotiatedPrice($object: item_negotiated_prices_insert_input!) {
        insert_item_negotiated_prices_one(
          object: $object
          on_conflict: {
            constraint: item_negotiated_prices_offer_id_key
            update_columns: []
          }
        ) {
          ${NEGOTIATED_PRICE_FIELDS}
        }
      }`,
      {
        object: {
          offer_id: updatedOffer.id,
          conversation_id: updatedOffer.conversation_id,
          business_inventory_id: updatedOffer.business_inventory_id,
          negotiated_inventory_id: updatedOffer.negotiated_inventory_id ?? null,
          item_variant_id: updatedOffer.item_variant_id ?? null,
          item_id: updatedOffer.item_id,
          business_id: updatedOffer.business_id,
          business_location_id: updatedOffer.business_location_id,
          client_user_id: updatedOffer.client_user_id,
          merchant_user_id: updatedOffer.merchant_user_id,
          agreed_unit_price: agreedAmount,
          merchant_agreed_unit_price: merchantAgreedAmount,
          currency: updatedOffer.currency,
          quantity: updatedOffer.quantity,
          status: 'active',
          expires_at: holdExpiresAt,
          created_at: nowIso,
          updated_at: nowIso,
        },
      }
    );

    const holdRow = holdRes.insert_item_negotiated_prices_one;
    if (!holdRow) {
      throw new ConflictException('Negotiated price hold already exists for this offer');
    }

    const formattedPrice = formatOfferPrice(
      actorRole === 'merchant' ? merchantAgreedAmount : agreedAmount,
      updatedOffer.currency
    );
    const acceptBody = maskedNote?.text
      ? `Accepted ${formattedPrice}: ${maskedNote.text}`
      : `Accepted ${formattedPrice} (reserved for 24 hours)`;

    const message = await this.appendMessage({
      conversationId: updatedOffer.conversation_id,
      senderUserId: actorUserId,
      senderRole: actorRole,
      messageType: 'price_accepted',
      body: acceptBody,
      wasMasked: maskedNote?.wasMasked ?? false,
      metadata: {
        offerId: updatedOffer.id,
        negotiatedPriceId: holdRow.id,
        agreedUnitPrice: agreedAmount,
        merchantAgreedUnitPrice: merchantAgreedAmount,
        currency: updatedOffer.currency,
        quantity: updatedOffer.quantity,
        expiresAt: holdRow.expires_at,
      },
      nowIso,
    });

    const recipientRole = actorRole === 'client' ? 'merchant' : 'client';
    await this.touchConversation(
      updatedOffer.conversation_id,
      acceptBody,
      recipientRole,
      nowIso
    );

    const recipientUserId =
      recipientRole === 'merchant'
        ? updatedOffer.merchant_user_id
        : updatedOffer.client_user_id;
    const [recipientLang, actorName] = await Promise.all([
      this.loadUserPreferredLanguage(recipientUserId),
      this.resolveActorDisplayName(actorRole, updatedOffer, inv),
    ]);
    const copy = buildOfferAcceptedPushCopy({
      actorName,
      itemName: inv.item.name,
      amount: recipientRole === 'merchant' ? merchantAgreedAmount : agreedAmount,
      currency: updatedOffer.currency,
      recipientRole,
      preferredLanguage: recipientLang,
    });
    await this.notifications.sendItemConversationNotification({
      recipientUserId,
      conversationId: updatedOffer.conversation_id,
      messageType: 'ITEM_PRICE_ACCEPTED',
      title: copy.title,
      body: copy.body,
      persona: recipientRole === 'merchant' ? 'business' : 'client',
      event: 'item_price_accepted',
      idempotencyKey: `price-accepted:${updatedOffer.id}`,
    });

    return {
      offer: this.mapOfferDto(updatedOffer, actorRole, commissionRateBps, pricingMode),
      negotiatedPrice: this.mapNegotiatedPriceDto(
        holdRow,
        actorRole,
        commissionRateBps,
        pricingMode
      ),
      message,
    };
  }

  /**
   * Declines / rejects an open offer or counter-offer.
   */
  async declineOffer(
    actorUserId: string,
    offerId: string,
    dto?: RespondPriceOfferDto
  ): Promise<{
    offer: ItemPriceOfferDto;
    message: ItemConversationMessageDto;
  }> {
    const offer = await this.loadOffer(offerId);
    const actorRole = this.resolveActorRole(offer, actorUserId);
    const now = new Date();
    const nowIso = now.toISOString();

    assertValidOfferTransition({
      offer: {
        status: offer.status,
        lastActorRole: offer.last_actor_role,
        counterCount: offer.counter_count,
        expiresAt: offer.expires_at,
      },
      actorRole,
      action: 'decline',
      now,
    });

    const noteText = dto?.note?.trim() ?? '';
    if (noteText.length > MAX_NOTE_LENGTH) {
      throw new BadRequestException(
        `Note cannot exceed ${MAX_NOTE_LENGTH} characters`
      );
    }
    const maskedNote = noteText ? maskContactInfo(noteText) : null;
    const declineReason =
      actorRole === 'merchant' ? 'merchant_declined' : 'client_declined';

    const declineRes = await this.hasura.executeMutation<{
      update_item_price_offers: {
        affected_rows: number;
        returning: RawOfferRow[];
      };
    }>(
      `mutation DeclinePriceOffer(
        $id: uuid!
        $declineReason: String!
        $now: timestamptz!
      ) {
        update_item_price_offers(
          where: {
            id: { _eq: $id }
            status: { _in: ["pending", "countered"] }
          }
          _set: {
            status: "declined"
            responded_at: $now
            declined_at: $now
            decline_reason: $declineReason
            updated_at: $now
          }
        ) {
          affected_rows
          returning { ${OFFER_FIELDS} }
        }
      }`,
      { id: offer.id, declineReason, now: nowIso }
    );

    if ((declineRes.update_item_price_offers?.affected_rows ?? 0) === 0) {
      throw new ConflictException('Offer is no longer open');
    }

    const updated = declineRes.update_item_price_offers.returning[0];
    const inv = await this.loadInventory(updated.business_inventory_id);
    const commissionRateBps = Number(inv.commission_bps ?? 0) || 0;
    const pricingMode = inv.business_location.commission_pricing_mode ?? null;
    const amount = Number(updated.current_amount);
    const merchantAmount =
      updated.merchant_amount != null && Number(updated.merchant_amount) > 0
        ? Number(updated.merchant_amount)
        : computeMerchantBasisForBuyerOffer({
            offeredBuyerPrice: amount,
            commissionRateBps,
            currency: updated.currency,
            pricingMode,
          });
    const formattedPrice = formatOfferPrice(
      actorRole === 'merchant' ? merchantAmount : amount,
      updated.currency
    );
    const declineBody = maskedNote?.text
      ? `Declined ${formattedPrice}: ${maskedNote.text}`
      : `Declined offer of ${formattedPrice}`;

    const message = await this.appendMessage({
      conversationId: updated.conversation_id,
      senderUserId: actorUserId,
      senderRole: actorRole,
      messageType: 'price_rejected',
      body: declineBody,
      wasMasked: maskedNote?.wasMasked ?? false,
      metadata: {
        offerId: updated.id,
        reason: declineReason,
        amount,
        merchantAmount,
        currency: updated.currency,
      },
      nowIso,
    });

    const recipientRole = actorRole === 'client' ? 'merchant' : 'client';
    await this.touchConversation(
      updated.conversation_id,
      declineBody,
      recipientRole,
      nowIso
    );
    const recipientUserId =
      recipientRole === 'merchant'
        ? updated.merchant_user_id
        : updated.client_user_id;
    const [recipientLang, actorName] = await Promise.all([
      this.loadUserPreferredLanguage(recipientUserId),
      this.resolveActorDisplayName(actorRole, updated, inv),
    ]);
    const copy = buildOfferDeclinedPushCopy({
      actorName,
      itemName: inv.item.name,
      amount: recipientRole === 'merchant' ? merchantAmount : amount,
      currency: updated.currency,
      preferredLanguage: recipientLang,
    });
    await this.notifications.sendItemConversationNotification({
      recipientUserId,
      conversationId: updated.conversation_id,
      messageType: 'ITEM_PRICE_DECLINED',
      title: copy.title,
      body: copy.body,
      persona: recipientRole === 'merchant' ? 'business' : 'client',
      event: 'item_price_declined',
      idempotencyKey: `price-declined:${updated.id}`,
    });

    return {
      offer: this.mapOfferDto(updated, actorRole, commissionRateBps, pricingMode),
      message,
    };
  }

  /**
   * Lists a client's active (unexpired) negotiated price holds for checkout banners.
   */
  async listActiveNegotiatedPricesForClient(
    clientUserId: string
  ): Promise<ItemNegotiatedPriceDto[]> {
    const nowIso = new Date().toISOString();
    const res = await this.hasura.executeQuery<{
      item_negotiated_prices: RawNegotiatedPriceRow[];
    }>(
      `query ListActiveNegotiatedPrices($clientUserId: uuid!, $now: timestamptz!) {
        item_negotiated_prices(
          where: {
            client_user_id: { _eq: $clientUserId }
            status: { _eq: "active" }
            expires_at: { _gt: $now }
          }
          order_by: { expires_at: asc }
          limit: 50
        ) {
          ${NEGOTIATED_PRICE_FIELDS}
        }
      }`,
      { clientUserId, now: nowIso }
    );
    return (res.item_negotiated_prices ?? []).map((row) =>
      this.mapNegotiatedPriceDto(row, 'client', 0, null)
    );
  }

  /**
   * Loads active offer, offer history, and active negotiated price for a conversation view.
   */
  async getConversationNegotiationState(params: {
    conversationId: string;
    businessInventoryId: string;
    viewerRole: 'client' | 'merchant';
  }): Promise<{
    negotiationEligible: boolean;
    negotiationDisabledReason: NegotiationEligibilityResult['reason'] | null;
    activeOffer: ItemPriceOfferDto | null;
    activeNegotiatedPrice: ItemNegotiatedPriceDto | null;
    offerHistory: ItemPriceOfferDto[];
  }> {
    const now = new Date();
    const nowIso = now.toISOString();
    const [inv, offersRes, holdRes] = await Promise.all([
      this.loadInventory(params.businessInventoryId),
      this.hasura.executeQuery<{ item_price_offers: RawOfferRow[] }>(
        `query GetConversationOffers($conversationId: uuid!) {
          item_price_offers(
            where: { conversation_id: { _eq: $conversationId } }
            order_by: { created_at: desc }
            limit: 20
          ) {
            ${OFFER_FIELDS}
          }
        }`,
        { conversationId: params.conversationId }
      ),
      this.hasura.executeQuery<{
        item_negotiated_prices: RawNegotiatedPriceRow[];
      }>(
        `query GetConversationActiveHold($conversationId: uuid!, $now: timestamptz!) {
          item_negotiated_prices(
            where: {
              conversation_id: { _eq: $conversationId }
              status: { _eq: "active" }
              expires_at: { _gt: $now }
            }
            order_by: { created_at: desc }
            limit: 1
          ) {
            ${NEGOTIATED_PRICE_FIELDS}
          }
        }`,
        { conversationId: params.conversationId, now: nowIso }
      ),
    ]);

    const eligibility = await this.checkInventoryEligibility(inv);
    const commissionRateBps = Number(inv.commission_bps ?? 0) || 0;
    const pricingMode = inv.business_location.commission_pricing_mode ?? null;

    const history = (offersRes.item_price_offers ?? []).map((row) =>
      this.mapOfferDto(row, params.viewerRole, commissionRateBps, pricingMode)
    );
    const activeOffer =
      history.find(
        (o) =>
          (o.status === 'pending' || o.status === 'countered') &&
          Date.parse(o.expiresAt) > now.getTime()
      ) ?? null;

    const holdRow = holdRes.item_negotiated_prices?.[0] ?? null;
    const activeNegotiatedPrice = holdRow
      ? this.mapNegotiatedPriceDto(
          holdRow,
          params.viewerRole,
          commissionRateBps,
          pricingMode
        )
      : null;

    return {
      negotiationEligible: eligibility.eligible,
      negotiationDisabledReason: eligibility.eligible ? null : eligibility.reason,
      activeOffer,
      activeNegotiatedPrice,
      offerHistory: history,
    };
  }

  /**
   * Loads item-page negotiation metadata for a viewer (guest or authenticated).
   */
  async getItemNegotiationMeta(
    businessInventoryId: string,
    viewerUserId?: string
  ): Promise<{
    negotiationEligible: boolean;
    negotiationDisabledReason: NegotiationEligibilityResult['reason'] | null;
    activeOffer: ItemPriceOfferDto | null;
    activeNegotiatedPrice: ItemNegotiatedPriceDto | null;
  }> {
    const inv = await this.loadInventory(businessInventoryId);
    const eligibility = await this.checkInventoryEligibility(inv);
    if (!viewerUserId) {
      return {
        negotiationEligible: eligibility.eligible,
        negotiationDisabledReason: eligibility.eligible ? null : eligibility.reason,
        activeOffer: null,
        activeNegotiatedPrice: null,
      };
    }

    const now = new Date();
    const [openOffer, activeHold] = await Promise.all([
      this.findOpenOffer(viewerUserId, businessInventoryId, now),
      this.findActiveNegotiatedPrice(viewerUserId, businessInventoryId, now),
    ]);

    const commissionRateBps = Number(inv.commission_bps ?? 0) || 0;
    const pricingMode = inv.business_location.commission_pricing_mode ?? null;

    return {
      negotiationEligible: eligibility.eligible,
      negotiationDisabledReason: eligibility.eligible ? null : eligibility.reason,
      activeOffer: openOffer
        ? this.mapOfferDto(openOffer, 'client', commissionRateBps, pricingMode)
        : null,
      activeNegotiatedPrice: activeHold
        ? this.mapNegotiatedPriceDto(
            activeHold,
            'client',
            commissionRateBps,
            pricingMode
          )
        : null,
    };
  }

  /**
   * Server-side lookup used by CheckoutPreflightService and OrdersService.createOrder.
   * Returns active, unexpired negotiated price holds keyed by business_inventory_id.
   */
  async findActiveNegotiatedPricesForCheckout(
    clientUserId: string,
    businessInventoryIds: string[],
    now: Date = new Date()
  ): Promise<Map<string, CheckoutNegotiatedPriceHold>> {
    const result = new Map<string, CheckoutNegotiatedPriceHold>();
    if (!clientUserId || businessInventoryIds.length === 0) {
      return result;
    }
    const uniqueIds = Array.from(new Set(businessInventoryIds));
    const res = await this.hasura.executeQuery<{
      item_negotiated_prices: RawNegotiatedPriceRow[];
    }>(
      `query FindActiveNegotiatedPricesForCheckout(
        $clientUserId: uuid!
        $inventoryIds: [uuid!]!
        $now: timestamptz!
      ) {
        item_negotiated_prices(
          where: {
            client_user_id: { _eq: $clientUserId }
            business_inventory_id: { _in: $inventoryIds }
            status: { _eq: "active" }
            expires_at: { _gt: $now }
          }
          order_by: { created_at: desc }
        ) {
          ${NEGOTIATED_PRICE_FIELDS}
        }
      }`,
      {
        clientUserId,
        inventoryIds: uniqueIds,
        now: now.toISOString(),
      }
    );

    for (const row of res.item_negotiated_prices ?? []) {
      if (!result.has(row.business_inventory_id)) {
        result.set(row.business_inventory_id, {
          id: row.id,
          offerId: row.offer_id,
          businessInventoryId: row.business_inventory_id,
          negotiatedInventoryId: row.negotiated_inventory_id ?? null,
          itemVariantId: row.item_variant_id ?? null,
          agreedUnitPrice: Number(row.agreed_unit_price),
          currency: row.currency,
          quantity: Number(row.quantity),
          status: row.status,
          expiresAt: row.expires_at,
        });
      }
    }
    return result;
  }

  /**
   * Atomically claims an active negotiated price hold during order creation.
   * Returns false if another concurrent order already claimed it or it expired.
   */
  async claimNegotiatedPriceHold(
    holdId: string,
    now: Date = new Date()
  ): Promise<boolean> {
    const nowIso = now.toISOString();
    const res = await this.hasura.executeMutation<{
      update_item_negotiated_prices: { affected_rows: number };
    }>(
      `mutation ClaimNegotiatedPriceHold($id: uuid!, $now: timestamptz!) {
        update_item_negotiated_prices(
          where: {
            id: { _eq: $id }
            negotiated_inventory_id: { _is_null: false }
            status: { _eq: "active" }
            expires_at: { _gt: $now }
          }
          _set: {
            status: "consumed"
            consumed_at: $now
            updated_at: $now
          }
        ) {
          affected_rows
        }
      }`,
      { id: holdId, now: nowIso }
    );
    return (res.update_item_negotiated_prices?.affected_rows ?? 0) === 1;
  }

  async attachOrderToNegotiatedPriceHold(
    holdId: string,
    orderId: string
  ): Promise<void> {
    await this.hasura.executeMutation(
      `mutation AttachOrderToNegotiatedPriceHold($id: uuid!, $orderId: uuid!, $now: timestamptz!) {
        update_item_negotiated_prices(
          where: { id: { _eq: $id }, status: { _eq: "consumed" } }
          _set: { consumed_order_id: $orderId, updated_at: $now }
        ) { affected_rows }
      }`,
      { id: holdId, orderId, now: new Date().toISOString() }
    );
  }

  /**
   * Releases a claimed hold back to 'active' if order creation failed after claim.
   */
  async releaseNegotiatedPriceHold(holdId: string): Promise<void> {
    await this.hasura.executeMutation(
      `mutation ReleaseNegotiatedPriceHold($id: uuid!, $now: timestamptz!) {
        update_item_negotiated_prices(
          where: {
            id: { _eq: $id }
            status: { _eq: "consumed" }
            consumed_order_id: { _is_null: true }
          }
          _set: {
            status: "active"
            consumed_at: null
            updated_at: $now
          }
        ) { affected_rows }
      }`,
      { id: holdId, now: new Date().toISOString() }
    );
  }

  // ---- Internal helpers ----

  private eligibilityErrorMessage(
    reason: NegotiationEligibilityResult['reason']
  ): string {
    switch (reason) {
      case 'restaurant_excluded':
        return 'Price negotiation is not available for restaurant items';
      case 'market_disabled':
        return 'Price negotiation is not enabled in this market';
      case 'item_disabled':
      case 'location_disabled':
      default:
        return 'Price negotiation is not enabled for this item';
    }
  }

  private resolveActorRole(
    offer: RawOfferRow,
    userId: string
  ): 'client' | 'merchant' {
    if (offer.client_user_id === userId) return 'client';
    if (offer.merchant_user_id === userId) return 'merchant';
    throw new ForbiddenException('You do not have access to this price offer');
  }

  private async resolveActorDisplayName(
    actorRole: 'client' | 'merchant',
    offer: RawOfferRow,
    inv: RawNegotiationInventory
  ): Promise<string> {
    if (actorRole === 'merchant') {
      return inv.business_location.business.name;
    }
    const profile = await this.loadUserProfile(offer.client_user_id);
    return this.extractFirstName(profile?.first_name, profile?.last_name);
  }

  private mapOfferDto(
    row: RawOfferRow,
    viewerRole: 'client' | 'merchant',
    commissionRateBps: number,
    pricingMode: string | null
  ): ItemPriceOfferDto {
    const currentAmount = Number(row.current_amount);
    const isOpen =
      (row.status === 'pending' || row.status === 'countered') &&
      Date.parse(row.expires_at) > Date.now();
    return {
      id: row.id,
      conversationId: row.conversation_id,
      businessInventoryId: row.business_inventory_id,
      itemId: row.item_id,
      currency: row.currency,
      quantity: Number(row.quantity),
      listedUnitPrice: Number(row.listed_unit_price),
      merchantListedUnitPrice:
        viewerRole === 'merchant'
          ? row.merchant_listed_unit_price != null && Number(row.merchant_listed_unit_price) > 0
            ? Number(row.merchant_listed_unit_price)
            : computeMerchantBasisForBuyerOffer({
                offeredBuyerPrice: Number(row.listed_unit_price),
                commissionRateBps,
                currency: row.currency,
                pricingMode,
              })
          : null,
      currentAmount,
      merchantAmount:
        viewerRole === 'merchant'
          ? row.merchant_amount != null && Number(row.merchant_amount) > 0
            ? Number(row.merchant_amount)
            : computeMerchantBasisForBuyerOffer({
                offeredBuyerPrice: currentAmount,
                commissionRateBps,
                currency: row.currency,
                pricingMode,
              })
          : null,
      merchantNetAmount:
        viewerRole === 'merchant'
          ? computeMerchantNetForOffer({
              offeredBuyerPrice: currentAmount,
              commissionRateBps,
              currency: row.currency,
              pricingMode,
            })
          : null,
      lastActorRole: row.last_actor_role,
      canRespond: isOpen && row.last_actor_role !== viewerRole,
      counterCount: Number(row.counter_count),
      maxCounters: MAX_NEGOTIATION_COUNTERS,
      status: row.status,
      expiresAt: row.expires_at,
      respondedAt: row.responded_at,
      acceptedAt: row.accepted_at,
      declinedAt: row.declined_at,
      declineReason: row.decline_reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private mapNegotiatedPriceDto(
    row: RawNegotiatedPriceRow,
    viewerRole: 'client' | 'merchant',
    commissionRateBps: number,
    pricingMode: string | null
  ): ItemNegotiatedPriceDto {
    const agreedUnitPrice = Number(row.agreed_unit_price);
    return {
      id: row.id,
      offerId: row.offer_id,
      conversationId: row.conversation_id,
      businessInventoryId: row.business_inventory_id,
      itemId: row.item_id,
      agreedUnitPrice,
      merchantAgreedUnitPrice:
        viewerRole === 'merchant'
          ? row.merchant_agreed_unit_price != null && Number(row.merchant_agreed_unit_price) > 0
            ? Number(row.merchant_agreed_unit_price)
            : computeMerchantBasisForBuyerOffer({
                offeredBuyerPrice: agreedUnitPrice,
                commissionRateBps,
                currency: row.currency,
                pricingMode,
              })
          : null,
      merchantNetAmount:
        viewerRole === 'merchant'
          ? computeMerchantNetForOffer({
              offeredBuyerPrice: agreedUnitPrice,
              commissionRateBps,
              currency: row.currency,
              pricingMode,
            })
          : null,
      currency: row.currency,
      quantity: Number(row.quantity),
      status: row.status,
      expiresAt: row.expires_at,
      consumedOrderId: row.consumed_order_id,
      consumedAt: row.consumed_at,
      createdAt: row.created_at,
    };
  }

  private async loadInventory(
    inventoryId: string
  ): Promise<RawNegotiationInventory> {
    const res = await this.hasura.executeQuery<{
      business_inventory_by_pk: RawNegotiationInventory | null;
    }>(
      `query GetInventoryForNegotiation($id: uuid!) {
        business_inventory_by_pk(id: $id) {
          id
          item_id
          item_variant_id
          business_location_id
          selling_price
          buyer_price
          client_price
          commission_bps
          is_active
          quantity
          computed_available_quantity
          business_location {
            id
            name
            is_restaurant
            location_type
            negotiation_enabled
            commission_pricing_mode
            business_id
            address {
              country
              city
            }
            business {
              id
              name
              user_id
              user {
                country
              }
            }
          }
          item {
            id
            name
            currency
            is_cooked_food
            negotiation_enabled
            min_negotiable_price
            max_order_quantity
          }
        }
      }`,
      { id: inventoryId }
    );
    const inv = res.business_inventory_by_pk;
    if (!inv) {
      throw new NotFoundException('Item not found');
    }
    return inv;
  }

  private async loadOffer(offerId: string): Promise<RawOfferRow> {
    const res = await this.hasura.executeQuery<{
      item_price_offers_by_pk: RawOfferRow | null;
    }>(
      `query GetPriceOfferById($id: uuid!) {
        item_price_offers_by_pk(id: $id) {
          ${OFFER_FIELDS}
        }
      }`,
      { id: offerId }
    );
    const offer = res.item_price_offers_by_pk;
    if (!offer) {
      throw new NotFoundException('Price offer not found');
    }
    return offer;
  }

  private async findOpenOffer(
    clientUserId: string,
    businessInventoryId: string,
    now: Date
  ): Promise<RawOfferRow | null> {
    const res = await this.hasura.executeQuery<{
      item_price_offers: RawOfferRow[];
    }>(
      `query FindOpenPriceOffer(
        $clientUserId: uuid!
        $inventoryId: uuid!
        $now: timestamptz!
      ) {
        item_price_offers(
          where: {
            client_user_id: { _eq: $clientUserId }
            business_inventory_id: { _eq: $inventoryId }
            status: { _in: ["pending", "countered"] }
            expires_at: { _gt: $now }
          }
          order_by: { created_at: desc }
          limit: 1
        ) {
          ${OFFER_FIELDS}
        }
      }`,
      {
        clientUserId,
        inventoryId: businessInventoryId,
        now: now.toISOString(),
      }
    );
    return res.item_price_offers?.[0] ?? null;
  }

  private async findActiveNegotiatedPrice(
    clientUserId: string,
    businessInventoryId: string,
    now: Date
  ): Promise<RawNegotiatedPriceRow | null> {
    const res = await this.hasura.executeQuery<{
      item_negotiated_prices: RawNegotiatedPriceRow[];
    }>(
      `query FindActiveNegotiatedPrice(
        $clientUserId: uuid!
        $inventoryId: uuid!
        $now: timestamptz!
      ) {
        item_negotiated_prices(
          where: {
            client_user_id: { _eq: $clientUserId }
            business_inventory_id: { _eq: $inventoryId }
            status: { _eq: "active" }
            expires_at: { _gt: $now }
          }
          order_by: { created_at: desc }
          limit: 1
        ) {
          ${NEGOTIATED_PRICE_FIELDS}
        }
      }`,
      {
        clientUserId,
        inventoryId: businessInventoryId,
        now: now.toISOString(),
      }
    );
    return res.item_negotiated_prices?.[0] ?? null;
  }

  private async ensureConversation(
    clientUserId: string,
    merchantUserId: string,
    clientFirstName: string,
    inv: RawNegotiationInventory,
    nowIso: string
  ): Promise<string> {
    const existingRes = await this.hasura.executeQuery<{
      item_conversations: Array<{ id: string }>;
    }>(
      `query FindConvForNegotiation($clientUserId: uuid!, $inventoryId: uuid!) {
        item_conversations(
          where: {
            client_user_id: { _eq: $clientUserId }
            business_inventory_id: { _eq: $inventoryId }
          }
          limit: 1
        ) {
          id
        }
      }`,
      { clientUserId, inventoryId: inv.id }
    );
    const existingId = existingRes.item_conversations?.[0]?.id;
    if (existingId) return existingId;

    const createRes = await this.hasura.executeMutation<{
      insert_item_conversations_one: { id: string };
    }>(
      `mutation CreateConvForNegotiation($object: item_conversations_insert_input!) {
        insert_item_conversations_one(
          object: $object
          on_conflict: {
            constraint: item_conversations_client_inventory_unique
            update_columns: [updated_at]
          }
        ) {
          id
        }
      }`,
      {
        object: {
          business_inventory_id: inv.id,
          item_id: inv.item.id,
          business_id: inv.business_location.business_id,
          business_location_id: inv.business_location.id,
          client_user_id: clientUserId,
          merchant_user_id: merchantUserId,
          client_first_name: clientFirstName,
          status: 'open',
          inquiry_opened_at: nowIso,
          last_message_at: nowIso,
          created_at: nowIso,
          updated_at: nowIso,
        },
      }
    );
    return createRes.insert_item_conversations_one.id;
  }

  private async appendMessage(params: {
    conversationId: string;
    senderUserId: string | null;
    senderRole: 'client' | 'merchant' | 'system';
    messageType: ItemConversationMessageType;
    body: string;
    wasMasked: boolean;
    metadata: Record<string, unknown>;
    nowIso: string;
  }): Promise<ItemConversationMessageDto> {
    const res = await this.hasura.executeMutation<{
      insert_item_conversation_messages_one: {
        id: string;
        conversation_id: string;
        sender_user_id: string | null;
        sender_role: 'client' | 'merchant' | 'system';
        message_type: ItemConversationMessageType;
        body: string;
        was_masked: boolean;
        metadata: Record<string, unknown>;
        created_at: string;
      };
    }>(
      `mutation InsertOfferMessage($object: item_conversation_messages_insert_input!) {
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
          metadata: params.metadata,
          created_at: params.nowIso,
        },
      }
    );
    const m = res.insert_item_conversation_messages_one;
    return {
      id: m.id,
      conversationId: m.conversation_id,
      senderUserId: m.sender_user_id,
      senderRole: m.sender_role,
      messageType: m.message_type,
      body: m.body,
      wasMasked: m.was_masked,
      metadata: m.metadata ?? {},
      createdAt: m.created_at,
    };
  }

  private async touchConversation(
    conversationId: string,
    previewText: string,
    incrementUnreadFor: 'client' | 'merchant' | null,
    nowIso: string
  ): Promise<void> {
    const incClause =
      incrementUnreadFor === 'client'
        ? '_inc: { client_unread_count: 1 }'
        : incrementUnreadFor === 'merchant'
          ? '_inc: { merchant_unread_count: 1 }'
          : '';
    await this.hasura.executeMutation(
      `mutation TouchConversationForOffer(
        $id: uuid!
        $preview: String!
        $now: timestamptz!
      ) {
        update_item_conversations_by_pk(
          pk_columns: { id: $id }
          _set: {
            last_message_at: $now
            last_message_preview: $preview
            updated_at: $now
          }
          ${incClause}
        ) { id }
      }`,
      {
        id: conversationId,
        preview: truncatePreview(previewText),
        now: nowIso,
      }
    );
  }

  private async assertOfferRateLimit(clientUserId: string): Promise<void> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const res = await this.hasura.executeQuery<{
      item_price_offers_aggregate: { aggregate?: { count?: number | null } | null };
    }>(
      `query CountDailyClientOffers($clientUserId: uuid!, $since: timestamptz!) {
        item_price_offers_aggregate(
          where: {
            client_user_id: { _eq: $clientUserId }
            created_at: { _gte: $since }
          }
        ) {
          aggregate { count }
        }
      }`,
      { clientUserId, since }
    );
    const count = res.item_price_offers_aggregate?.aggregate?.count ?? 0;
    if (count >= MAX_DAILY_OFFERS_PER_CLIENT) {
      throw new HttpException(
        'You have reached the daily limit for price offers. Please try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  private async loadUserProfile(userId: string): Promise<{
    first_name?: string | null;
    last_name?: string | null;
    preferred_language?: string | null;
  } | null> {
    const res = await this.hasura.executeQuery<{
      users_by_pk: {
        first_name?: string | null;
        last_name?: string | null;
        preferred_language?: string | null;
      } | null;
    }>(
      `query GetUserForNegotiation($id: uuid!) {
        users_by_pk(id: $id) {
          first_name
          last_name
          preferred_language
        }
      }`,
      { id: userId }
    );
    return res.users_by_pk ?? null;
  }

  private async loadUserPreferredLanguage(
    userId: string
  ): Promise<string | null> {
    const profile = await this.loadUserProfile(userId);
    return profile?.preferred_language ?? null;
  }

  private extractFirstName(
    firstName?: string | null,
    lastName?: string | null
  ): string {
    const cleanFirst = (firstName ?? '').trim();
    if (cleanFirst) return cleanFirst.split(/\s+/)[0];
    const cleanLast = (lastName ?? '').trim();
    if (cleanLast) return cleanLast.split(/\s+/)[0];
    return 'Client';
  }
}
