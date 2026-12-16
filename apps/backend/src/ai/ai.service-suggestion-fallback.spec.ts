import { HttpException, HttpStatus } from '@nestjs/common';
import axios from 'axios';
import { AiService } from './ai.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('AiService suggestion fallbacks', () => {
  beforeEach(() => {
    mockedAxios.get.mockRejectedValue(new Error('skip fetch'));
  });

  function makeService() {
    const bedrockLunaService = {
      getDefaultChatModel: () => 'amazon.nova-lite-v1:0',
      chatCompletions: jest.fn(),
    };
    const service = new AiService({ get: jest.fn() } as any, bedrockLunaService as any);
    return { service, bedrockLunaService };
  }

  const unavailable = new HttpException(
    'AI temporarily unavailable. Please try again.',
    HttpStatus.SERVICE_UNAVAILABLE
  );

  it('returns empty image suggestions when Bedrock is unavailable', async () => {
    const { service, bedrockLunaService } = makeService();
    bedrockLunaService.chatCompletions.mockRejectedValue(unavailable);

    const result = await service.generateImageItemSuggestions({
      imageUrls: ['https://uploads.example/item.jpg'],
      defaultCurrency: 'XAF',
    });

    expect(result.price).toBeNull();
    expect(result.currency).toBe('XAF');
    expect(result.name).toBeUndefined();
    expect(result.isSizeRequired).toBe(false);
    expect(result.dimensions).toBeNull();
  });

  it('parses shopper-facing dimensions and isSizeRequired from Bedrock JSON', async () => {
    const { service, bedrockLunaService } = makeService();
    bedrockLunaService.chatCompletions.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              name: 'Cotton T-shirt',
              dimensions: 'M',
              isSizeRequired: true,
              price: 5000,
              currency: 'XAF',
            }),
          },
        },
      ],
    });

    const result = await service.generateImageItemSuggestions({
      imageUrls: ['https://uploads.example/shirt.jpg'],
      defaultCurrency: 'XAF',
    });

    expect(result.name).toBe('Cotton T-shirt');
    expect(result.dimensions).toBe('M');
    expect(result.isSizeRequired).toBe(true);
  });

  it('applies cooked-food taxonomy when vision detects a restaurant dish', async () => {
    const { service, bedrockLunaService } = makeService();
    bedrockLunaService.chatCompletions.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              name: 'Grilled chicken plate',
              isFoodItem: true,
              categoryName: 'Food & Beverages',
              subCategoryName: 'Snacks',
              price: 3500,
              currency: 'XAF',
            }),
          },
        },
      ],
    });

    const result = await service.generateImageItemSuggestions({
      imageUrls: ['https://uploads.example/plate.jpg'],
      defaultCurrency: 'XAF',
    });

    expect(result.isFoodItem).toBe(true);
    expect(result.categoryName).toBe('Restaurant & Cooked Food');
    // The model's section is kept when it is on the fixed restaurant menu list.
    expect(result.subCategoryName).toBe('Snacks');
  });

  it('defaults isSizeRequired to false when Bedrock omits the flag', async () => {
    const { service, bedrockLunaService } = makeService();
    bedrockLunaService.chatCompletions.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              name: 'USB charger',
              dimensions: null,
              isSizeRequired: null,
            }),
          },
        },
      ],
    });

    const result = await service.generateImageItemSuggestions({
      imageUrls: ['https://uploads.example/charger.jpg'],
      defaultCurrency: 'XAF',
    });

    expect(result.name).toBe('USB charger');
    expect(result.isSizeRequired).toBe(false);
    expect(result.dimensions).toBeNull();
  });

  it('returns empty refinement suggestions when Bedrock is unavailable', async () => {
    const { service, bedrockLunaService } = makeService();
    bedrockLunaService.chatCompletions.mockRejectedValue(unavailable);

    const result = await service.generateItemRefinementSuggestions({
      itemSnapshot: { name: 'Coffee' },
      imageUrls: ['https://uploads.example/item.jpg'],
    });

    expect(result).toEqual({});
  });

  it('returns empty variant suggestions when Bedrock is unavailable', async () => {
    const { service, bedrockLunaService } = makeService();
    bedrockLunaService.chatCompletions.mockRejectedValue(unavailable);

    const result = await service.generateVariantSuggestions({
      parentSnapshot: { name: 'T-shirt', locked_price: 5000 },
      imageUrls: ['https://uploads.example/item.jpg'],
    });

    expect(result).toEqual({});
  });

  it('parses variant suggestion fields from Bedrock JSON', async () => {
    const { service, bedrockLunaService } = makeService();
    bedrockLunaService.chatCompletions.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              name: 'T-shirt — Red',
              color: 'Red',
              sku: 'TSH-RED',
              price: 5000,
              currency: 'XAF',
              weight: 200,
              weightUnit: 'g',
              dimensions: 'M',
            }),
          },
        },
      ],
    });

    const result = await service.generateVariantSuggestions({
      parentSnapshot: { name: 'T-shirt', locked_price: 5000 },
      imageUrls: ['https://uploads.example/shirt.jpg'],
    });

    expect(result.name).toBe('T-shirt — Red');
    expect(result.color).toBe('Red');
    expect(result.sku).toBe('TSH-RED');
    expect(result.price).toBe(5000);
    expect(result.weightUnit).toBe('g');
    expect(result.dimensions).toBe('M');
  });

  it('returns rental fallback fields when Bedrock is unavailable', async () => {
    const { service, bedrockLunaService } = makeService();
    bedrockLunaService.chatCompletions.mockRejectedValue(unavailable);

    const result = await service.generateRentalImageSuggestions({
      imageUrl: 'https://uploads.example/drill.jpg',
      caption: 'Cordless drill',
      defaultCurrency: 'XAF',
    });

    expect(result).toEqual({
      name: 'Cordless drill',
      description: undefined,
      rentalCategoryName: undefined,
      suggestedTags: undefined,
      currency: 'XAF',
    });
  });

  describe('product title limit', () => {
    const longName =
      'Heavy-duty hydraulic telescopic cylinder kit for small tipping trailers and tippers, complete with fittings';
    const reply = (body: Record<string, unknown>) => ({
      choices: [{ message: { content: JSON.stringify(body) } }],
    });

    it('tells the vision model the 80 character limit', async () => {
      const { service, bedrockLunaService } = makeService();
      bedrockLunaService.chatCompletions.mockResolvedValue(reply({}));
      await service.generateImageItemSuggestions({
        imageUrls: ['https://uploads.example/item.jpg'],
        defaultCurrency: 'XAF',
      });
      const request = bedrockLunaService.chatCompletions.mock.calls[0][0];
      const text = JSON.stringify(request.messages);
      expect(text).toContain('at most 80 characters');
    });

    it('shortens an over-long AI name at a word boundary', async () => {
      const { service, bedrockLunaService } = makeService();
      bedrockLunaService.chatCompletions.mockResolvedValue(
        reply({ name: longName, price: 1000, currency: 'XAF' })
      );
      const result = await service.generateImageItemSuggestions({
        imageUrls: ['https://uploads.example/item.jpg'],
        defaultCurrency: 'XAF',
      });
      expect(result.name!.length).toBeLessThanOrEqual(80);
      expect(longName.startsWith(result.name!)).toBe(true);
      expect(result.name!.endsWith(' ')).toBe(false);
    });

    it('shortens a long merchant hint used as the fallback name', async () => {
      const { service } = makeService();
      const result = await service.generateImageItemSuggestions({
        imageUrls: [],
        hint: longName,
        defaultCurrency: 'XAF',
      });
      expect(result.name!.length).toBeLessThanOrEqual(80);
    });

    it('limits refinement names and tells the model the limit', async () => {
      const { service, bedrockLunaService } = makeService();
      bedrockLunaService.chatCompletions.mockResolvedValue(
        reply({ name: longName })
      );
      const result = await service.generateItemRefinementSuggestions({
        itemSnapshot: { name: 'Cylinder' },
        imageUrls: [],
      });
      expect(result.name!.length).toBeLessThanOrEqual(80);
      const request = bedrockLunaService.chatCompletions.mock.calls[0][0];
      expect(JSON.stringify(request.messages)).toContain('at most 80 characters');
    });

    describe('Open Food Facts barcode lookup', () => {
      const offName =
        'Organic whole grain rolled oats with dried cranberries, sunflower seeds and almond flakes - family size resealable bag';
      const offReply = () =>
        mockedAxios.get.mockImplementation((url: string) =>
          url.includes('openfoodfacts')
            ? Promise.resolve({ data: { product: { product_name: offName } } })
            : Promise.reject(new Error('skip fetch'))
        );

      it('cannot overwrite the AI name with a long one (photo suggestions)', async () => {
        offReply();
        const { service, bedrockLunaService } = makeService();
        bedrockLunaService.chatCompletions.mockResolvedValue(
          reply({ name: 'Oat muesli', barcodeValues: ['6001234567890'] })
        );
        const result = await service.generateImageItemSuggestions({
          imageUrls: ['https://uploads.example/item.jpg'],
          defaultCurrency: 'XAF',
        });
        expect(result.name!.length).toBeLessThanOrEqual(80);
        expect(offName.startsWith(result.name!)).toBe(true);
      });

      it('cannot overwrite the AI name with a long one (refinement)', async () => {
        offReply();
        const { service, bedrockLunaService } = makeService();
        bedrockLunaService.chatCompletions.mockResolvedValue(
          reply({ name: 'Oat muesli', barcodeValues: ['6001234567890'] })
        );
        const result = await service.generateItemRefinementSuggestions({
          itemSnapshot: { name: 'Oats' },
          imageUrls: [],
        });
        expect(result.name!.length).toBeLessThanOrEqual(80);
        expect(offName.startsWith(result.name!)).toBe(true);
      });
    });

    it('keeps variant option names unlimited (they are not product titles)', async () => {
      const { service, bedrockLunaService } = makeService();
      bedrockLunaService.chatCompletions.mockResolvedValue(
        reply({ name: `${longName} — Midnight blue` })
      );
      const result = await service.generateVariantSuggestions({
        parentSnapshot: { name: longName },
        imageUrls: [],
      } as any);
      expect(result.name).toBe(`${longName} — Midnight blue`);
    });
  });
});
