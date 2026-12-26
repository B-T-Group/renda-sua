import axios from 'axios';
import sharp from 'sharp';
import {
  extractConverseOutputText,
  mapChatMessagesToConverse,
  stripCodeFences,
  supportsBedrockSystemPromptCaching,
  withBedrockSystemPromptCaching,
} from './bedrock-converse.mapper';
import { BEDROCK_CONVERSE_MAX_IMAGE_BYTES } from './bedrock-converse-image';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('bedrock-converse.mapper', () => {
  beforeEach(() => {
    mockedAxios.get.mockReset();
  });

  it('maps system + user text and JSON instruction', async () => {
    const mapped = await mapChatMessagesToConverse(
      [
        { role: 'system', content: 'You are helpful.' },
        { role: 'user', content: 'Hello' },
      ],
      { jsonObject: true }
    );
    const systemText = mapped.system?.[0]?.text;
    expect(systemText).toContain('You are helpful.');
    expect(systemText).toContain('JSON object');
    expect(mapped.messages).toEqual([
      { role: 'user', content: [{ text: 'Hello' }] },
    ]);
  });

  it('maps data-url images to Converse image blocks', async () => {
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const mapped = await mapChatMessagesToConverse([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'What is this?' },
          {
            type: 'image_url',
            image_url: { url: `data:image/png;base64,${png}` },
          },
        ],
      },
    ]);
    expect(mapped.messages[0].content[0]).toEqual({ text: 'What is this?' });
    const imagePart = mapped.messages[0].content[1] as {
      image: { format: string; source: { bytes: Uint8Array } };
    };
    expect(imagePart.image.format).toBe('png');
    expect(imagePart.image.source.bytes.byteLength).toBeGreaterThan(0);
  });

  it('includes fetched http images', async () => {
    mockedAxios.get.mockResolvedValue({
      data: Buffer.from('jpeg-bytes'),
      headers: { 'content-type': 'image/jpeg' },
    });
    const mapped = await mapChatMessagesToConverse([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Verify this ID' },
          {
            type: 'image_url',
            image_url: { url: 'https://uploads.example/id.jpg' },
          },
        ],
      },
    ]);
    const imagePart = mapped.messages[0].content[1] as {
      image: { format: string; source: { bytes: Uint8Array } };
    };
    expect(imagePart.image.format).toBe('jpeg');
    expect(Buffer.from(imagePart.image.source.bytes).toString()).toBe(
      'jpeg-bytes'
    );
  });

  it('fails closed when an http image cannot be fetched', async () => {
    mockedAxios.get.mockRejectedValue(new Error('maxContentLength exceeded'));
    await expect(
      mapChatMessagesToConverse([
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Verify this ID' },
            {
              type: 'image_url',
              image_url: { url: 'https://uploads.example/id.jpg' },
            },
          ],
        },
      ])
    ).rejects.toThrow(/Failed to load vision image/);
  });

  it('fails closed when an image_url part has no URL', async () => {
    await expect(
      mapChatMessagesToConverse([
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Verify this ID' },
            { type: 'image_url', image_url: { url: '' } },
          ],
        },
      ])
    ).rejects.toThrow(/missing an image URL/);
  });

  it('compresses oversized http images before Converse', async () => {
    const raw = Buffer.alloc(2400 * 2400 * 3);
    for (let i = 0; i < raw.length; i++) {
      raw[i] = (i * 31 + 17) % 256;
    }
    const oversized = await sharp(raw, {
      raw: { width: 2400, height: 2400, channels: 3 },
    })
      .jpeg({ quality: 92 })
      .toBuffer();
    expect(oversized.byteLength).toBeGreaterThan(BEDROCK_CONVERSE_MAX_IMAGE_BYTES);
    mockedAxios.get.mockResolvedValue({
      data: oversized,
      headers: { 'content-type': 'image/jpeg' },
    });

    const mapped = await mapChatMessagesToConverse([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Describe' },
          {
            type: 'image_url',
            image_url: { url: 'https://uploads.example/big.jpg' },
          },
        ],
      },
    ]);
    const imagePart = mapped.messages[0].content[1] as {
      image: { format: string; source: { bytes: Uint8Array } };
    };
    expect(imagePart.image.format).toBe('jpeg');
    expect(imagePart.image.source.bytes.byteLength).toBeLessThanOrEqual(
      BEDROCK_CONVERSE_MAX_IMAGE_BYTES
    );
  });

  it('extracts text from Converse output', () => {
    expect(
      extractConverseOutputText({
        message: { content: [{ text: '  {"ok":true}  ' }] },
      })
    ).toBe('{"ok":true}');
    expect(stripCodeFences('```json\n{"a":1}\n```')).toBe('{"a":1}');
  });
});

