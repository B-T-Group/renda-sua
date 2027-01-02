import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
} from '@nestjs/common';
import {
  ItemConversationsService,
  MAX_DAILY_INQUIRIES_PER_CLIENT,
  onHandQuantityForZeroAvailable,
} from './item-conversations.service';

describe('ItemConversationsService', () => {
  const executeQuery = jest.fn();
  const executeMutation = jest.fn();
  const sendItemConversationNotification = jest.fn();

  const service = new ItemConversationsService(
    { executeQuery, executeMutation } as never,
    { sendItemConversationNotification } as never
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const sampleShopInventory = {
    id: 'inv-1',
    item_id: 'item-1',
    business_location_id: 'loc-1',
    selling_price: 25000,
    buyer_price: 28500,
    client_price: 28500,
    is_active: true,
    quantity: 3,
    reserved_quantity: 0,
    computed_available_quantity: 3,
    availability_confirmed_at: null,
    business_location: {
      id: 'loc-1',
      name: 'Akwa',
      is_restaurant: false,
      location_type: 'store',
      business_id: 'biz-1',
      address: { city: 'Douala' },
      business: {
        id: 'biz-1',
        name: 'Atelier Nkeng',
        user_id: 'merchant-1',
      },
    },
    item: {
      id: 'item-1',
      name: 'Black leather handbag',
      currency: 'XAF',
      is_cooked_food: false,
      item_sub_category_id: 'sub-1',
      item_sub_category: { id: 'sub-1', item_category_id: 'cat-1' },
      item_images: [{ display_url: 'https://img/bag.jpg' }],
    },
  };

  it('rejects availability inquiries for restaurant menu items', async () => {
    executeQuery.mockResolvedValueOnce({
      business_inventory_by_pk: {
        ...sampleShopInventory,
        business_location: {
          ...sampleShopInventory.business_location,
          is_restaurant: true,
          location_type: 'restaurant',
        },
      },
    });

    await expect(
      service.createInquiry('client-1', { businessInventoryId: 'inv-1' })
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects self-inquiries by the merchant', async () => {
    executeQuery.mockResolvedValueOnce({
      business_inventory_by_pk: sampleShopInventory,
    });

    await expect(
      service.createInquiry('merchant-1', { businessInventoryId: 'inv-1' })
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects duplicate open inquiry on the same item with 409 and conversationId', async () => {
    executeQuery
      .mockResolvedValueOnce({ business_inventory_by_pk: sampleShopInventory })
      .mockResolvedValueOnce({
        item_conversations: [{ id: 'conv-existing', status: 'open' }],
      });

    await expect(
      service.createInquiry('client-1', { businessInventoryId: 'inv-1' })
    ).rejects.toThrow(ConflictException);
  });

  it('enforces daily rate limit per client', async () => {
    executeQuery
      .mockResolvedValueOnce({ business_inventory_by_pk: sampleShopInventory })
      .mockResolvedValueOnce({ item_conversations: [] })
      .mockResolvedValueOnce({
        item_conversations_aggregate: {
          aggregate: { count: MAX_DAILY_INQUIRIES_PER_CLIENT },
        },
      });

    await expect(
      service.createInquiry('client-1', { businessInventoryId: 'inv-1' })
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
  });

  it('creates an inquiry, masks phone numbers, and notifies the merchant', async () => {
    executeQuery
      .mockResolvedValueOnce({ business_inventory_by_pk: sampleShopInventory })
      .mockResolvedValueOnce({ item_conversations: [] })
      .mockResolvedValueOnce({
        item_conversations_aggregate: { aggregate: { count: 0 } },
      })
      .mockResolvedValueOnce({ users_by_pk: { first_name: 'Marie' } })
      .mockResolvedValueOnce({ item_conversations: [] }) // shop response history
      .mockResolvedValueOnce({ users_by_pk: { preferred_language: 'fr' } });

    executeMutation
      .mockResolvedValueOnce({
        insert_item_conversations_one: {
          id: 'conv-1',
          business_inventory_id: 'inv-1',
          item_id: 'item-1',
          business_id: 'biz-1',
          business_location_id: 'loc-1',
          client_user_id: 'client-1',
          merchant_user_id: 'merchant-1',
          client_first_name: 'Marie',
          status: 'open',
          inquiry_opened_at: '2027-01-01T10:00:00.000Z',
          first_merchant_reply_at: null,
          availability_confirmed_at: null,
          reminder_sent_at: null,
          closed_at: null,
          close_reason: null,
          last_message_at: '2027-01-01T10:00:00.000Z',
          last_message_preview: 'Is this still available? Call [number hidden]',
          client_last_read_at: '2027-01-01T10:00:00.000Z',
          merchant_last_read_at: null,
          client_unread_count: 0,
          merchant_unread_count: 1,
          created_at: '2027-01-01T10:00:00.000Z',
          updated_at: '2027-01-01T10:00:00.000Z',
          business_inventory: sampleShopInventory,
          item: sampleShopInventory.item,
          business: sampleShopInventory.business_location.business,
          business_location: sampleShopInventory.business_location,
        },
      })
      .mockResolvedValueOnce({
        insert_item_conversation_messages_one: {
          id: 'msg-1',
          conversation_id: 'conv-1',
          sender_user_id: 'client-1',
          sender_role: 'client',
          message_type: 'inquiry_asked',
          body: 'Is this still available?\nCall [number hidden]',
          was_masked: true,
          metadata: { maskedKinds: ['phone'] },
          created_at: '2027-01-01T10:00:00.000Z',
        },
      });

    const result = await service.createInquiry('client-1', {
      businessInventoryId: 'inv-1',
      question: 'Is this still available?',
      note: 'Call +237 699 27 75 97',
    });

    expect(result.conversation.id).toBe('conv-1');
    expect(result.conversation.item.buyerPrice).toBe(28500);
    expect(result.conversation.item.sellingPrice).toBeNull();
    expect(result.message.wasMasked).toBe(true);
    expect(result.message.body).toContain('[number hidden]');
    expect(result.shopAverageResponseMinutes).toBeNull();
    expect(sendItemConversationNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'merchant-1',
        conversationId: 'conv-1',
        messageType: 'ITEM_AVAILABILITY_INQUIRY',
        persona: 'business',
      })
    );
  });

  it('blocks non-participants from reading a conversation', async () => {
    executeQuery.mockResolvedValueOnce({
      item_conversations_by_pk: {
        id: 'conv-1',
        client_user_id: 'client-1',
        merchant_user_id: 'merchant-1',
        status: 'open',
      },
    });

    await expect(
      service.getConversation('stranger-99', 'conv-1')
    ).rejects.toThrow(ForbiddenException);
  });

  it('onHandQuantityForZeroAvailable keeps reserved units as on-hand', () => {
    expect(onHandQuantityForZeroAvailable(0)).toBe(0);
    expect(onHandQuantityForZeroAvailable(2)).toBe(2);
    expect(onHandQuantityForZeroAvailable(null)).toBe(0);
    expect(onHandQuantityForZeroAvailable(undefined)).toBe(0);
  });

  it('merchant respond unavailable with markOutOfStock sets inventory quantity to 0', async () => {
    const convRow = {
      id: 'conv-1',
      business_inventory_id: 'inv-1',
      item_id: 'item-1',
      business_id: 'biz-1',
      business_location_id: 'loc-1',
      client_user_id: 'client-1',
      merchant_user_id: 'merchant-1',
      client_first_name: 'Marie',
      status: 'open',
      inquiry_opened_at: '2027-01-01T10:00:00.000Z',
      first_merchant_reply_at: null,
      availability_confirmed_at: null,
      reminder_sent_at: null,
      closed_at: null,
      close_reason: null,
      last_message_at: '2027-01-01T10:00:00.000Z',
      last_message_preview: 'Is this still available?',
      client_last_read_at: null,
      merchant_last_read_at: null,
      client_unread_count: 0,
      merchant_unread_count: 1,
      created_at: '2027-01-01T10:00:00.000Z',
      updated_at: '2027-01-01T10:00:00.000Z',
      business_inventory: sampleShopInventory,
      item: sampleShopInventory.item,
      business: sampleShopInventory.business_location.business,
      business_location: sampleShopInventory.business_location,
    };

    executeQuery
      .mockResolvedValueOnce({ item_conversations_by_pk: convRow })
      .mockResolvedValueOnce({ business_inventory_by_pk: sampleShopInventory })
      .mockResolvedValueOnce({ users_by_pk: { preferred_language: 'en' } });

    executeMutation
      .mockResolvedValueOnce({ update_business_inventory: { affected_rows: 1 } })
      .mockResolvedValueOnce({
        insert_item_conversation_messages_one: {
          id: 'msg-2',
          conversation_id: 'conv-1',
          sender_user_id: 'merchant-1',
          sender_role: 'merchant',
          message_type: 'availability_unavailable',
          body: 'Sorry, this item is currently unavailable.',
          was_masked: false,
          metadata: { markedOutOfStock: true },
          created_at: '2027-01-01T10:15:00.000Z',
        },
      })
      .mockResolvedValueOnce({
        update_item_conversations_by_pk: {
          ...convRow,
          status: 'unavailable',
          client_unread_count: 1,
          merchant_unread_count: 0,
        },
      });

    const res = await service.respondToInquiry('merchant-1', 'conv-1', {
      action: 'unavailable',
      markOutOfStock: true,
    });

    expect(res.markedOutOfStock).toBe(true);
    expect(res.conversation.status).toBe('unavailable');
    // Merchant view never sees buyerPrice (client service fee/commission)
    expect(res.conversation.item.buyerPrice).toBeNull();
    expect(res.conversation.item.sellingPrice).toBe(25000);
    expect(executeMutation).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('$quantity: Int!'),
      {
        where: {
          id: { _eq: 'inv-1' },
          reserved_quantity: { _eq: 0 },
          quantity: { _eq: 3 },
        },
        quantity: 0,
      }
    );
  });

  it('merchant markOutOfStock keeps reserved units as on-hand so completion cannot go negative', async () => {
    const reservedInventory = {
      ...sampleShopInventory,
      quantity: 5,
      reserved_quantity: 2,
      computed_available_quantity: 3,
    };
    const convRow = {
      id: 'conv-1',
      business_inventory_id: 'inv-1',
      item_id: 'item-1',
      business_id: 'biz-1',
      business_location_id: 'loc-1',
      client_user_id: 'client-1',
      merchant_user_id: 'merchant-1',
      client_first_name: 'Marie',
      status: 'open',
      inquiry_opened_at: '2027-01-01T10:00:00.000Z',
      first_merchant_reply_at: null,
      availability_confirmed_at: null,
      reminder_sent_at: null,
      closed_at: null,
      close_reason: null,
      last_message_at: '2027-01-01T10:00:00.000Z',
      last_message_preview: 'Is this still available?',
      client_last_read_at: null,
      merchant_last_read_at: null,
      client_unread_count: 0,
      merchant_unread_count: 1,
      created_at: '2027-01-01T10:00:00.000Z',
      updated_at: '2027-01-01T10:00:00.000Z',
      business_inventory: reservedInventory,
      item: reservedInventory.item,
      business: reservedInventory.business_location.business,
      business_location: reservedInventory.business_location,
    };

    executeQuery
      .mockResolvedValueOnce({ item_conversations_by_pk: convRow })
      .mockResolvedValueOnce({ business_inventory_by_pk: reservedInventory })
      .mockResolvedValueOnce({ users_by_pk: { preferred_language: 'en' } });

    executeMutation
      .mockResolvedValueOnce({ update_business_inventory: { affected_rows: 1 } })
      .mockResolvedValueOnce({
        insert_item_conversation_messages_one: {
          id: 'msg-2',
          conversation_id: 'conv-1',
          sender_user_id: 'merchant-1',
          sender_role: 'merchant',
          message_type: 'availability_unavailable',
          body: 'Sorry, this item is currently unavailable.',
          was_masked: false,
          metadata: { markedOutOfStock: true },
          created_at: '2027-01-01T10:15:00.000Z',
        },
      })
      .mockResolvedValueOnce({
        update_item_conversations_by_pk: {
          ...convRow,
          status: 'unavailable',
          client_unread_count: 1,
          merchant_unread_count: 0,
        },
      });

    await service.respondToInquiry('merchant-1', 'conv-1', {
      action: 'unavailable',
      markOutOfStock: true,
    });

    expect(executeMutation).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('$quantity: Int!'),
      {
        where: {
          id: { _eq: 'inv-1' },
          reserved_quantity: { _eq: 2 },
          quantity: { _eq: 5 },
        },
        quantity: 2,
      }
    );
  });

  it('retries marking out of stock when a reservation changes before the write', async () => {
    executeQuery
      .mockResolvedValueOnce({
        business_inventory_by_pk: {
          ...sampleShopInventory,
          quantity: 5,
          reserved_quantity: 2,
        },
      })
      .mockResolvedValueOnce({
        business_inventory_by_pk: {
          ...sampleShopInventory,
          quantity: 5,
          reserved_quantity: 3,
        },
      });
    executeMutation
      .mockResolvedValueOnce({ update_business_inventory: { affected_rows: 0 } })
      .mockResolvedValueOnce({ update_business_inventory: { affected_rows: 1 } });

    await (service as unknown as { markInventoryOutOfStock(id: string): Promise<void> }).markInventoryOutOfStock('inv-1');

    expect(executeMutation).toHaveBeenCalledTimes(2);
    expect(executeMutation.mock.calls[1][1]).toEqual({
      where: {
        id: { _eq: 'inv-1' },
        reserved_quantity: { _eq: 3 },
        quantity: { _eq: 5 },
      },
      quantity: 3,
    });
  });

  it('does not report an item out of stock when inventory keeps changing', async () => {
    const row = { ...sampleShopInventory, quantity: 5, reserved_quantity: 2 };
    for (let i = 0; i < 3; i++) {
      executeQuery
        .mockResolvedValueOnce(
          i === 0
            ? {
                item_conversations_by_pk: {
                  id: 'conv-1',
                  business_inventory_id: 'inv-1',
                  merchant_user_id: 'merchant-1',
                  status: 'open',
                  business_inventory: row,
                },
              }
            : { business_inventory_by_pk: row }
        );
      if (i === 0) {
        executeQuery.mockResolvedValueOnce({ business_inventory_by_pk: row });
      }
      executeMutation.mockResolvedValueOnce({
        update_business_inventory: { affected_rows: 0 },
      });
    }

    await expect(
      service.respondToInquiry('merchant-1', 'conv-1', {
        action: 'unavailable',
        markOutOfStock: true,
      })
    ).rejects.toThrow(ConflictException);
    expect(executeMutation).toHaveBeenCalledTimes(3);
    for (const call of executeMutation.mock.calls) {
      expect(call[0]).toContain('MarkInventoryOutOfStock');
    }
  });

  it('computes real average response minutes from answered inquiries and null when empty', async () => {
    executeQuery.mockResolvedValueOnce({ item_conversations: [] });
    expect(await service.getShopAverageResponseMinutes('biz-1')).toBeNull();

    executeQuery.mockResolvedValueOnce({
      item_conversations: [
        {
          inquiry_opened_at: '2027-01-01T10:00:00.000Z',
          first_merchant_reply_at: '2027-01-01T11:00:00.000Z', // 60m
        },
        {
          inquiry_opened_at: '2027-01-01T12:00:00.000Z',
          first_merchant_reply_at: '2027-01-01T14:00:00.000Z', // 120m
        },
      ],
    });
    expect(await service.getShopAverageResponseMinutes('biz-1')).toBe(90);
  });
});
