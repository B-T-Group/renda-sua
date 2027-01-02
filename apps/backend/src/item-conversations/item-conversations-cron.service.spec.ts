import { ItemConversationsCronService } from './item-conversations-cron.service';

describe('ItemConversationsCronService', () => {
  const executeQuery = jest.fn();
  const executeMutation = jest.fn();
  const sendItemConversationNotification = jest.fn();
  const loadUserPreferredLanguage = jest.fn().mockResolvedValue('fr');
  const insertMessage = jest.fn().mockResolvedValue({ id: 'sys-msg-1' });

  const cron = new ItemConversationsCronService(
    { executeQuery, executeMutation } as never,
    { sendItemConversationNotification } as never,
    { loadUserPreferredLanguage, insertMessage } as never
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sends 4-hour reminder to merchant only when claim succeeds', async () => {
    executeQuery.mockResolvedValueOnce({
      item_conversations: [
        {
          id: 'conv-1',
          client_user_id: 'client-1',
          merchant_user_id: 'merchant-1',
          client_first_name: 'Marie',
          item: { name: 'Sac en cuir' },
          business: { name: 'Atelier Nkeng' },
        },
      ],
    });
    executeMutation.mockResolvedValueOnce({
      update_item_conversations: { affected_rows: 1 },
    });

    const sent = await cron.sendMerchantReminders(new Date('2027-01-01T15:00:00.000Z'));
    expect(sent).toBe(1);
    expect(sendItemConversationNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'merchant-1',
        messageType: 'ITEM_AVAILABILITY_REMINDER',
        event: 'reminder_4h',
      })
    );
  });

  it('auto-closes inquiries unanswered after 24 hours and notifies the client', async () => {
    executeQuery.mockResolvedValueOnce({
      item_conversations: [
        {
          id: 'conv-2',
          client_user_id: 'client-2',
          merchant_user_id: 'merchant-2',
          client_first_name: 'Brice',
          item: { name: 'Black leather handbag' },
          business: { name: 'Atelier Nkeng' },
        },
      ],
    });
    executeMutation.mockResolvedValueOnce({
      update_item_conversations: { affected_rows: 1 },
    });

    const closed = await cron.autoCloseUnanswered(new Date('2027-01-02T15:00:00.000Z'));
    expect(closed).toBe(1);
    expect(insertMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'conv-2',
        senderRole: 'system',
        messageType: 'conversation_closed',
      })
    );
    expect(sendItemConversationNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'client-2',
        messageType: 'ITEM_AVAILABILITY_CLOSED',
        event: 'closed_24h',
      })
    );
  });

  it('expires stale open price offers and posts a system price_expired message', async () => {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        item_price_offers: [
          {
            id: 'offer-expired-1',
            conversation_id: 'conv-1',
            client_user_id: 'client-1',
            current_amount: 8500,
            currency: 'XAF',
          },
        ],
      }),
      executeMutation: jest.fn().mockResolvedValue({
        update_item_price_offers: { affected_rows: 1 },
      }),
    };
    const notifications = { sendItemConversationNotification: jest.fn() };
    const conversations = {
      loadUserPreferredLanguage: jest.fn().mockResolvedValue('fr'),
      insertMessage: jest.fn().mockResolvedValue(undefined),
    };
    const cron = new ItemConversationsCronService(
      hasura as any,
      notifications as any,
      conversations as any
    );

    const expired = await cron.expireStalePriceOffers(
      new Date('2027-01-03T12:00:00.000Z')
    );
    expect(expired).toBe(1);
    expect(conversations.insertMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'conv-1',
        senderRole: 'system',
        messageType: 'price_expired',
      })
    );
  });

  it('does not post a second price_expired message when another worker already claimed the offer', async () => {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        item_price_offers: [
          {
            id: 'offer-expired-1',
            conversation_id: 'conv-1',
            client_user_id: 'client-1',
            current_amount: 8500,
            currency: 'XAF',
          },
        ],
      }),
      executeMutation: jest.fn().mockResolvedValue({
        update_item_price_offers: { affected_rows: 0 },
      }),
    };
    const conversations = {
      loadUserPreferredLanguage: jest.fn(),
      insertMessage: jest.fn(),
    };
    const cron = new ItemConversationsCronService(
      hasura as any,
      { sendItemConversationNotification: jest.fn() } as any,
      conversations as any
    );

    const expired = await cron.expireStalePriceOffers(
      new Date('2027-01-03T12:00:00.000Z')
    );
    expect(expired).toBe(0);
    expect(conversations.insertMessage).not.toHaveBeenCalled();
  });

  it('expires stale 24-hour negotiated price holds', async () => {
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({
        update_item_negotiated_prices: { affected_rows: 3 },
      }),
    };
    const cron = new ItemConversationsCronService(
      hasura as any,
      {} as any,
      {} as any
    );

    const expired = await cron.expireStaleNegotiatedPrices(
      new Date('2027-01-03T12:00:00.000Z')
    );
    expect(expired).toBe(3);
  });
});