describe('Bedrock system prompt caching', () => {
  const supported = [
    'amazon.nova-lite-v1:0',
    'us.amazon.nova-lite-v1:0',
    'eu.amazon.nova-lite-v1:0',
    'apac.amazon.nova-lite-v1:0',
    'amazon.nova-pro-v1:0',
    'us.amazon.nova-pro-v1:0',
    'amazon.nova-micro-v1:0',
    'us.amazon.nova-micro-v1:0',
    'amazon.nova-2-lite-v1:0',
    'us.amazon.nova-2-lite-v1:0',
    'global.amazon.nova-2-lite-v1:0',
    'arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-lite-v1:0',
    'arn:aws:bedrock:us-east-1:123456789012:inference-profile/us.amazon.nova-lite-v1:0',
  ];
  const unsupported = [
    'openai.gpt-6-luna',
    'us.openai.gpt-6-luna',
    'anthropic.claude-sonnet-4-5-v1:0',
    'amazon.titan-embed-text-v1',
    'amazon.nova-premier-v1:0',
    'amazon.nova-canvas-v1:0',
    'amazon.nova-reel-v1:0',
    'amazon.nova-sonic-v1:0',
    'amazon.nova-lite-v1:0-unknown',
    'meta.llama3-8b-instruct-v1:0',
    '',
  ];

  it.each(supported)(
    'adds a system cache checkpoint for %s',
    async (modelId) => {
      expect(supportsBedrockSystemPromptCaching(modelId)).toBe(true);
      const mapped = await mapChatMessagesToConverse(
        [
          { role: 'system', content: 'First instruction.' },
          { role: 'system', content: 'Second instruction.' },
          { role: 'user', content: 'Hello' },
        ],
        { modelId, jsonObject: true }
      );
      expect(mapped.system).toEqual([
        {
          text: 'First instruction.\n\nSecond instruction.\n\nRespond with a single valid JSON object only. No markdown fences or commentary.',
        },
        { cachePoint: { type: 'default' } },
      ]);
      expect(mapped.messages).toEqual([
        { role: 'user', content: [{ text: 'Hello' }] },
      ]);
    }
  );

  it.each(unsupported)(
    'does not add caching for unsupported model "%s"',
    async (modelId) => {
      expect(supportsBedrockSystemPromptCaching(modelId)).toBe(false);
      const mapped = await mapChatMessagesToConverse(
        [
          { role: 'system', content: 'You are helpful.' },
          { role: 'user', content: 'Hello' },
        ],
        { modelId }
      );
      expect(mapped.system).toEqual([{ text: 'You are helpful.' }]);
    }
  );

  it('omits caching when the model is not specified', async () => {
    expect(supportsBedrockSystemPromptCaching(undefined)).toBe(false);
    expect(supportsBedrockSystemPromptCaching(null)).toBe(false);
    const mapped = await mapChatMessagesToConverse([
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'Hello' },
    ]);
    expect(mapped.system).toEqual([{ text: 'You are helpful.' }]);
  });

  it.each(['', '   \n '])(
    'omits caching for empty system text %j',
    async (content) => {
      const mapped = await mapChatMessagesToConverse(
        [
          { role: 'system', content },
          { role: 'user', content: 'Hello' },
        ],
        { modelId: 'amazon.nova-lite-v1:0' }
      );
      expect(JSON.stringify(mapped)).not.toContain('cachePoint');
    }
  );

  it('omits system when there is no system message', async () => {
    const mapped = await mapChatMessagesToConverse(
      [{ role: 'user', content: 'Hello' }],
      { modelId: 'amazon.nova-lite-v1:0' }
    );
    expect(mapped.system).toBeUndefined();
    expect(
      withBedrockSystemPromptCaching(undefined, 'amazon.nova-lite-v1:0')
    ).toBeUndefined();
    expect(withBedrockSystemPromptCaching([], 'amazon.nova-lite-v1:0')).toEqual(
      []
    );
  });

  it('does not mutate the input or duplicate an existing checkpoint', () => {
    const original = [{ text: 'You are helpful.' }];
    const cached = withBedrockSystemPromptCaching(
      original,
      'amazon.nova-lite-v1:0'
    );
    expect(original).toEqual([{ text: 'You are helpful.' }]);
    expect(cached).toEqual([
      { text: 'You are helpful.' },
      { cachePoint: { type: 'default' } },
    ]);
    expect(
      withBedrockSystemPromptCaching(cached, 'amazon.nova-lite-v1:0')
    ).toEqual(cached);
  });
});
