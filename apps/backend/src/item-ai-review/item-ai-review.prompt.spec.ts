import { ItemAiReviewModelService } from './item-ai-review-model.service';
import {
  buildAiReviewSystemPrompt,
  buildAiReviewUserPrompt,
} from './item-ai-review.prompt';

describe('item AI review price handling', () => {
  it('asks the model for a price suggestion instead of forbidding one', () => {
    const system = buildAiReviewSystemPrompt();
    expect(system).toContain('proposedPrice');
    expect(system).not.toContain('Do not invent a new price');
    const user = buildAiReviewUserPrompt({
      title: 'Knife',
      description: '',
      price: 1,
      currency: 'CAD',
      images: [],
    });
    expect(user).toContain('proposedPrice');
  });

  it('parses proposedPrice into a clean number or null', () => {
    const service = new ItemAiReviewModelService({} as never, {} as never);
    const parse = (v: unknown) =>
      (service as any).parseResult({ decision: 'propose', proposedPrice: v })
        .proposedPrice;
    expect(parse(12.345)).toBe(12.35);
    expect(parse('15')).toBe(15);
    expect(parse(0)).toBeNull();
    expect(parse(-2)).toBeNull();
    expect(parse('abc')).toBeNull();
    expect(parse(undefined)).toBeNull();
  });
});
