import {
  BadRequestException,
  ConflictException,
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
});
