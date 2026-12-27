import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AdminWhatsAppInboxService } from './admin-whatsapp-inbox.service';

describe('AdminWhatsAppInboxService', () => {
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const whatsApp = {
    isConfigured: jest.fn().mockReturnValue(true),
    sendSessionText: jest.fn(),
    downloadMedia: jest.fn(),
  };
  const inbox = {
    persistOutbound: jest.fn().mockResolvedValue('msg-1'),
  };

  const openConversation = {
    id: '11111111-1111-4111-8111-111111111111',
    wa_id: '15557654321',
    customer_phone: '15557654321',
    user_id: null,
    last_customer_message_at: new Date().toISOString(),
    last_message_at: new Date().toISOString(),
    last_message_preview: 'Hi',
    unread_count: 1,
    status: 'open' as const,
    user: null,
  };

  let service: AdminWhatsAppInboxService;

  afterEach(() => {
    jest.useRealTimers();
  });

  const NOW = new Date('2026-12-27T14:00:00.000Z');
  const CUTOFF = new Date(NOW.getTime() - 24 * 60 * 60 * 1000).toISOString();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: NOW });
    whatsApp.isConfigured.mockReturnValue(true);
    service = new AdminWhatsAppInboxService(
      hasura as never,
      whatsApp as never,
      inbox as never
    );
  });

  it('lists conversations', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations: [openConversation],
      whatsapp_conversations_aggregate: { aggregate: { count: 1 } },
    });
    const result = await service.listConversations({ status: 'open' });
    expect(result.total).toBe(1);
    expect(result.items[0].waId).toBe('15557654321');
    expect(result.items[0].canReply).toBe(true);
    expect(hasura.executeQuery).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        where: {
          _and: [
            { last_customer_message_at: { _is_null: false } },
            { status: { _eq: 'open' } },
            { last_customer_message_at: { _gte: CUTOFF } },
          ],
        },
      })
    );
  });

  it('orders conversations most recent first, regardless of unread count', async () => {
    const recentRead = {
      ...openConversation,
      id: '22222222-2222-4222-8222-222222222222',
      last_message_at: '2026-12-19T08:24:38.000Z',
      unread_count: 0,
    };
    const olderUnread = {
      ...openConversation,
      id: '33333333-3333-4333-8333-333333333333',
      last_message_at: '2026-11-21T06:50:27.000Z',
      unread_count: 2,
    };
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations: [recentRead, olderUnread],
      whatsapp_conversations_aggregate: { aggregate: { count: 2 } },
    });

    const result = await service.listConversations({ status: 'open' });

    const query = hasura.executeQuery.mock.calls[0][0] as string;
    expect(query).toContain(
      'order_by: [{ last_message_at: desc }, { id: desc }]'
    );
    expect(query).not.toContain('unread_count: desc');
    expect(result.items.map((c) => c.id)).toEqual([
      recentRead.id,
      olderUnread.id,
    ]);
  });

  it('rejects reply when session expired', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations_by_pk: {
        ...openConversation,
        last_customer_message_at: new Date(
          Date.now() - 25 * 60 * 60 * 1000
        ).toISOString(),
      },
    });
    await expect(
      service.sendReply(openConversation.id, 'agent-1', { body: 'Hello' })
    ).rejects.toBeInstanceOf(ConflictException);
    expect(whatsApp.sendSessionText).not.toHaveBeenCalled();
  });

  it('sends session text and persists outbound', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        whatsapp_conversations_by_pk: openConversation,
      })
      .mockResolvedValueOnce({
        whatsapp_conversations_by_pk: {
          ...openConversation,
          unread_count: 0,
          last_message_preview: 'Hello',
        },
      });
    whatsApp.sendSessionText.mockResolvedValue({
      messages: [{ id: 'wamid.out' }],
    });

    const result = await service.sendReply(openConversation.id, 'agent-1', {
      body: 'Hello',
    });

    expect(whatsApp.sendSessionText).toHaveBeenCalledWith({
      to: '15557654321',
      body: 'Hello',
    });
    expect(inbox.persistOutbound).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'agent_inbox',
        wamid: 'wamid.out',
        senderUserId: 'agent-1',
      })
    );
    expect(result.wamid).toBe('wamid.out');
  });

  it('throws when conversation missing', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations_by_pk: null,
    });
    await expect(
      service.listMessages('11111111-1111-4111-8111-111111111111', {})
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('defaults the list filter to open and searches phone or user fields', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations: [],
      whatsapp_conversations_aggregate: { aggregate: { count: 0 } },
    });
    await service.listConversations({ search: '  Ada  ' });
    expect(hasura.executeQuery.mock.calls[0][1].where).toEqual({
      _and: [
        { last_customer_message_at: { _is_null: false } },
        { status: { _eq: 'open' } },
        { last_customer_message_at: { _gte: CUTOFF } },
        {
          _or: [
            { customer_phone: { _ilike: '%Ada%' } },
            { wa_id: { _ilike: '%Ada%' } },
            { user: { first_name: { _ilike: '%Ada%' } } },
            { user: { last_name: { _ilike: '%Ada%' } } },
            { user: { email: { _ilike: '%Ada%' } } },
          ],
        },
      ],
    });
  });

  it('lists every conversation when status is all', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations: [],
      whatsapp_conversations_aggregate: { aggregate: { count: 0 } },
    });
    await service.listConversations({ status: 'all' });
    expect(hasura.executeQuery.mock.calls[0][1].where).toEqual({
      last_customer_message_at: { _is_null: false },
    });
  });

  describe('list filter follows the 24h window', () => {
    const HOUR = 60 * 60 * 1000;
    const searchOr = (term: string) => ({
      _or: [
        { customer_phone: { _ilike: '%' + term + '%' } },
        { wa_id: { _ilike: '%' + term + '%' } },
        { user: { first_name: { _ilike: '%' + term + '%' } } },
        { user: { last_name: { _ilike: '%' + term + '%' } } },
        { user: { email: { _ilike: '%' + term + '%' } } },
      ],
    });
    const lastWhere = () => hasura.executeQuery.mock.calls[0][1].where;

    beforeEach(() => {
      hasura.executeQuery.mockResolvedValue({
        whatsapp_conversations: [],
        whatsapp_conversations_aggregate: { aggregate: { count: 0 } },
      });
    });

    it('open requires status open and a customer message within the last 24h', async () => {
      await service.listConversations({ status: 'open' });
      expect(lastWhere()).toEqual({
        _and: [
          { last_customer_message_at: { _is_null: false } },
          { status: { _eq: 'open' } },
          { last_customer_message_at: { _gte: '2026-12-26T14:00:00.000Z' } },
        ],
      });
    });

    it('closed includes admin-closed conversations and expired windows', async () => {
      await service.listConversations({ status: 'closed' });
      expect(lastWhere()).toEqual({
        _and: [
          { last_customer_message_at: { _is_null: false } },
          {
            _or: [
              { status: { _eq: 'closed' } },
              { last_customer_message_at: { _lt: '2026-12-26T14:00:00.000Z' } },
            ],
          },
        ],
      });
    });

    it('all ignores both status and the window', async () => {
      await service.listConversations({ status: 'all' });
      expect(lastWhere()).toEqual({
        last_customer_message_at: { _is_null: false },
      });
    });

    it('uses one cutoff for open and closed so the tabs partition the list', async () => {
      await service.listConversations({ status: 'open' });
      await service.listConversations({ status: 'closed' });
      const openCutoff =
        hasura.executeQuery.mock.calls[0][1].where._and[2]
          .last_customer_message_at._gte;
      const closedCutoff =
        hasura.executeQuery.mock.calls[1][1].where._and[1]._or[1]
          .last_customer_message_at._lt;
      expect(openCutoff).toBe(CUTOFF);
      expect(closedCutoff).toBe(CUTOFF);
    });

    it('moves the cutoff forward with the clock', async () => {
      jest.setSystemTime(new Date(NOW.getTime() + 3 * HOUR));
      await service.listConversations({ status: 'open' });
      expect(lastWhere()._and[2]).toEqual({
        last_customer_message_at: { _gte: '2026-12-26T17:00:00.000Z' },
      });
    });

    it('counts the tab total with the same window filter', async () => {
      await service.listConversations({ status: 'closed' });
      const query = hasura.executeQuery.mock.calls[0][0] as string;
      expect(query).toContain(
        'whatsapp_conversations_aggregate(where: $where)'
      );
      expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
    });

    it('combines the closed window filter with search', async () => {
      await service.listConversations({
        status: 'closed',
        search: ' Jacques ',
      });
      expect(lastWhere()).toEqual({
        _and: [
          { last_customer_message_at: { _is_null: false } },
          {
            _or: [
              { status: { _eq: 'closed' } },
              { last_customer_message_at: { _lt: CUTOFF } },
            ],
          },
          searchOr('Jacques'),
        ],
      });
    });

    it('combines the open window filter with search', async () => {
      await service.listConversations({ status: 'open', search: '237' });
      expect(lastWhere()).toEqual({
        _and: [
          { last_customer_message_at: { _is_null: false } },
          { status: { _eq: 'open' } },
          { last_customer_message_at: { _gte: CUTOFF } },
          searchOr('237'),
        ],
      });
    });

    it('combines all with search without adding a window clause', async () => {
      await service.listConversations({ status: 'all', search: 'Ada' });
      expect(lastWhere()).toEqual({
        _and: [
          { last_customer_message_at: { _is_null: false } },
          searchOr('Ada'),
        ],
      });
    });

    describe('row classification matches canReply at the boundary', () => {
      // Evaluates the Hasura predicate in JS so boundary semantics are checked
      // against the same 24h rule the reply composer uses (canReply).
      type WhereClause = {
        _and?: WhereClause[];
        _or?: WhereClause[];
        status?: { _eq: string };
        last_customer_message_at?: {
          _is_null?: boolean;
          _gte?: string;
          _lt?: string;
        };
      };
      const matches = (
        where: WhereClause,
        row: { status: string; last_customer_message_at: string | null }
      ): boolean => {
        if (where._and) return where._and.every((c) => matches(c, row));
        if (where._or) return where._or.some((c) => matches(c, row));
        if (where.status) return row.status === where.status._eq;
        const cond = where.last_customer_message_at;
        if (!cond) throw new Error('unexpected clause');
        const at = row.last_customer_message_at;
        if (cond._is_null === false) return at !== null;
        if (at === null) return false;
        if (cond._gte) return Date.parse(at) >= Date.parse(cond._gte);
        if (cond._lt) return Date.parse(at) < Date.parse(cond._lt);
        throw new Error('unexpected clause');
      };

      const whereFor = async (status: 'open' | 'closed' | 'all') => {
        hasura.executeQuery.mockClear();
        await service.listConversations({ status });
        return lastWhere();
      };

      const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

      const rows = [
        { name: 'open, active (<24h)', status: 'open', at: ago(2 * HOUR) },
        {
          name: 'open, exactly 24h (still replyable)',
          status: 'open',
          at: ago(24 * HOUR),
        },
        { name: 'open, just past 24h', status: 'open', at: ago(24 * HOUR + 1) },
        {
          name: 'open, expired (>24h)',
          status: 'open',
          at: ago(8 * 24 * HOUR),
        },
        { name: 'closed, active window', status: 'closed', at: ago(1 * HOUR) },
        {
          name: 'closed, expired window',
          status: 'closed',
          at: ago(3 * 24 * HOUR),
        },
      ];

      it.each(rows)('$name', async ({ status, at }) => {
        const row = { status, last_customer_message_at: at };
        const inOpen = matches(await whereFor('open'), row);
        const inClosed = matches(await whereFor('closed'), row);
        const windowActive = NOW.getTime() - Date.parse(at) <= 24 * HOUR;

        expect(matches(await whereFor('all'), row)).toBe(true);
        // Exactly one of Ouvertes / Fermées.
        expect(inOpen).toBe(!inClosed);
        expect(inOpen).toBe(status === 'open' && windowActive);
      });

      it('canReply agrees with the open tab for open-status rows', async () => {
        for (const { status, at } of rows.filter((r) => r.status === 'open')) {
          hasura.executeQuery.mockResolvedValueOnce({
            whatsapp_conversations: [
              { ...openConversation, status, last_customer_message_at: at },
            ],
            whatsapp_conversations_aggregate: { aggregate: { count: 1 } },
          });
          const res = await service.listConversations({ status: 'all' });
          const openWhere = await whereFor('open');
          expect(res.items[0].canReply).toBe(
            matches(openWhere, { status, last_customer_message_at: at })
          );
        }
      });

      it('never lists conversations without a customer message', async () => {
        const row = { status: 'open', last_customer_message_at: null };
        expect(matches(await whereFor('open'), row)).toBe(false);
        expect(matches(await whereFor('closed'), row)).toBe(false);
        expect(matches(await whereFor('all'), row)).toBe(false);
      });
    });
  });

  it('rejects reply when the last customer message is missing or invalid', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations_by_pk: {
        ...openConversation,
        last_customer_message_at: null,
      },
    });
    await expect(
      service.sendReply(openConversation.id, 'agent-1', { body: 'Hello' })
    ).rejects.toBeInstanceOf(ConflictException);

    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations_by_pk: {
        ...openConversation,
        last_customer_message_at: 'not-a-date',
      },
    });
    await expect(
      service.sendReply(openConversation.id, 'agent-1', { body: 'Hello' })
    ).rejects.toBeInstanceOf(ConflictException);
    expect(whatsApp.sendSessionText).not.toHaveBeenCalled();
  });

  it('rejects reply when WhatsApp is not configured', async () => {
    whatsApp.isConfigured.mockReturnValue(false);
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations_by_pk: openConversation,
    });
    await expect(
      service.sendReply(openConversation.id, 'agent-1', { body: 'Hello' })
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(inbox.persistOutbound).not.toHaveBeenCalled();
  });

  it('marks a conversation read without closing it', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_conversations_by_pk: openConversation,
    });
    hasura.executeMutation.mockResolvedValue({
      update_whatsapp_conversations_by_pk: {
        ...openConversation,
        unread_count: 0,
      },
    });
    const result = await service.patchConversation(openConversation.id, {
      markRead: true,
    });
    expect(hasura.executeMutation.mock.calls[0][1].set).toMatchObject({
      unread_count: 0,
    });
    expect(hasura.executeMutation.mock.calls[0][1].set.status).toBeUndefined();
    expect(result.conversation.unreadCount).toBe(0);
  });

  it('exposes media metadata from raw_payload on thread messages', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        whatsapp_conversations_by_pk: openConversation,
      })
      .mockResolvedValueOnce({
        whatsapp_messages: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            conversation_id: openConversation.id,
            wamid: 'wamid.img',
            direction: 'inbound',
            source: 'user',
            type: 'image',
            body: '[Image]',
            raw_payload: {
              type: 'image',
              image: { id: 'media-1', mime_type: 'image/jpeg', caption: 'Hi' },
            },
            sender_user_id: null,
            status: 'delivered',
            error: null,
            created_at: openConversation.last_message_at,
            sender_user: null,
          },
        ],
        whatsapp_messages_aggregate: { aggregate: { count: 1 } },
      });
    const result = await service.listMessages(openConversation.id, {});
    expect(result.items[0].media).toMatchObject({
      id: 'media-1',
      mimeType: 'image/jpeg',
      caption: 'Hi',
    });
  });

  it('shows template button taps as text instead of unknown attachments', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        whatsapp_conversations_by_pk: openConversation,
      })
      .mockResolvedValueOnce({
        whatsapp_messages: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            conversation_id: openConversation.id,
            wamid: 'wamid.btn',
            direction: 'inbound',
            source: 'user',
            type: 'unknown',
            body: '[unknown]',
            raw_payload: {
              type: 'button',
              button: { text: 'Confirmer', payload: 'Confirmer' },
            },
            sender_user_id: null,
            status: 'delivered',
            error: null,
            created_at: openConversation.last_message_at,
            sender_user: null,
          },
        ],
        whatsapp_messages_aggregate: { aggregate: { count: 1 } },
      });
    const result = await service.listMessages(openConversation.id, {});
    expect(result.items[0].type).toBe('text');
    expect(result.items[0].body).toBe('Confirmer');
  });

  it('proxies Graph media for a message with an attachment id', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_messages_by_pk: {
        id: '22222222-2222-4222-8222-222222222222',
        conversation_id: openConversation.id,
        type: 'document',
        raw_payload: {
          document: {
            id: 'doc-1',
            filename: 'invoice.pdf',
            mime_type: 'application/pdf',
          },
        },
      },
    });
    whatsApp.downloadMedia.mockResolvedValue({
      buffer: Buffer.from('pdf-bytes'),
      mimeType: 'application/octet-stream',
    });
    const file = await service.downloadMessageMedia(
      '22222222-2222-4222-8222-222222222222'
    );
    expect(whatsApp.downloadMedia).toHaveBeenCalledWith('doc-1');
    expect(file.mimeType).toBe('application/pdf');
    expect(file.filename).toBe('invoice.pdf');
    expect(file.contentDisposition).toContain('invoice.pdf');
  });

  it('rejects media download when the message has no attachment', async () => {
    hasura.executeQuery.mockResolvedValue({
      whatsapp_messages_by_pk: {
        id: '33333333-3333-4333-8333-333333333333',
        type: 'text',
        raw_payload: { text: { body: 'hi' } },
      },
    });
    await expect(
      service.downloadMessageMedia('33333333-3333-4333-8333-333333333333')
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
