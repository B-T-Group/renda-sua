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
});
