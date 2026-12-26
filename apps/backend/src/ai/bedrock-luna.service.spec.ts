import { Logger } from '@nestjs/common';
import type {
  ConverseCommandInput,
  Message,
  ToolConfiguration,
} from '@aws-sdk/client-bedrock-runtime';
import type { ChatCompletionRequest } from './chat-completion.types';
import { BedrockLunaService } from './bedrock-luna.service';

describe('BedrockLunaService region and model config', () => {
  function makeService(config: Record<string, unknown>) {
    const configService = {
      get: (key: string) => {
        if (key === 'bedrock.region') return config.region;
        if (key === 'bedrock.chatModel') return config.chatModel;
        if (key === 'aws') {
          return { accessKeyId: 'AKIA', secretAccessKey: 'SECRET' };
        }
        return undefined;
      },
    } as any;
    return new BedrockLunaService(configService);
  }

  it('defaults region to us-east-1 and never uses ca-central-1 from AWS_REGION', () => {
    process.env.AWS_REGION = 'ca-central-1';
    const service = makeService({});
    expect(service.getRegion()).toBe('us-east-1');
  });

  it('uses BEDROCK_REGION when set', () => {
    const service = makeService({ region: 'us-west-2' });
    expect(service.getRegion()).toBe('us-west-2');
  });

  it('defaults chat model to Nova Lite', () => {
    const service = makeService({});
    expect(service.getDefaultChatModel()).toBe('amazon.nova-lite-v1:0');
    expect(service.resolveModel('amazon.nova-pro-v1:0')).toBe(
      'amazon.nova-pro-v1:0'
    );
  });
});

