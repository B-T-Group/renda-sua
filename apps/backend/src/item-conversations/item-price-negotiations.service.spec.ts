import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
} from '@nestjs/common';
import { ItemPriceNegotiationsService } from './item-price-negotiations.service';

const baseInventory = (overrides: Record<string, any> = {}) => ({
  id: 'inv-1',
  item_id: 'item-1',
  business_location_id: 'loc-1',
  selling_price: 10000,
  buyer_price: 10000,
  client_price: 10000,
  commission_bps: 700,
  is_active: true,
  quantity: 5,
  computed_available_quantity: 5,
  business_location: {
    id: 'loc-1',
    name: 'Main Store',
    is_restaurant: false,
    location_type: 'store',
    negotiation_enabled: true,
    commission_pricing_mode: 'included_in_price',
    business_id: 'biz-1',
    address: { country: 'CM', city: 'Douala' },
    business: {
      id: 'biz-1',
      name: 'Kmer Shop',
      user_id: 'merchant-1',
      user: { country: 'CM' },
    },
  },
  item: {
    id: 'item-1',
    name: 'Leather Bag',
    currency: 'XAF',
    is_cooked_food: false,
    negotiation_enabled: null,
    min_negotiable_price: null,
    max_order_quantity: 10,
  },
  ...overrides,
});

