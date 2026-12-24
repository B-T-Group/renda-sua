import { AssistantService } from './assistant.service';

describe('AssistantService', () => {
  const configService = {
    get: (key: string) => {
      if (key === 'assistant.enabled') return true;
      if (key === 'assistant.whatsappRepliesEnabled') return true;
      if (key === 'assistant') {
        return {
          enabled: true,
          whatsappRepliesEnabled: true,
          model: '',
          maxHistoryMessages: 10,
          maxToolIterations: 3,
          whatsappMaxReplyChars: 1200,
        };
      }
      if (key === 'assistant.whatsappMaxReplyChars') return 1200;
      return undefined;
    },
  };
  const bedrock = {
    converseWithTools: jest.fn(),
  };
  const tools = {
    buildToolConfig: jest.fn().mockResolvedValue({ tools: [] }),
    executeTool: jest.fn(),
    isMarketCatalogTool: jest.fn(
      (name: string) =>
        name === 'list_supported_country_states' ||
        name === 'list_supported_payment_systems'
    ),
  };
  const siteEvents = {
    emit: jest.fn(),
  };
  const service = new AssistantService(
    configService as any,
    bedrock as any,
    tools as any,
    siteEvents as any
  );

  beforeEach(() => {
    jest.clearAllMocks();
    tools.buildToolConfig.mockResolvedValue({ tools: [] });
  });

  it('returns final text when Bedrock ends the turn', async () => {
    bedrock.converseWithTools.mockResolvedValue({
      stopReason: 'end_turn',
      text: 'Yes, we support pay at delivery in Cameroon.',
      toolUses: [],
      assistantContent: [{ text: 'Yes, we support pay at delivery in Cameroon.' }],
    });
    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [{ role: 'user', content: 'do you support payment at delivery?' }],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: null,
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: '2376',
        accountType: null,
        clientId: null,
      },
    });
    expect(result.reply).toMatch(/pay at delivery/i);
    expect(result.handoff).toBe(false);
    expect(result.locale).toBe('en');
  });

  it('strips thinking metadata from model replies', async () => {
    bedrock.converseWithTools.mockResolvedValue({
      stopReason: 'end_turn',
      text: '<thinking>User may be in Gabon.</thinking>\nBonjour Samuel, oui pour le Gabon.',
      toolUses: [],
      assistantContent: [
        {
          text: '<thinking>User may be in Gabon.</thinking>\nBonjour Samuel, oui pour le Gabon.',
        },
      ],
    });
    const result = await service.runTurn({
      channel: 'app',
      messages: [{ role: 'user', content: 'paiement à la livraison ?' }],
      identity: {
        isVerified: true,
        userId: 'u1',
        firstName: 'Samuel',
        preferredLanguage: 'fr',
        market: { country_code: 'GA' },
        country: 'GA',
        phoneE164: null,
        accountType: 'client',
        clientId: 'c1',
      },
    });
    expect(result.reply).toBe('Bonjour Samuel, oui pour le Gabon.');
    expect(result.reply).not.toMatch(/thinking/i);
  });

  it('runs a tool loop then returns the final answer', async () => {
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'tool_use',
        text: '',
        toolUses: [
          {
            toolUseId: 't1',
            name: 'get_knowledge',
            input: { topic: 'payments' },
          },
        ],
        assistantContent: [
          {
            toolUse: {
              toolUseId: 't1',
              name: 'get_knowledge',
              input: { topic: 'payments' },
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'Oui, le paiement à la livraison est disponible.',
        toolUses: [],
        assistantContent: [
          { text: 'Oui, le paiement à la livraison est disponible.' },
        ],
      });
    tools.executeTool.mockResolvedValue({ content: 'payments kb' });

    const result = await service.runTurn({
      channel: 'app',
      messages: [
        { role: 'user', content: 'Est-ce que vous acceptez le paiement à la livraison ?' },
      ],
      identity: {
        isVerified: true,
        userId: 'u1',
        firstName: 'Ada',
        preferredLanguage: 'fr',
        market: { country_code: 'CM' },
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: null,
        accountType: 'client',
        clientId: 'c1',
      },
    });
    expect(tools.executeTool).toHaveBeenCalled();
    expect(result.locale).toBe('fr');
    expect(result.reply).toMatch(/livraison/i);
  });

  it('grounds a seller commission question before a WhatsApp no-reply can drop it', async () => {
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: '[[NO_REPLY]]',
        toolUses: [],
        assistantContent: [{ text: '[[NO_REPLY]]' }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: '0% on the first 15 sales, then 7%.',
        toolUses: [],
        assistantContent: [{ text: '0% on the first 15 sales, then 7%.' }],
      });
    tools.executeTool.mockResolvedValue({
      content: 'Commission: 0% on the first 15 sales, then 7%.',
    });

    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [
        {
          role: 'user',
          content:
            'Je veux devenir un restaurant. Quelle est la commission après les 15 premières ventes ?',
        },
      ],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: 'fr',
        market: null,
        country: null,
        phoneE164: null,
        accountType: null,
        clientId: null,
      },
    });

    expect(tools.executeTool).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'get_knowledge',
        input: { topic: 'seller_faq' },
        locale: 'fr',
      })
    );
    const grounded = bedrock.converseWithTools.mock.calls[1][0].messages.at(-1);
    expect(grounded.content[0].text).toContain('Authoritative Rendasua copy (seller_faq):');
    expect(grounded.content[0].text).toContain('first 15 sales, then 7%');
    const system = bedrock.converseWithTools.mock.calls[0][0].system as string;
    expect(system).toContain('Do not answer them with [[NO_REPLY]]');
    expect(system).toContain('topic seller_faq');
    expect(result.silent).toBe(false);
    expect(result.locale).toBe('fr');
    expect(result.reply).toBe('0% on the first 15 sales, then 7%.');
  });

  it('sends a guest asking about commission on their orders to sign in', async () => {
    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [
        { role: 'user', content: 'Quelle est la commission sur mes commandes récentes ?' },
      ],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: null,
        market: null,
        country: null,
        phoneE164: null,
        accountType: null,
        clientId: null,
      },
    });
    expect(result.reply).toMatch(/Connectez-vous/);
    expect(result.silent).toBe(false);
    expect(bedrock.converseWithTools).not.toHaveBeenCalled();
    expect(tools.executeTool).not.toHaveBeenCalled();
  });

  it('grounds market questions when the model skips get_knowledge', async () => {
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'Rendasua is available in Brazil with Pix.',
        toolUses: [],
        assistantContent: [{ text: 'Rendasua is available in Brazil with Pix.' }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'Rendasua is not yet available in Brazil.',
        toolUses: [],
        assistantContent: [{ text: 'Rendasua is not yet available in Brazil.' }],
      });
    tools.executeTool.mockResolvedValue({
      content: 'No supported country/state rows found for BR.',
    });

    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [{ role: 'user', content: 'and brazil?' }],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: 'en',
        market: null,
        country: null,
        phoneE164: '2376',
        accountType: null,
        clientId: null,
      },
    });

    expect(tools.executeTool).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'list_supported_country_states',
        input: { country_code: 'BR' },
      })
    );
    expect(bedrock.converseWithTools).toHaveBeenCalledTimes(2);
    expect(result.reply).toMatch(/not yet available in Brazil/i);
  });

  it('still grounds with live catalog when the model only called get_knowledge', async () => {
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'tool_use',
        text: '',
        toolUses: [
          {
            toolUseId: 't1',
            name: 'get_knowledge',
            input: { topic: 'markets' },
          },
        ],
        assistantContent: [
          {
            toolUse: {
              toolUseId: 't1',
              name: 'get_knowledge',
              input: { topic: 'markets' },
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'Rendasua is live in Brazil.',
        toolUses: [],
        assistantContent: [{ text: 'Rendasua is live in Brazil.' }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'Rendasua is not yet available in Brazil.',
        toolUses: [],
        assistantContent: [{ text: 'Rendasua is not yet available in Brazil.' }],
      });
    tools.executeTool
      .mockResolvedValueOnce({ content: 'Static markets KB mentioning Brazil.' })
      .mockResolvedValueOnce({
        content: 'No supported country/state rows found for BR.',
      });

    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [{ role: 'user', content: 'and brazil?' }],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: 'en',
        market: { country_code: 'GA' },
        country: 'GA',
        phoneE164: '2376',
        accountType: null,
        clientId: null,
      },
    });

    expect(tools.executeTool).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'list_supported_country_states',
        input: { country_code: 'BR' },
      })
    );
    expect(result.reply).toMatch(/not yet available in Brazil/i);
  });

  it('grounds broad market questions without identity country scope', async () => {
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'We serve a few markets.',
        toolUses: [],
        assistantContent: [{ text: 'We serve a few markets.' }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'Rendasua is available in Cameroon, Gabon, Canada, and more.',
        toolUses: [],
        assistantContent: [
          { text: 'Rendasua is available in Cameroon, Gabon, Canada, and more.' },
        ],
      });
    tools.executeTool.mockResolvedValue({
      content: 'Configured countries: CM, GA, CA, US, BR.',
    });

    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [{ role: 'user', content: 'Which markets do you serve?' }],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: 'en',
        market: { country_code: 'GA' },
        country: 'GA',
        phoneE164: '2416',
        accountType: null,
        clientId: null,
      },
    });

    expect(tools.executeTool).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'list_supported_country_states',
        input: {},
      })
    );
    expect(result.reply).toMatch(/Cameroon/i);
  });

  it('detects French locale from message text', () => {
    expect(service.detectLocaleFromText('Bonjour, où êtes-vous ?', 'en')).toBe(
      'fr'
    );
  });

  it('stays silent on WhatsApp when the model returns [[NO_REPLY]]', async () => {
    bedrock.converseWithTools.mockResolvedValue({
      stopReason: 'end_turn',
      text: '[[NO_REPLY]]',
      toolUses: [],
      assistantContent: [{ text: '[[NO_REPLY]]' }],
    });
    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [
        {
          role: 'user',
          content: 'Thank you for contacting us. This is an automated message.',
        },
      ],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: 'en',
        market: null,
        country: null,
        phoneE164: '2376',
        accountType: null,
        clientId: null,
      },
    });
    expect(result.silent).toBe(true);
    expect(result.reply).toBe('');
  });

  it('stays silent on WhatsApp empty model output', async () => {
    bedrock.converseWithTools.mockResolvedValue({
      stopReason: 'end_turn',
      text: '',
      toolUses: [],
      assistantContent: [],
    });
    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [{ role: 'user', content: 'hello there' }],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: 'en',
        market: null,
        country: null,
        phoneE164: '2376',
        accountType: null,
        clientId: null,
      },
    });
    expect(result.silent).toBe(true);
    expect(result.reply).toBe('');
  });

  it('returns GET_BACK_SHORTLY for in-app empty fallback', async () => {
    bedrock.converseWithTools.mockResolvedValue({
      stopReason: 'end_turn',
      text: '',
      toolUses: [],
      assistantContent: [],
    });
    const result = await service.runTurn({
      channel: 'app',
      messages: [{ role: 'user', content: 'something obscure' }],
      identity: {
        isVerified: true,
        userId: 'u1',
        firstName: 'Ada',
        preferredLanguage: 'en',
        market: { country_code: 'CM' },
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: null,
        accountType: 'client',
        clientId: 'c1',
      },
    });
    expect(result.silent).toBe(false);
    expect(result.reply).toMatch(/get back to you shortly/i);
    expect(result.handoff).toBe(true);
  });

  it('replaces a rental count that does not match the attached rental cards', async () => {
    const card = {
      kind: 'rental' as const,
      id: 'r1',
      title: 'Tesla Model Y',
      href: '/rentals/a',
      rental: { listingId: 'a', availability: 'available' as const, unitsRequested: 1, currency: 'XAF', canRequest: true, cta: 'request' as const, businessName: 'Centre Ville' },
    };
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'tool_use',
        text: '',
        toolUses: [{ toolUseId: 't1', name: 'search_rentals', input: { query: 'tesla' } }],
        assistantContent: [{ toolUse: { toolUseId: 't1', name: 'search_rentals', input: {} } }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'There are three options.',
        toolUses: [],
        assistantContent: [],
      });
    tools.executeTool.mockResolvedValue({
      content: '{"rental_count":2}',
      cards: [card, { ...card, id: 'r2' }],
      rental: { status: 'ok' },
    });
    const result = await service.runTurn({
      channel: 'app',
      messages: [{ role: 'user', content: 'rent a Tesla 17 to 18 Nov' }],
      identity: {
        isVerified: true,
        userId: 'u1',
        firstName: 'Ada',
        preferredLanguage: 'en',
        market: { country_code: 'GA' },
        country: 'GA',
        phoneE164: null,
        accountType: 'client',
        clientId: 'c1',
      },
    });
    expect(result.cards).toHaveLength(2);
    expect(result.reply).toBe('There are 2 rentals.');
  });

  it('keeps tool cards when the model reply is empty', async () => {
    const card = { kind: 'order' as const, id: 'o1', title: 'Rice', href: '/orders/o1' };
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'tool_use',
        text: '',
        toolUses: [{ toolUseId: 't1', name: 'get_my_recent_orders', input: {} }],
        assistantContent: [{ toolUse: { toolUseId: 't1', name: 'get_my_recent_orders', input: {} } }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: '',
        toolUses: [],
        assistantContent: [],
      });
    tools.executeTool.mockResolvedValue({ content: 'One order', cards: [card] });
    const result = await service.runTurn({
      channel: 'app',
      messages: [{ role: 'user', content: 'thanks' }],
      identity: {
        isVerified: true,
        userId: 'u1',
        firstName: 'Ada',
        preferredLanguage: 'en',
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: null,
        accountType: 'client',
        clientId: 'c1',
      },
    });
    expect(result.reply).toMatch(/get back to you shortly/i);
    expect(result.cards).toEqual([card]);
  });

  it('drops listed rows from the app reply when cards are attached', async () => {
    const card = {
      kind: 'order' as const,
      id: 'o1',
      title: 'Jus Oasis',
      priceLabel: '200 XAF',
      href: '/orders/o1',
    };
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'tool_use',
        text: '',
        toolUses: [{ toolUseId: 't1', name: 'get_my_recent_orders', input: {} }],
        assistantContent: [{ toolUse: { toolUseId: 't1', name: 'get_my_recent_orders', input: {} } }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: 'Voici vos commandes récentes :\n1. **Commande n° 32261431**\n- **Total:** 200 XAF\n- **Article:** Jus Oasis',
        toolUses: [],
        assistantContent: [],
      });
    tools.executeTool.mockResolvedValue({ content: 'orders', cards: [card] });
    const result = await service.runTurn({
      channel: 'app',
      messages: [{ role: 'user', content: 'mes commandes' }],
      identity: {
        isVerified: true,
        userId: 'u1',
        firstName: 'Ada',
        preferredLanguage: 'fr',
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: null,
        accountType: 'client',
        clientId: 'c1',
      },
    });
    expect(result.reply).toBe('Voici vos commandes récentes :');
    expect(result.reply).not.toMatch(/32261431/);
    expect(result.cards).toEqual([card]);
  });

  it('keeps the row list on WhatsApp when there are no cards', async () => {
    const card = {
      kind: 'order' as const,
      id: 'o1',
      title: 'Jus Oasis',
      priceLabel: '200 XAF',
      href: '/orders/o1',
    };
    const listed = 'Voici vos commandes :\n1. **Commande n° 32261431**\n- Jus Oasis — 200 XAF';
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'tool_use',
        text: '',
        toolUses: [{ toolUseId: 't1', name: 'get_my_recent_orders', input: {} }],
        assistantContent: [{ toolUse: { toolUseId: 't1', name: 'get_my_recent_orders', input: {} } }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: listed,
        toolUses: [],
        assistantContent: [],
      });
    tools.executeTool.mockResolvedValue({ content: 'orders', cards: [card] });
    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [{ role: 'user', content: 'mes commandes' }],
      identity: {
        isVerified: true,
        userId: 'u1',
        firstName: 'Ada',
        preferredLanguage: 'fr',
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: null,
        accountType: 'client',
        clientId: 'c1',
      },
    });
    expect(result.reply).toContain('32261431');
    expect(result.reply).toContain('Jus Oasis');
    expect(result.cards).toBeUndefined();
  });

  it('replaces an app reply that is only a list with a short intro', async () => {
    const card = { kind: 'order' as const, id: 'o1', title: 'Rice', href: '/orders/o1' };
    bedrock.converseWithTools
      .mockResolvedValueOnce({
        stopReason: 'tool_use',
        text: '',
        toolUses: [{ toolUseId: 't1', name: 'get_my_recent_orders', input: {} }],
        assistantContent: [{ toolUse: { toolUseId: 't1', name: 'get_my_recent_orders', input: {} } }],
      })
      .mockResolvedValueOnce({
        stopReason: 'end_turn',
        text: '- Rice — 200 XAF\n1. Soap — 100 XAF',
        toolUses: [],
        assistantContent: [],
      });
    tools.executeTool.mockResolvedValue({ content: 'orders', cards: [card] });
    const result = await service.runTurn({
      channel: 'app',
      messages: [{ role: 'user', content: 'mes commandes' }],
      identity: {
        isVerified: true,
        userId: 'u1',
        firstName: 'Ada',
        preferredLanguage: 'en',
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: null,
        accountType: 'client',
        clientId: 'c1',
      },
    });
    expect(result.reply).toBe('Here is what I found.');
    expect(result.reply).not.toMatch(/200/);
    expect(result.cards).toEqual([card]);
  });

  it('marks successful WhatsApp answers as not silent', async () => {
    bedrock.converseWithTools.mockResolvedValue({
      stopReason: 'end_turn',
      text: 'Yes, we support pay at delivery in Cameroon.',
      toolUses: [],
      assistantContent: [{ text: 'Yes, we support pay at delivery in Cameroon.' }],
    });
    const result = await service.runTurn({
      channel: 'whatsapp',
      messages: [{ role: 'user', content: 'do you support payment at delivery?' }],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: null,
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: '2376',
        accountType: null,
        clientId: null,
      },
    });
    expect(result.silent).toBe(false);
    expect(result.reply.length).toBeGreaterThan(0);
  });

  describe('market prompt injection', () => {
    it('injects market context into system prompt when market is known', async () => {
      bedrock.converseWithTools.mockResolvedValue({
        stopReason: 'end_turn',
        text: 'We have phones available.',
        toolUses: [],
        assistantContent: [{ text: 'We have phones available.' }],
      });

      await service.runTurn({
        channel: 'app',
        messages: [{ role: 'user', content: 'I want to buy a phone' }],
        identity: {
          isVerified: true,
          userId: 'u1',
          firstName: 'Samuel',
          preferredLanguage: 'en',
          market: { country_code: 'CM' },
          country: 'CM',
          phoneE164: null,
          accountType: 'client',
          clientId: 'c1',
        },
      });

      const systemPromptCall = bedrock.converseWithTools.mock.calls[0][0].system;
      expect(systemPromptCall).toContain('The customer is in CM');
      expect(systemPromptCall).toContain('Never ask which country they are in');
    });

    it('includes no-country-quiz rule in prompt when market is known', async () => {
      bedrock.converseWithTools.mockResolvedValue({
        stopReason: 'end_turn',
        text: 'Here are some bottles.',
        toolUses: [],
        assistantContent: [{ text: 'Here are some bottles.' }],
      });

      await service.runTurn({
        channel: 'app',
        messages: [{ role: 'user', content: 'I want to buy a bottle' }],
        identity: {
          isVerified: true,
          userId: 'u1',
          firstName: 'Samuel',
          preferredLanguage: 'en',
          market: { country_code: 'CM' },
          country: 'CM',
          phoneE164: null,
          accountType: 'client',
          clientId: 'c1',
        },
      });

      const systemPromptCall = bedrock.converseWithTools.mock.calls[0][0].system;
      expect(systemPromptCall).toContain('Never ask which country they are in');
      expect(systemPromptCall).toContain('customer is in CM');
    });

    it('allows country questions when market is unknown', async () => {
      bedrock.converseWithTools.mockResolvedValue({
        stopReason: 'end_turn',
        text: 'Which country are you in?',
        toolUses: [],
        assistantContent: [{ text: 'Which country are you in?' }],
      });

      await service.runTurn({
        channel: 'app',
        messages: [{ role: 'user', content: 'I want to buy a phone' }],
        identity: {
          isVerified: false,
          userId: null,
          firstName: null,
          preferredLanguage: null,
          market: null,
          country: null,
          phoneE164: null,
          accountType: null,
          clientId: null,
        },
      });

      const systemPromptCall = bedrock.converseWithTools.mock.calls[0][0].system;
      expect(systemPromptCall).toContain('The customer market is unknown');
      expect(systemPromptCall).not.toContain('NEVER ask the customer which country');
    });
  });

  describe('classifyIntent', () => {
    it('classifies search_catalog with availability keywords as availability', () => {
      const messages = [{ role: 'user' as const, content: 'Is milk available?' }];
      const toolsUsed = new Set(['search_catalog']);
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('availability');
    });

    it('classifies search_catalog without availability keywords as buy', () => {
      const messages = [{ role: 'user' as const, content: 'I want to buy milk' }];
      const toolsUsed = new Set(['search_catalog']);
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('buy');
    });

    it('classifies get_reorder_options as reorder', () => {
      const messages = [{ role: 'user' as const, content: 'reorder my last order' }];
      const toolsUsed = new Set(['get_reorder_options']);
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('reorder');
    });

    it('classifies get_order_status as track', () => {
      const messages = [{ role: 'user' as const, content: 'where is my order?' }];
      const toolsUsed = new Set(['get_order_status']);
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('track');
    });

    it('classifies request_human_support as support', () => {
      const messages = [{ role: 'user' as const, content: 'I need help' }];
      const toolsUsed = new Set(['request_human_support']);
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('support');
    });

    it('classifies buy keywords without tools as buy', () => {
      const messages = [{ role: 'user' as const, content: 'I want to purchase a phone' }];
      const toolsUsed = new Set<string>();
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('buy');
    });

    it('classifies availability keywords without tools as availability', () => {
      const messages = [{ role: 'user' as const, content: 'do you have milk in stock?' }];
      const toolsUsed = new Set<string>();
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('availability');
    });

    it('classifies reorder keywords without tools as reorder', () => {
      const messages = [{ role: 'user' as const, content: 'order the same thing again' }];
      const toolsUsed = new Set<string>();
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('reorder');
    });

    it('classifies tracking keywords without tools as track', () => {
      const messages = [{ role: 'user' as const, content: 'where is my delivery?' }];
      const toolsUsed = new Set<string>();
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('track');
    });

    it('classifies support keywords without tools as support', () => {
      const messages = [{ role: 'user' as const, content: 'I have a problem with my account' }];
      const toolsUsed = new Set<string>();
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('support');
    });

    it('classifies ambiguous messages as other', () => {
      const messages = [{ role: 'user' as const, content: 'hello there' }];
      const toolsUsed = new Set<string>();
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('other');
    });

    it('handles French availability keywords with search_catalog', () => {
      const messages = [{ role: 'user' as const, content: 'Le lait est disponible?' }];
      const toolsUsed = new Set(['search_catalog']);
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('availability');
    });

    it('handles French buy keywords without tools', () => {
      const messages = [{ role: 'user' as const, content: 'Je veux acheter du pain' }];
      const toolsUsed = new Set<string>();
      const result = (service as any).classifyIntent(messages, toolsUsed);
      expect(result).toBe('buy');
    });
  });

  it('does not run tool calls after the client disconnects', async () => {
    const controller = new AbortController();
    const identity = {
      isVerified: true,
      userId: 'u1',
      firstName: null,
      preferredLanguage: 'en' as const,
      market: null,
      country: null,
      phoneE164: null,
      accountType: 'client',
      clientId: 'c1',
    };
    bedrock.converseWithTools.mockResolvedValue({
      stopReason: 'tool_use',
      text: '',
      toolUses: [
        { toolUseId: 't1', name: 'get_order_status', input: {} },
        { toolUseId: 't2', name: 'request_human_support', input: {} },
      ],
      assistantContent: [],
    });
    tools.executeTool.mockImplementation(async () => {
      controller.abort();
      return { content: 'ok', handoff: false };
    });
    const result = await service.chat({
      channel: 'app',
      messages: [{ role: 'user', content: 'where is my order' }],
      identity,
      signal: controller.signal,
    });
    expect(tools.executeTool).toHaveBeenCalledTimes(1);
    expect(result.silent).toBe(true);
    expect(result.reply).toBe('');
  });

  it('answers a guest personal question with a sign-in card and no model call', async () => {
    const result = await service.chat({
      channel: 'app',
      messages: [{ role: 'user', content: 'What are my recent orders?' }],
      identity: {
        isVerified: false,
        userId: null,
        firstName: null,
        preferredLanguage: 'en',
        market: { country_code: 'CM' },
        country: 'CM',
        phoneE164: null,
        accountType: null,
        clientId: null,
      },
    });
    expect(bedrock.converseWithTools).not.toHaveBeenCalled();
    expect(result.reply).toMatch(/sign in/i);
    expect(result.cards).toEqual([
      { kind: 'sign_in', id: 'sign_in', href: '/auth/login' },
    ]);
  });
  describe('items claimed without cards', () => {
    const clientFr = {
      isVerified: true,
      userId: 'u1',
      firstName: 'Ada',
      preferredLanguage: 'fr' as const,
      market: { country_code: 'CM' },
      country: 'CM',
      phoneE164: null,
      accountType: 'client' as const,
      clientId: 'c1',
    };
    const claim = 'Je vous ai trouvé un parfum pour homme. Veuillez consulter les cartes attachées pour plus d’informations.';

    it('replaces "see attached cards" with an honest fallback when the search returned no cards', async () => {
      bedrock.converseWithTools
        .mockResolvedValueOnce({
          stopReason: 'tool_use',
          text: '',
          toolUses: [{ toolUseId: 't1', name: 'search_catalog', input: { query: 'parfum pour homme' } }],
          assistantContent: [{ toolUse: { toolUseId: 't1', name: 'search_catalog', input: { query: 'parfum pour homme' } } }],
        })
        .mockResolvedValueOnce({ stopReason: 'end_turn', text: claim, toolUses: [], assistantContent: [] });
      tools.executeTool.mockResolvedValue({ content: 'No products found' });
      const result = await service.runTurn({
        channel: 'app',
        messages: [{ role: 'user', content: 'Je cherche un parfum pour homme' }],
        identity: clientFr,
      });
      expect(result.reply).toBe('Je n’ai rien trouvé pour cette recherche. Essayez un autre mot, ou dites-moi en plus sur ce que vous cherchez.');
      expect(result.cards).toBeUndefined();
      const toolResult = bedrock.converseWithTools.mock.calls[1][0].messages.at(-1).content[0].toolResult;
      expect(toolResult.content[0].text).toMatch(/No app cards are attached/);
    });

    it('also replaces the claim when the model answered without calling any tool', async () => {
      bedrock.converseWithTools.mockResolvedValue({ stopReason: 'end_turn', text: claim, toolUses: [], assistantContent: [] });
      const result = await service.runTurn({
        channel: 'app',
        messages: [{ role: 'user', content: 'Bonjour' }],
        identity: clientFr,
      });
      expect(result.reply).toMatch(/Je n’ai rien trouvé/);
    });

    it('keeps the reply when cards are attached', async () => {
      const card = { kind: 'item' as const, id: 'i1', title: 'Eau de Parfum', href: '/items/i1' };
      bedrock.converseWithTools
        .mockResolvedValueOnce({
          stopReason: 'tool_use',
          text: '',
          toolUses: [{ toolUseId: 't1', name: 'search_catalog', input: { query: 'parfum' } }],
          assistantContent: [{ toolUse: { toolUseId: 't1', name: 'search_catalog', input: { query: 'parfum' } } }],
        })
        .mockResolvedValueOnce({ stopReason: 'end_turn', text: claim, toolUses: [], assistantContent: [] });
      tools.executeTool.mockResolvedValue({ content: 'products', cards: [card] });
      const result = await service.runTurn({
        channel: 'app',
        messages: [{ role: 'user', content: 'Je cherche un parfum' }],
        identity: clientFr,
      });
      expect(result.reply).toBe(claim);
      expect(result.cards).toEqual([card]);
    });

    it('runs the catalog search itself when the model skipped it, then answers from the result', async () => {
      const card = { kind: 'item' as const, id: 'i1', title: 'Eau de Parfum', href: '/items/i1' };
      tools.buildToolConfig.mockResolvedValue({
        tools: [{ toolSpec: { name: 'search_catalog' } }],
      });
      bedrock.converseWithTools
        .mockResolvedValueOnce({ stopReason: 'end_turn', text: claim, toolUses: [], assistantContent: [] })
        .mockResolvedValueOnce({ stopReason: 'end_turn', text: 'Voici ce que j’ai trouvé.', toolUses: [], assistantContent: [] });
      tools.executeTool.mockResolvedValue({ content: 'products', cards: [card] });
      const result = await service.runTurn({
        channel: 'app',
        messages: [{ role: 'user', content: 'Je cherche un parfum pour homme' }],
        identity: clientFr,
      });
      expect(tools.executeTool).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'search_catalog', input: { query: 'parfum' } })
      );
      expect(result.cards).toEqual([card]);
      expect(result.reply).toBe('Voici ce que j’ai trouvé.');
    });

    it('does not touch WhatsApp replies', async () => {
      bedrock.converseWithTools.mockResolvedValue({ stopReason: 'end_turn', text: 'I found a ladder.', toolUses: [], assistantContent: [] });
      const result = await service.runTurn({
        channel: 'whatsapp',
        messages: [{ role: 'user', content: 'Hello' }],
        identity: { ...clientFr, preferredLanguage: 'en' },
      });
      expect(result.reply).toBe('I found a ladder.');
    });
  });

  describe('AssistantService query logging (assistant_query_logs)', () => {
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    const queryLog = { record: jest.fn() };
    const logged = new AssistantService(
      configService as any,
      bedrock as any,
      tools as any,
      siteEvents as any,
      queryLog as any
    );
    const userId = '22222222-2222-4222-8222-222222222222';
    const identity = {
      isVerified: true,
      userId,
      firstName: 'Ada',
      preferredLanguage: 'fr' as const,
      market: { country_code: 'CM' },
      country: 'CM',
      phoneE164: null,
      accountType: 'client',
      clientId: 'c1',
    };

    beforeEach(() => {
      jest.clearAllMocks();
      queryLog.record.mockResolvedValue(undefined);
      tools.buildToolConfig.mockResolvedValue({
        tools: [{ toolSpec: { name: 'search_catalog' } }],
      });
    });

    it('records a successful app turn with message, reply, intent, tools and context', async () => {
      bedrock.converseWithTools
        .mockResolvedValueOnce({
          stopReason: 'tool_use',
          text: '',
          toolUses: [{ toolUseId: 't1', name: 'search_catalog', input: { query: 'riz' } }],
          assistantContent: [
            { toolUse: { toolUseId: 't1', name: 'search_catalog', input: { query: 'riz' } } },
          ],
        })
        .mockResolvedValueOnce({
          stopReason: 'end_turn',
          text: 'Voici du riz.',
          toolUses: [],
          assistantContent: [{ text: 'Voici du riz.' }],
        });
      tools.executeTool.mockResolvedValue({
        content: 'products',
        cards: [
          { kind: 'item', id: 'i1', title: 'Riz' },
          { kind: 'item', id: 'i2', title: 'Riz parfumé' },
        ],
      });

      const result = await logged.chat({
        channel: 'app',
        messages: [
          { role: 'user', content: 'bonjour' },
          { role: 'assistant', content: 'Bonjour !' },
          { role: 'user', content: 'avez-vous du riz à acheter ?' },
        ],
        identity,
        locale: 'fr',
        threadId: 'thread-abc',
      });
      await flush();

      expect(queryLog.record).toHaveBeenCalledTimes(1);
      const entry = queryLog.record.mock.calls[0][0];
      expect(entry).toMatchObject({
        threadId: 'thread-abc',
        turnIndex: 2,
        channel: 'app',
        userId,
        persona: 'client',
        locale: 'fr',
        countryCode: 'CM',
        userMessage: 'avez-vous du riz à acheter ?',
        assistantReply: result.reply,
        intent: 'buy',
        toolsUsed: ['search_catalog'],
        cardsCount: 2,
        handoff: false,
        hadError: false,
      });
      expect(typeof entry.latencyMs).toBe('number');
      expect(entry.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('records guests on WhatsApp with persona guest and no user id', async () => {
      bedrock.converseWithTools.mockResolvedValue({
        stopReason: 'end_turn',
        text: 'Yes, we deliver in Cameroon.',
        toolUses: [],
        assistantContent: [{ text: 'Yes, we deliver in Cameroon.' }],
      });
      await logged.chat({
        channel: 'whatsapp',
        messages: [{ role: 'user', content: 'do you deliver?' }],
        identity: { ...identity, userId: null, accountType: null, clientId: null },
        locale: 'en',
      });
      await flush();
      expect(queryLog.record.mock.calls[0][0]).toMatchObject({
        channel: 'whatsapp',
        userId: null,
        persona: 'guest',
        threadId: null,
        turnIndex: 1,
        hadError: false,
      });
    });

    it('records a failed turn with had_error true and no reply text', async () => {
      bedrock.converseWithTools.mockRejectedValue(new Error('bedrock down'));
      const result = await logged.chat({
        channel: 'app',
        messages: [{ role: 'user', content: 'hello there' }],
        identity,
        locale: 'en',
      });
      await flush();
      expect(result.reply).toBeTruthy();
      expect(queryLog.record).toHaveBeenCalledTimes(1);
      expect(queryLog.record.mock.calls[0][0]).toMatchObject({
        hadError: true,
        assistantReply: null,
        userMessage: 'hello there',
      });
    });

    it('never breaks chat when logging rejects', async () => {
      bedrock.converseWithTools.mockResolvedValue({
        stopReason: 'end_turn',
        text: 'Yes.',
        toolUses: [],
        assistantContent: [{ text: 'Yes.' }],
      });
      queryLog.record.mockRejectedValue(new Error('hasura down'));
      const result = await logged.chat({
        channel: 'app',
        messages: [{ role: 'user', content: 'hi' }],
        identity,
        locale: 'en',
      });
      await flush();
      expect(result.reply).toMatch(/Yes/);
    });

    it('never breaks chat when logging throws synchronously', async () => {
      bedrock.converseWithTools.mockResolvedValue({
        stopReason: 'end_turn',
        text: 'Yes.',
        toolUses: [],
        assistantContent: [{ text: 'Yes.' }],
      });
      queryLog.record.mockImplementation(() => {
        throw new Error('boom');
      });
      const result = await logged.chat({
        channel: 'app',
        messages: [{ role: 'user', content: 'hi' }],
        identity,
        locale: 'en',
      });
      expect(result.reply).toMatch(/Yes/);
    });

    it('does not wait for a slow log write before answering', async () => {
      bedrock.converseWithTools.mockResolvedValue({
        stopReason: 'end_turn',
        text: 'Yes.',
        toolUses: [],
        assistantContent: [{ text: 'Yes.' }],
      });
      queryLog.record.mockReturnValue(new Promise(() => undefined));
      const result = await logged.chat({
        channel: 'app',
        messages: [{ role: 'user', content: 'hi' }],
        identity,
        locale: 'en',
      });
      expect(result.reply).toMatch(/Yes/);
    });

    it('does not log runTurn calls (only chat entry points)', async () => {
      bedrock.converseWithTools.mockResolvedValue({
        stopReason: 'end_turn',
        text: 'Yes.',
        toolUses: [],
        assistantContent: [{ text: 'Yes.' }],
      });
      await logged.runTurn({
        channel: 'app',
        messages: [{ role: 'user', content: 'hi' }],
        identity,
      });
      await flush();
      expect(queryLog.record).not.toHaveBeenCalled();
    });
  });
});
