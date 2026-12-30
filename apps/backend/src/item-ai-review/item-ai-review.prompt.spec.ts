import { ItemAiReviewModelService } from './item-ai-review-model.service';
import {
  ITEM_AI_REVIEW_RUBRIC_RULES,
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

  it('tells the model the 80 character title limit in the prompt and the schema', () => {
    expect(buildAiReviewSystemPrompt()).toContain(
      'proposedTitle MUST be at most 80 characters'
    );
    const user = buildAiReviewUserPrompt({
      title: 'Knife',
      description: '',
      price: 1,
      currency: 'CAD',
      images: [],
    });
    expect(user).toContain('string|null (max 80 characters)');
  });

  it('shortens an over-long proposedTitle at a word boundary', () => {
    const service = new ItemAiReviewModelService({} as never, {} as never);
    const parse = (v: unknown) =>
      (service as any).parseResult({ decision: 'propose', proposedTitle: v })
        .proposedTitle;
    const long =
      'Premium stainless steel kitchen knife set with wooden block and sharpener for home and professional chefs';
    const out = parse(long);
    expect(out.length).toBeLessThanOrEqual(80);
    expect(long.startsWith(out)).toBe(true);
    expect(parse('Chef knife')).toBe('Chef knife');
    expect(parse(null)).toBeNull();
    expect(parse('   ')).toBeNull();
  });
});

describe('item AI review resolution and no-op suggestion rules', () => {
  it('does not label missing dimensions as unknown and tells the model not to guess resolution', () => {
    const user = buildAiReviewUserPrompt({
      title: 'Visine Sterile Red Eye Relief Eye Drops',
      description: '',
      price: 1,
      currency: 'XAF',
      images: [{ id: 'img-1', width: null, height: null }],
    });
    expect(user).toContain('dimensions=not_provided');
    expect(user).not.toContain('dimensions=unknown');
    const known = buildAiReviewUserPrompt({
      title: 'T',
      description: '',
      price: 1,
      currency: 'XAF',
      images: [{ id: 'img-1', width: 1200, height: 900 }],
    });
    expect(known).toContain('dimensions=1200x900');
    expect(buildAiReviewSystemPrompt()).toContain(
      'never propose or reject because pixel resolution is unknown'
    );
  });

  it('tells the model never to propose a title or description identical to the current one', () => {
    expect(buildAiReviewSystemPrompt()).toContain(
      'never return a proposedTitle or proposedDescription identical to the current title or description'
    );
  });
});

describe('item AI review language and cosmetic rewrite rules', () => {
  const rules = [
    'Keep the language of the listing',
    'proposedTitle and proposedDescription MUST be written in the same language as the current title and description',
    'Never translate valid copy into another language',
    'never propose a cosmetic, minor, or near-identical rewrite',
    'Never rephrase, polish, paraphrase, translate, or otherwise rewrite copy that is already good',
  ];

  it('includes the language-preservation and no-cosmetic-rewrite rules in the shared rubric and post-save system prompt', () => {
    const system = buildAiReviewSystemPrompt();
    for (const rule of rules) {
      expect(ITEM_AI_REVIEW_RUBRIC_RULES).toContain(rule);
      expect(system).toContain(rule);
    }
  });

  it('repeats the language and substantive-defect reminder in the post-save user prompt', () => {
    const user = buildAiReviewUserPrompt({
      title: "Palmer's Cocoa Butter Formula",
      description: 'Crème hydratante.',
      price: 1,
      currency: 'XAF',
      images: [],
    });
    expect(user).toContain(
      'Keep any proposedTitle or proposedDescription in the same language as the Title and Description above'
    );
  });

  it('bumps the prompt version for the new rules', () => {
    expect(buildAiReviewSystemPrompt()).toContain('prompt_version=item-ai-review-v7');
  });

  it('never lets photo advice ask for price or weight text in the photo', () => {
    const system = buildAiReviewSystemPrompt();
    expect(system).toContain(
      'Never ask the seller to show, add or include a price, weight, label, tag or any other text in the photo'
    );
  });
});