describe('BedrockLunaService prompt caching', () => {
  const toolConfig: ToolConfiguration = {
    tools: [
      {
        toolSpec: {
          name: 'search_catalog',
          description: 'Search the catalog',
          inputSchema: { json: { type: 'object', properties: {} } },
        },
      },
    ],
  };

  function setup(chatModel?: string) {
    const configService = {
      get: (key: string) => {
        if (key === 'bedrock.chatModel') return chatModel;
        if (key === 'aws') {
          return { accessKeyId: 'test', secretAccessKey: 'test' };
        }
        return undefined;
      },
    } as any;
    const service = new BedrockLunaService(configService);
    const send = jest.fn().mockResolvedValue({
      output: {
        message: { role: 'assistant', content: [{ text: 'OK' }] },
      },
      stopReason: 'end_turn',
      usage: {
        inputTokens: 20,
        outputTokens: 2,
        totalTokens: 2022,
        cacheReadInputTokens: 1500,
        cacheWriteInputTokens: 500,
      },
    });
    (service as any).client = { send };
    const sent = (index = 0): ConverseCommandInput =>
      send.mock.calls[index][0].input;
    return { service, send, sent };
  }

  const messages: ChatCompletionRequest['messages'] = [
    { role: 'system', content: 'Private system instructions.' },
    { role: 'user', content: 'Private user message.' },
  ];

  let debug: jest.SpyInstance;
  beforeEach(() => {
    debug = jest
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    'amazon.nova-lite-v1:0',
    'us.amazon.nova-lite-v1:0',
    'eu.amazon.nova-pro-v1:0',
    'amazon.nova-micro-v1:0',
    'us.amazon.nova-2-lite-v1:0',
  ])(
    'caches the system prompt for complete and tool calls with %s',
    async (model) => {
      const { service, sent } = setup(model);
      await service.complete({ messages });
      expect(sent(0).modelId).toBe(model);
      expect(sent(0).system).toEqual([
        { text: 'Private system instructions.' },
        { cachePoint: { type: 'default' } },
      ]);
      expect(sent(0).messages).toEqual([
        { role: 'user', content: [{ text: 'Private user message.' }] },
      ]);

      const toolMessages: Message[] = [
        { role: 'user', content: [{ text: 'Find a chair' }] },
      ];
      await service.converseWithTools({
        system: '  Assistant instructions.  ',
        messages: toolMessages,
        toolConfig,
      });
      expect(sent(1).system).toEqual([
        { text: 'Assistant instructions.' },
        { cachePoint: { type: 'default' } },
      ]);
      expect(sent(1).toolConfig).toEqual(toolConfig);
      expect(JSON.stringify(sent(1).toolConfig)).not.toContain('cachePoint');
      expect(sent(1).messages).toEqual(toolMessages);
    }
  );

  it('uses the default Nova Lite model for chat completions', async () => {
    const { service, sent } = setup();
    await service.chatCompletions({ messages } as ChatCompletionRequest, 1000, {
      jsonObject: true,
    });
    expect(sent().modelId).toBe('amazon.nova-lite-v1:0');
    expect(sent().system?.[1]).toEqual({ cachePoint: { type: 'default' } });
  });

  it('gates caching on the per-call model override', async () => {
    const nova = setup('amazon.nova-lite-v1:0');
    await nova.service.complete({ messages, model: 'us.openai.gpt-6-luna' });
    expect(nova.sent().system).toEqual([
      { text: 'Private system instructions.' },
    ]);
    await nova.service.converseWithTools({
      model: 'us.openai.gpt-6-luna',
      system: 'Assistant instructions.',
      messages: [{ role: 'user', content: [{ text: 'Hello' }] }],
      toolConfig,
    });
    expect(nova.sent(1).system).toEqual([{ text: 'Assistant instructions.' }]);
    expect(JSON.stringify(nova.sent(1))).not.toContain('cachePoint');

    const other = setup('us.openai.gpt-6-luna');
    await other.service.complete({ messages });
    expect(JSON.stringify(other.sent())).not.toContain('cachePoint');
    await other.service.complete({ messages, model: 'amazon.nova-lite-v1:0' });
    expect(other.sent(1).system?.[1]).toEqual({
      cachePoint: { type: 'default' },
    });
  });

  it.each([undefined, '', '   '])(
    'omits caching when system text is %j',
    async (system) => {
      const { service, sent } = setup();
      await service.complete({
        messages: [
          ...(system === undefined
            ? []
            : [{ role: 'system' as const, content: system }]),
          { role: 'user', content: 'Hello' },
        ],
      });
      expect(JSON.stringify(sent(0))).not.toContain('cachePoint');

      await service.converseWithTools({
        system,
        messages: [{ role: 'user', content: [{ text: 'Hello' }] }],
        toolConfig,
      });
      expect(sent(1).system).toBeUndefined();
      expect(JSON.stringify(sent(1))).not.toContain('cachePoint');
      expect(debug).not.toHaveBeenCalled();
    }
  );

  it('logs only cache token counts and preserves the returned usage', async () => {
    const { service } = setup();
    const result = await service.complete({ messages });
    expect(debug).toHaveBeenCalledTimes(1);
    expect(debug).toHaveBeenCalledWith(
      'Bedrock prompt cache: model=amazon.nova-lite-v1:0 cacheReadInputTokens=1500 cacheWriteInputTokens=500'
    );
    expect(result.usage).toEqual(
      expect.objectContaining({
        cacheReadInputTokens: 1500,
        cacheWriteInputTokens: 500,
      })
    );
  });

  it('returns short-prompt responses when Bedrock reports no cache usage', async () => {
    const { service, send } = setup();
    send.mockResolvedValue({
      output: { message: { role: 'assistant', content: [{ text: 'OK' }] } },
      usage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 },
    });
    await expect(service.complete({ messages })).resolves.toEqual(
      expect.objectContaining({ text: 'OK' })
    );
    expect(debug).not.toHaveBeenCalled();
  });

  it('keeps a single cache checkpoint when retrying', async () => {
    const { service, send, sent } = setup();
    jest.spyOn(service as any, 'sleep').mockResolvedValue(undefined);
    send.mockRejectedValueOnce(
      Object.assign(new Error('Throttled'), { name: 'ThrottlingException' })
    );
    await service.converseWithTools({
      system: 'Assistant instructions.',
      messages: [{ role: 'user', content: [{ text: 'Hello' }] }],
      toolConfig,
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(sent(1).system).toEqual([
      { text: 'Assistant instructions.' },
      { cachePoint: { type: 'default' } },
    ]);
  });
});