describe('ItemPriceNegotiationsService', () => {
  const makeMocks = () => {
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };
    const notifications = {
      sendItemConversationNotification: jest.fn().mockResolvedValue(undefined),
    };
    const service = new ItemPriceNegotiationsService(
      hasura as any,
      notifications as any
    );
    return { hasura, notifications, service };
  };

  it('rejects proposeOffer when market is disabled even if location & item flags are ON', async () => {
    const { hasura, service } = makeMocks();
    hasura.executeQuery
      .mockResolvedValueOnce({
        business_inventory_by_pk: baseInventory({
          item: { ...baseInventory().item, negotiation_enabled: true },
        }),
      })
      .mockResolvedValueOnce({
        application_configurations: [{ boolean_value: false }],
      });

    await expect(
      service.proposeOffer('client-1', {
        businessInventoryId: 'inv-1',
        amount: 8500,
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects proposeOffer for restaurant items even when market is ON', async () => {
    const { hasura, service } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      business_inventory_by_pk: baseInventory({
        business_location: {
          ...baseInventory().business_location,
          is_restaurant: true,
        },
      }),
    });

    await expect(
      service.proposeOffer('client-1', {
        businessInventoryId: 'inv-1',
        amount: 8500,
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces daily offer rate limit (429)', async () => {
    const { hasura, service } = makeMocks();
    hasura.executeQuery
      .mockResolvedValueOnce({ business_inventory_by_pk: baseInventory() })
      .mockResolvedValueOnce({
        application_configurations: [{ boolean_value: true }],
      })
      .mockResolvedValueOnce({
        item_price_offers_aggregate: { aggregate: { count: 20 } },
      });

    await expect(
      service.proposeOffer('client-1', {
        businessInventoryId: 'inv-1',
        amount: 8500,
      })
    ).rejects.toThrow(HttpException);
  });

  it('auto-declines offers below min_negotiable_price without revealing the minimum and does not notify merchant', async () => {
    const { hasura, notifications, service } = makeMocks();
    const inv = baseInventory({
      item: { ...baseInventory().item, min_negotiable_price: 8000 },
    });
    hasura.executeQuery
      .mockResolvedValueOnce({ business_inventory_by_pk: inv })
      .mockResolvedValueOnce({
        application_configurations: [{ boolean_value: true }],
      })
      .mockResolvedValueOnce({
        item_price_offers_aggregate: { aggregate: { count: 0 } },
      })
      .mockResolvedValueOnce({ item_negotiated_prices: [] })
      .mockResolvedValueOnce({ item_price_offers: [] })
      .mockResolvedValueOnce({
        users_by_pk: { first_name: 'Alice', preferred_language: 'fr' },
      })
      .mockResolvedValueOnce({
        users_by_pk: { preferred_language: 'fr' },
      })
      .mockResolvedValueOnce({ item_conversations: [{ id: 'conv-1' }] });

    hasura.executeMutation
      .mockResolvedValueOnce({ update_item_price_offers: { affected_rows: 0 } })
      .mockResolvedValueOnce({
        insert_item_price_offers_one: {
          id: 'offer-1',
          conversation_id: 'conv-1',
          business_inventory_id: 'inv-1',
          negotiated_inventory_id: 'inv-1',
          item_id: 'item-1',
          business_id: 'biz-1',
          business_location_id: 'loc-1',
          client_user_id: 'client-1',
          merchant_user_id: 'merchant-1',
          currency: 'XAF',
          quantity: 1,
          listed_unit_price: 10000,
          current_amount: 6500,
          last_actor_role: 'client',
          counter_count: 0,
          status: 'auto_declined',
          expires_at: '2027-01-03T12:00:00.000Z',
          responded_at: '2027-01-02T12:00:00.000Z',
          accepted_at: null,
          declined_at: '2027-01-02T12:00:00.000Z',
          decline_reason: 'below_minimum',
          created_at: '2027-01-02T12:00:00.000Z',
          updated_at: '2027-01-02T12:00:00.000Z',
        },
      })
      .mockResolvedValueOnce({
        insert_item_conversation_messages_one: {
          id: 'msg-1',
          conversation_id: 'conv-1',
          sender_user_id: 'client-1',
          sender_role: 'client',
          message_type: 'price_offer',
          body: 'Offered 6,500 XAF',
          was_masked: false,
          metadata: {},
          created_at: '2027-01-02T12:00:00.000Z',
        },
      })
      .mockResolvedValueOnce({
        insert_item_conversation_messages_one: {
          id: 'msg-2',
          conversation_id: 'conv-1',
          sender_user_id: null,
          sender_role: 'system',
          message_type: 'price_rejected',
          body: 'Votre offre de 6,500 XAF n’a pas pu être acceptée automatiquement car elle est trop basse. Vous pouvez proposer un montant plus élevé.',
          was_masked: false,
          metadata: { reason: 'below_minimum' },
          created_at: '2027-01-02T12:00:00.000Z',
        },
      })
      .mockResolvedValueOnce({ update_item_conversations_by_pk: { id: 'conv-1' } });

    const res = await service.proposeOffer('client-1', {
      businessInventoryId: 'inv-1',
      amount: 6500,
    });

    expect(res.autoDeclined).toBe(true);
    expect(res.offer.status).toBe('auto_declined');
    expect(res.offer.merchantNetAmount).toBeNull();
    expect(res.systemMessage?.body).not.toContain('8000');
    expect(res.systemMessage?.body).not.toContain('8,000');
    expect(notifications.sendItemConversationNotification).not.toHaveBeenCalled();
  });

  it('prevents double-accept from creating two held prices (409 on second accept)', async () => {
    const { hasura, service } = makeMocks();
    const openOffer = {
      id: 'offer-1',
      conversation_id: 'conv-1',
      business_inventory_id: 'inv-1',
      negotiated_inventory_id: 'inv-1',
      item_id: 'item-1',
      business_id: 'biz-1',
      business_location_id: 'loc-1',
      client_user_id: 'client-1',
      merchant_user_id: 'merchant-1',
      currency: 'XAF',
      quantity: 1,
      listed_unit_price: 10000,
      current_amount: 8500,
      last_actor_role: 'client',
      counter_count: 0,
      status: 'pending',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      responded_at: null,
      accepted_at: null,
      declined_at: null,
      decline_reason: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    hasura.executeQuery
      .mockResolvedValueOnce({ item_price_offers_by_pk: openOffer })
      .mockResolvedValueOnce({ business_inventory_by_pk: baseInventory() })
      .mockResolvedValueOnce({
        application_configurations: [{ boolean_value: true }],
      });

    // Conditional update sees affected_rows: 0 because concurrent accept already won
    hasura.executeMutation.mockResolvedValueOnce({
      update_item_price_offers: { affected_rows: 0, returning: [] },
    });

    await expect(service.acceptOffer('merchant-1', 'offer-1')).rejects.toThrow(
      ConflictException
    );
    expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
  });

  it('atomically claims negotiated price holds during checkout', async () => {
    const { hasura, service } = makeMocks();
    hasura.executeMutation
      .mockResolvedValueOnce({ update_item_negotiated_prices: { affected_rows: 1 } })
      .mockResolvedValueOnce({ update_item_negotiated_prices: { affected_rows: 0 } });

    expect(await service.claimNegotiatedPriceHold('hold-1')).toBe(true);
    expect(await service.claimNegotiatedPriceHold('hold-1')).toBe(false);
  });

  it('accepts merchant counter-offer in merchant terms and converts to buyer terms for the client', async () => {
    const { hasura, notifications, service } = makeMocks();
    const inv = baseInventory();
    // added_to_price mode: selling_price = 10000, commission_bps = 700 (7%), buyer_price = 10753
    inv.selling_price = 10000;
    inv.buyer_price = 10753;
    inv.client_price = 10753;
    inv.commission_bps = 700;
    inv.business_location.commission_pricing_mode = 'added_to_price';

    const openOffer = {
      id: 'offer-dual-1',
      conversation_id: 'conv-1',
      business_inventory_id: 'inv-1',
      negotiated_inventory_id: 'inv-1',
      item_id: 'item-1',
      business_id: 'biz-1',
      business_location_id: 'loc-1',
      client_user_id: 'client-1',
      merchant_user_id: 'merchant-1',
      currency: 'XAF',
      quantity: 1,
      listed_unit_price: 10753,
      merchant_listed_unit_price: 10000,
      current_amount: 8600,
      merchant_amount: 7998,
      last_actor_role: 'client' as const,
      counter_count: 0,
      status: 'pending' as const,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      responded_at: null,
      accepted_at: null,
      declined_at: null,
      decline_reason: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    hasura.executeQuery
      .mockResolvedValueOnce({ item_price_offers_by_pk: openOffer })
      .mockResolvedValueOnce({ business_inventory_by_pk: inv })
      .mockResolvedValueOnce({ application_configurations: [{ boolean_value: true }] })
      .mockResolvedValueOnce({ users_by_pk: { preferred_language: 'en' } });

    hasura.executeMutation
      .mockImplementationOnce(async (_q: string, vars: any) => ({
        update_item_price_offers: {
          affected_rows: 1,
          returning: [
            {
              ...openOffer,
              status: 'countered',
              current_amount: vars.amount,
              merchant_amount: vars.merchantAmount,
              last_actor_role: 'merchant',
              counter_count: 1,
            },
          ],
        },
      }))
      .mockResolvedValueOnce({
        insert_item_conversation_messages_one: {
          id: 'msg-counter-1',
          conversation_id: 'conv-1',
          sender_user_id: 'merchant-1',
          sender_role: 'merchant',
          message_type: 'price_counter',
          body: 'Counter-offered 9,000 XAF',
          was_masked: false,
          metadata: {},
          created_at: new Date().toISOString(),
        },
      })
      .mockResolvedValueOnce({ update_item_conversations_by_pk: { id: 'conv-1' } });

    // Merchant counters with 9,000 XAF (merchant terms, <= 10,000 selling_price)
    const res = await service.counterOffer('merchant-1', 'offer-dual-1', {
      amount: 9000,
      note: 'Best I can do',
    });

    // Stored merchantAmount is 9,000; currentAmount (buyer terms) is grossed up > 9,000 and <= 10,753
    expect(res.offer.merchantAmount).toBe(9000);
    expect(res.offer.merchantListedUnitPrice).toBe(10000);
    expect(res.offer.currentAmount).toBeGreaterThan(9000);
    expect(res.offer.currentAmount).toBeLessThanOrEqual(10753);

    // Push notification to client shows the buyer-basis amount (not 9,000)
    expect(notifications.sendItemConversationNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'client-1',
        persona: 'client',
        body: expect.not.stringContaining('9,000'),
      })
    );
  });

  const openOffer = (overrides: Record<string, any> = {}) => ({
    id: 'offer-1',
    conversation_id: 'conv-1',
    business_inventory_id: 'inv-1',
    negotiated_inventory_id: 'inv-1',
    item_id: 'item-1',
    business_id: 'biz-1',
    business_location_id: 'loc-1',
    client_user_id: 'client-1',
    merchant_user_id: 'merchant-1',
    currency: 'XAF',
    quantity: 1,
    listed_unit_price: 10000,
    merchant_listed_unit_price: 10000,
    current_amount: 8500,
    merchant_amount: 8500,
    last_actor_role: 'client' as const,
    counter_count: 0,
    status: 'pending' as const,
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    responded_at: null,
    accepted_at: null,
    declined_at: null,
    decline_reason: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  });

  const routeNegotiationQueries = (
    hasura: { executeQuery: jest.Mock },
    state: {
      inv?: ReturnType<typeof baseInventory>;
      offer?: ReturnType<typeof openOffer> | null;
      hold?: Record<string, any> | null;
      openOffer?: ReturnType<typeof openOffer> | null;
      dailyCount?: number;
      marketEnabled?: boolean;
    } = {}
  ) => {
    hasura.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('GetInventoryForNegotiation')) {
        return { business_inventory_by_pk: state.inv ?? baseInventory() };
      }
      if (query.includes('IsMarketNegotiationEnabled')) {
        return {
          application_configurations: [
            { boolean_value: state.marketEnabled ?? true },
          ],
        };
      }
      if (query.includes('CountDailyClientOffers')) {
        return {
          item_price_offers_aggregate: {
            aggregate: { count: state.dailyCount ?? 0 },
          },
        };
      }
      if (query.includes('FindActiveNegotiatedPrice')) {
        return {
          item_negotiated_prices: state.hold ? [state.hold] : [],
        };
      }
      if (query.includes('FindOpenPriceOffer')) {
        return { item_price_offers: state.openOffer ? [state.openOffer] : [] };
      }
      if (query.includes('GetPriceOfferById')) {
        return { item_price_offers_by_pk: state.offer ?? openOffer() };
      }
      if (query.includes('GetUserForNegotiation')) {
        return {
          users_by_pk: {
            first_name: 'Alice',
            last_name: 'Ngo',
            preferred_language: 'en',
          },
        };
      }
      if (query.includes('FindConvForNegotiation')) {
        return { item_conversations: [{ id: 'conv-1' }] };
      }
      if (query.includes('GetConversationOffers')) {
        return { item_price_offers: state.offer ? [state.offer] : [] };
      }
      if (query.includes('GetConversationActiveHold')) {
        return { item_negotiated_prices: state.hold ? [state.hold] : [] };
      }
      if (query.includes('FindActiveNegotiatedPricesForCheckout')) {
        return { item_negotiated_prices: state.hold ? [state.hold] : [] };
      }
      return {};
    });
  };

  it('rejects proposeOffer when the merchant tries to negotiate on their own item', async () => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura);

    await expect(
      service.proposeOffer('merchant-1', {
        businessInventoryId: 'inv-1',
        amount: 8500,
      })
    ).rejects.toThrow(BadRequestException);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('forbids a stranger from accepting, countering, or declining a price offer', async () => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura, { offer: openOffer() });

    await expect(service.acceptOffer('attacker', 'offer-1')).rejects.toThrow(
      ForbiddenException
    );
    await expect(
      service.counterOffer('attacker', 'offer-1', { amount: 8000 })
    ).rejects.toThrow(ForbiddenException);
    await expect(service.declineOffer('attacker', 'offer-1')).rejects.toThrow(
      ForbiddenException
    );
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('blocks a new offer while the client already holds an accepted price', async () => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura, {
      hold: {
        id: 'hold-1',
        business_inventory_id: 'inv-1',
        negotiated_inventory_id: 'inv-1',
        status: 'active',
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      },
    });

    await expect(
      service.proposeOffer('client-1', {
        businessInventoryId: 'inv-1',
        amount: 8500,
      })
    ).rejects.toThrow(ConflictException);
  });

  it('blocks a second open offer for the same client and item', async () => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura, { openOffer: openOffer() });
    hasura.executeMutation.mockResolvedValue({
      update_item_price_offers: { affected_rows: 0 },
    });

    await expect(
      service.proposeOffer('client-1', {
        businessInventoryId: 'inv-1',
        amount: 8500,
      })
    ).rejects.toThrow(ConflictException);
  });

  it('masks a phone number in the offer note before storing the conversation message', async () => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura);
    hasura.executeMutation.mockImplementation(async (query: string, vars: any) => {
      if (query.includes('ExpireStaleOffersBeforeInsert')) {
        return { update_item_price_offers: { affected_rows: 0 } };
      }
      if (query.includes('InsertPriceOffer')) {
        return {
          insert_item_price_offers_one: openOffer({
            current_amount: vars.object.current_amount,
            merchant_amount: vars.object.merchant_amount,
          }),
        };
      }
      if (query.includes('InsertOfferMessage')) {
        return {
          insert_item_conversation_messages_one: {
            id: 'msg-1',
            conversation_id: 'conv-1',
            sender_user_id: vars.object.sender_user_id,
            sender_role: vars.object.sender_role,
            message_type: vars.object.message_type,
            body: vars.object.body,
            was_masked: vars.object.was_masked,
            metadata: vars.object.metadata,
            created_at: vars.object.created_at,
          },
        };
      }
      return { update_item_conversations_by_pk: { id: 'conv-1' } };
    });

    const res = await service.proposeOffer('client-1', {
      businessInventoryId: 'inv-1',
      amount: 8500,
      note: 'Call me at +237690001122',
    });

    expect(res.message.wasMasked).toBe(true);
    expect(res.message.body).toContain('[number hidden]');
    expect(res.message.body).not.toContain('690001122');
    expect(res.offer.merchantAmount).toBeNull();
    expect(res.offer.merchantListedUnitPrice).toBeNull();
  });

  it('accepts an open offer, stores a 24-hour hold, and hides merchant amounts from the client', async () => {
    const { hasura, notifications, service } = makeMocks();
    const offer = openOffer();
    routeNegotiationQueries(hasura, { offer });
    let insertedHold: Record<string, any> | undefined;
    hasura.executeMutation.mockImplementation(async (query: string, vars: any) => {
      if (query.includes('AcceptPriceOffer')) {
        return {
          update_item_price_offers: {
            affected_rows: 1,
            returning: [{ ...offer, status: 'accepted', accepted_at: vars.now }],
          },
        };
      }
      if (query.includes('ExpireStaleHoldsBeforeInsert')) {
        return { update_item_negotiated_prices: { affected_rows: 0 } };
      }
      if (query.includes('InsertNegotiatedPrice')) {
        insertedHold = vars.object;
        return {
          insert_item_negotiated_prices_one: {
            id: 'hold-1',
            ...vars.object,
            consumed_order_id: null,
            consumed_at: null,
          },
        };
      }
      if (query.includes('InsertOfferMessage')) {
        return {
          insert_item_conversation_messages_one: {
            id: 'msg-accept',
            conversation_id: 'conv-1',
            sender_user_id: vars.object.sender_user_id,
            sender_role: vars.object.sender_role,
            message_type: vars.object.message_type,
            body: vars.object.body,
            was_masked: vars.object.was_masked,
            metadata: vars.object.metadata,
            created_at: vars.object.created_at,
          },
        };
      }
      return { update_item_conversations_by_pk: { id: 'conv-1' } };
    });

    const before = Date.now();
    const res = await service.acceptOffer('merchant-1', 'offer-1');
    const holdMs = Date.parse(insertedHold!.expires_at) - before;

    expect(insertedHold).toEqual(
      expect.objectContaining({
        offer_id: 'offer-1',
        agreed_unit_price: 8500,
        merchant_agreed_unit_price: 8500,
        status: 'active',
        quantity: 1,
      })
    );
    expect(holdMs).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(holdMs).toBeLessThan(25 * 60 * 60 * 1000);
    expect(res.negotiatedPrice.agreedUnitPrice).toBe(8500);
    expect(res.negotiatedPrice.merchantAgreedUnitPrice).toBe(8500);
    expect(res.offer.merchantAmount).toBe(8500);
    expect(notifications.sendItemConversationNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'client-1',
        persona: 'client',
      })
    );
  });

  it('lets the client accept a merchant counter and still hides merchant amounts', async () => {
    const { hasura, service } = makeMocks();
    const offer = openOffer({
      last_actor_role: 'merchant',
      status: 'countered',
      current_amount: 9000,
      merchant_amount: 9000,
    });
    routeNegotiationQueries(hasura, { offer });
    hasura.executeMutation.mockImplementation(async (query: string, vars: any) => {
      if (query.includes('AcceptPriceOffer')) {
        return {
          update_item_price_offers: {
            affected_rows: 1,
            returning: [{ ...offer, status: 'accepted', accepted_at: vars.now }],
          },
        };
      }
      if (query.includes('ExpireStaleHoldsBeforeInsert')) {
        return { update_item_negotiated_prices: { affected_rows: 0 } };
      }
      if (query.includes('InsertNegotiatedPrice')) {
        return {
          insert_item_negotiated_prices_one: {
            id: 'hold-2',
            ...vars.object,
            consumed_order_id: null,
            consumed_at: null,
          },
        };
      }
      if (query.includes('InsertOfferMessage')) {
        return {
          insert_item_conversation_messages_one: {
            id: 'msg-accept-client',
            conversation_id: 'conv-1',
            sender_user_id: vars.object.sender_user_id,
            sender_role: vars.object.sender_role,
            message_type: vars.object.message_type,
            body: vars.object.body,
            was_masked: vars.object.was_masked,
            metadata: vars.object.metadata,
            created_at: vars.object.created_at,
          },
        };
      }
      return { update_item_conversations_by_pk: { id: 'conv-1' } };
    });

    const res = await service.acceptOffer('client-1', 'offer-1');
    expect(res.negotiatedPrice.agreedUnitPrice).toBe(9000);
    expect(res.offer.merchantAmount).toBeNull();
    expect(res.negotiatedPrice.merchantAgreedUnitPrice).toBeNull();
    expect(res.negotiatedPrice.merchantNetAmount).toBeNull();
  });

  it('returns 409 when a counter-offer loses the conditional update race', async () => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura, {
      offer: openOffer({ last_actor_role: 'merchant', status: 'countered' }),
    });
    hasura.executeMutation.mockResolvedValueOnce({
      update_item_price_offers: { affected_rows: 0, returning: [] },
    });

    await expect(
      service.counterOffer('client-1', 'offer-1', { amount: 8200 })
    ).rejects.toThrow(ConflictException);
  });

  it('keeps the newest active hold when checkout finds two rows for one inventory', async () => {
    const { hasura, service } = makeMocks();
    hasura.executeQuery.mockResolvedValueOnce({
      item_negotiated_prices: [
        {
          id: 'hold-new',
          offer_id: 'offer-new',
          business_inventory_id: 'inv-1',
          negotiated_inventory_id: 'inv-1',
          agreed_unit_price: 8200,
          currency: 'XAF',
          quantity: 1,
          status: 'active',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
          created_at: '2027-01-02T12:00:00.000Z',
        },
        {
          id: 'hold-old',
          offer_id: 'offer-old',
          business_inventory_id: 'inv-1',
          negotiated_inventory_id: 'inv-1',
          agreed_unit_price: 7000,
          currency: 'XAF',
          quantity: 1,
          status: 'active',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
          created_at: '2027-01-01T12:00:00.000Z',
        },
      ],
    });

    const holds = await service.findActiveNegotiatedPricesForCheckout(
      'client-1',
      ['inv-1', 'inv-1']
    );
    expect(holds.size).toBe(1);
    expect(holds.get('inv-1')?.id).toBe('hold-new');
    expect(holds.get('inv-1')?.agreedUnitPrice).toBe(8200);
  });

  it('releases a claimed hold only when no order is attached yet', async () => {
    const { hasura, service } = makeMocks();
    hasura.executeMutation.mockResolvedValue({
      update_item_negotiated_prices: { affected_rows: 1 },
    });

    await service.releaseNegotiatedPriceHold('hold-1');
    expect(hasura.executeMutation.mock.calls[0][0]).toContain(
      'consumed_order_id: { _is_null: true }'
    );
    expect(hasura.executeMutation.mock.calls[0][0]).toContain(
      'status: { _eq: "consumed" }'
    );

    await service.attachOrderToNegotiatedPriceHold('hold-1', 'order-1');
    expect(hasura.executeMutation.mock.calls[1][1]).toEqual(
      expect.objectContaining({ id: 'hold-1', orderId: 'order-1' })
    );
  });

  it('hides open offers and holds from anonymous item negotiation metadata', async () => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura, {
      openOffer: openOffer(),
      hold: { id: 'hold-1' },
    });

    const meta = await service.getItemNegotiationMeta('inv-1');
    expect(meta.negotiationEligible).toBe(true);
    expect(meta.activeOffer).toBeNull();
    expect(meta.activeNegotiatedPrice).toBeNull();
    expect(
      hasura.executeQuery.mock.calls.some((call) =>
        String(call[0]).includes('FindOpenPriceOffer')
      )
    ).toBe(false);
  });

  it('does not treat an expired pending offer as the active conversation offer', async () => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura, {
      offer: openOffer({
        expires_at: new Date(Date.now() - 60_000).toISOString(),
      }),
    });

    const state = await service.getConversationNegotiationState({
      conversationId: 'conv-1',
      businessInventoryId: 'inv-1',
      viewerRole: 'client',
    });
    expect(state.activeOffer).toBeNull();
    expect(state.offerHistory).toHaveLength(1);
    expect(state.offerHistory[0].merchantAmount).toBeNull();
  });
  describe.each([
    ['a specific variant', 'variant-blue'],
    ['the base item', null],
  ])('recording the negotiated selection for %s', (_name, variantId) => {
    it('stores the inventory and variant on the offer and copies them to the reserved price and checkout', async () => {
      const { hasura, service } = makeMocks();
      const state: { inv: any; offer?: any; hold?: any } = {
        inv: baseInventory({ item_variant_id: variantId }),
      };
      routeNegotiationQueries(hasura, state);
      hasura.executeMutation.mockImplementation(async (query: string, vars: any) => {
        if (query.includes('InsertPriceOffer')) {
          state.offer = openOffer(vars.object);
          return { insert_item_price_offers_one: state.offer };
        }
        if (query.includes('AcceptPriceOffer')) {
          state.offer = { ...state.offer, status: 'accepted' };
          return {
            update_item_price_offers: {
              affected_rows: 1,
              returning: [state.offer],
            },
          };
        }
        if (query.includes('InsertNegotiatedPrice')) {
          state.hold = {
            id: 'hold-1',
            ...vars.object,
            consumed_order_id: null,
            consumed_at: null,
          };
          return { insert_item_negotiated_prices_one: state.hold };
        }
        if (query.includes('InsertOfferMessage')) {
          return {
            insert_item_conversation_messages_one: {
              id: 'msg-1',
              conversation_id: 'conv-1',
              sender_user_id: vars.object.sender_user_id,
              sender_role: vars.object.sender_role,
              message_type: vars.object.message_type,
              body: vars.object.body,
              was_masked: false,
              metadata: vars.object.metadata,
              created_at: vars.object.created_at,
            },
          };
        }
        return {
          update_item_price_offers: { affected_rows: 0 },
          update_item_negotiated_prices: { affected_rows: 0 },
          update_item_conversations_by_pk: { id: 'conv-1' },
        };
      });

      await service.proposeOffer('client-1', {
        businessInventoryId: 'inv-1',
        amount: 8500,
      });
      expect(state.offer).toEqual(
        expect.objectContaining({
          negotiated_inventory_id: 'inv-1',
          item_variant_id: variantId,
        })
      );

      await service.acceptOffer('merchant-1', 'offer-1');
      expect(state.hold).toEqual(
        expect.objectContaining({
          negotiated_inventory_id: 'inv-1',
          item_variant_id: variantId,
        })
      );

      const holds = await service.findActiveNegotiatedPricesForCheckout(
        'client-1',
        ['inv-1']
      );
      expect(holds.get('inv-1')).toEqual(
        expect.objectContaining({
          negotiatedInventoryId: 'inv-1',
          itemVariantId: variantId,
        })
      );
    });
  });

  it.each([
    ['an unbound offer', { negotiated_inventory_id: null }, null],
    [
      'an offer whose inventory now belongs to another variant',
      { item_variant_id: 'variant-blue' },
      'variant-red',
    ],
  ])('refuses to accept or counter %s', async (_name, overrides, currentVariant) => {
    const { hasura, service } = makeMocks();
    routeNegotiationQueries(hasura, {
      inv: baseInventory({ item_variant_id: currentVariant }),
      offer: openOffer(overrides),
    });

    await expect(service.acceptOffer('merchant-1', 'offer-1')).rejects.toThrow(
      ConflictException
    );
    await expect(
      service.counterOffer('merchant-1', 'offer-1', { amount: 9000 } as any)
    ).rejects.toThrow(ConflictException);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });
});
