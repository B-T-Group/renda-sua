import { AiService } from './ai.service';
import { ITEM_AI_REVIEW_RUBRIC_RULES } from '../item-ai-review/item-ai-review.prompt';

describe('AiService unified listing + review pass', () => {
  const createSut = () => {
    const configService = { get: jest.fn() };
    const bedrockLunaService = {
      getDefaultChatModel: jest.fn().mockReturnValue('amazon.nova-lite-v1:0'),
      chatCompletions: jest.fn(),
    };
    const service = new AiService(
      configService as any,
      bedrockLunaService as any
    );
    jest
      .spyOn(service as any, 'resolveVisionImageUrls')
      .mockResolvedValue(['data:image/jpeg;base64,AAAA']);
    return { service, bedrockLunaService };
  };

  it('embeds the shared rubric in the system prompt and parses unified review suggestions', async () => {
    const { service, bedrockLunaService } = createSut();
    bedrockLunaService.chatCompletions.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              name: 'Nivea Lotion',
              categoryName: 'Beauty',
              subCategoryName: 'Skincare',
              brandName: 'Nivea',
              description: 'Moisturizing lotion.',
              price: null,
              currency: 'XAF',
              confidence: {
                name: 'high',
                categoryName: 'high',
                subCategoryName: 'high',
                brandName: 'high',
                description: 'high',
                price: 'low',
              },
              review: {
                decision: 'propose',
                reason: 'Title can include size.',
                issues: [
                  {
                    field: 'title',
                    code: 'TOO_VAGUE',
                    message: 'Include 400ml in the title',
                  },
                ],
                proposedTitle: 'Nivea Body Lotion 400ml',
                proposedDescription: null,
                imageActions: [
                  { imageId: 'img-1', action: 'cleanup', note: 'Busy table' },
                ],
                alignmentScore: 0.9,
                rubric: {
                  titleOk: false,
                  descriptionOk: true,
                  imagesOk: true,
                  appropriate: true,
                },
              },
            }),
          },
        },
      ],
    });

    const result = await service.generateImageItemSuggestions({
      imageUrls: ['https://cdn.example/1.jpg'],
      imageMetadata: [
        { id: 'img-1', width: 1024, height: 1024, alreadyCleaned: false },
      ],
      cleanupAlreadyQueued: false,
    });

    const sentReq = bedrockLunaService.chatCompletions.mock.calls[0][0];
    expect(sentReq.messages[0].content).toContain(ITEM_AI_REVIEW_RUBRIC_RULES);
    expect(result.review?.decision).toBe('propose');
    expect(result.review?.proposedTitle).toBe('Nivea Body Lotion 400ml');
    expect(result.review?.imageActions[0].action).toBe('cleanup');
  });

  it('strips redundant cleanup recommendations and upgrades propose to approve when no other issues remain', async () => {
    const { service, bedrockLunaService } = createSut();
    bedrockLunaService.chatCompletions.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              name: 'Nivea Body Lotion 400ml',
              categoryName: 'Beauty',
              subCategoryName: 'Skincare',
              brandName: 'Nivea',
              description: 'Rich body lotion.',
              confidence: {
                name: 'high',
                categoryName: 'high',
                subCategoryName: 'high',
                brandName: 'high',
                description: 'high',
                price: 'low',
              },
              review: {
                decision: 'propose',
                reason: 'Recommend AI cleanup for busy background.',
                issues: [],
                proposedTitle: 'Nivea Body Lotion 400ml',
                proposedDescription: null,
                imageActions: [
                  { imageId: 'img-1', action: 'cleanup', note: 'Clutter' },
                ],
                alignmentScore: 0.92,
                rubric: {
                  titleOk: true,
                  descriptionOk: true,
                  imagesOk: true,
                  appropriate: true,
                },
              },
            }),
          },
        },
      ],
    });

    const result = await service.generateImageItemSuggestions({
      imageUrls: ['https://cdn.example/1.jpg'],
      imageMetadata: [
        { id: 'img-1', width: 1024, height: 1024, alreadyCleaned: true },
      ],
      cleanupAlreadyQueued: true,
    });

    expect(result.review?.proposedTitle).toBeNull();
    expect(result.review?.imageActions[0].action).toBe('keep');
    expect(result.review?.decision).toBe('approve');
  });

  it('asks for and parses the photo quality verdict in the same call', async () => {
    const { service, bedrockLunaService } = createSut();
    bedrockLunaService.chatCompletions.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ name: 'Nivea Lotion', review: { decision: 'approve', reason: 'ok',
        photoQuality: [{ imageId: 'img-1', contentScore: 70, productFraming: 'small' }, { imageId: 'other', productFraming: 'small' }] } }) } }],
    });
    const result = await service.generateImageItemSuggestions({
      imageUrls: ['https://cdn.example/1.jpg'],
      imageMetadata: [{ id: 'img-1', width: 1024, height: 1024, alreadyCleaned: false }],
    });
    expect(bedrockLunaService.chatCompletions).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(bedrockLunaService.chatCompletions.mock.calls[0][0].messages)).toContain('contentScore');
    expect(result.review?.decision).toBe('approve');
    expect(result.review?.photoQuality).toEqual([expect.objectContaining({ imageId: 'img-1', issues: ['product_small'] })]);
  });

  it('tells the unified listing model to keep the listing language and skip cosmetic or translated rewrites', async () => {
    const { service, bedrockLunaService } = createSut();
    bedrockLunaService.chatCompletions.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ name: 'Crème', description: 'Crème hydratante.' }) } }],
    });

    await service.generateImageItemSuggestions({
      imageUrls: ['https://cdn.example/1.jpg'],
      preferredLanguage: 'fr',
    });

    const sentReq = bedrockLunaService.chatCompletions.mock.calls[0][0];
    const system = sentReq.messages[0].content as string;
    expect(system).toContain('Keep the language of the listing');
    expect(system).toContain('Never translate valid copy into another language');
    expect(system).toContain('never propose a cosmetic, minor, or near-identical rewrite');

    const userParts = sentReq.messages[1].content as Array<{ type: string; text?: string }>;
    const userText = userParts
      .filter((part) => part.type === 'text')
      .map((part) => part.text ?? '')
      .join('\n');
    expect(userText).toContain(
      'MUST be written in the same language as "name" and "description" (never translate them)'
    );
    expect(userText).toContain(
      'never propose a cosmetic, minor, or near-identical rewrite'
    );
  });
});
