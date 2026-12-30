import { AI_REVIEW_IMAGE_QUALITY_RULES } from '../common/ai-review-image-quality.prompt';
import { AI_PHOTO_QUALITY_EXAMPLE, AI_PHOTO_QUALITY_PROMPT_RULES } from '../image-thumbnails/photo-quality-ai.util';
import { PRODUCT_TITLE_MAX_LENGTH } from '../common/product-title';
import { PROMPT_VERSION } from './item-ai-review.types';

/**
 * Shared marketplace moderation rubric used by both the unified listing AI
 * (draft creation) and the post-save review AI (fallback moderation).
 */
export const ITEM_AI_REVIEW_RUBRIC_RULES = [
  'Decide exactly one of: approve, propose, reject.',
  'approve — title, description, and images are aligned, appropriate, and meet strict marketplace quality standards.',
  'propose — salvageable: suggest improved title and/or description and/or image cleanup (the seller can apply or dismiss before publishing).',
  'reject — inappropriate, prohibited/counterfeit, mismatched product vs text, or image quality too poor to fix with cleanup alone.',
  'Never recommend image cleanup (action=cleanup) for an image marked already_cleaned=true, or when cleanup_already_queued=true for the item.',
  'Pixel dimensions are verified deterministically by the backend. When an image line says dimensions=not_provided, do not guess, infer, or mention that the resolution is unknown, and never propose or reject because pixel resolution is unknown; judge only what is visible in the image (clarity, blur, lighting, background). Apply the pixel-resolution rules only when dimensions are given.',
  'Only suggest a title or description when the current copy has a substantive defect: wrong or misleading product information, a mismatch with the photo, missing essential product details buyers need, unreadable or garbled text, or a policy or spam violation. If the current title or description is already clear, accurate, and matches the photo, proposedTitle / proposedDescription MUST be null. Never rephrase, polish, paraphrase, translate, or otherwise rewrite copy that is already good, and never propose a cosmetic, minor, or near-identical rewrite.',
  'proposedTitle MUST be null when the current title is already good, and proposedDescription MUST be null when the current description is already good; never return a proposedTitle or proposedDescription identical to the current title or description.',
  'Keep the language of the listing: proposedTitle and proposedDescription MUST be written in the same language as the current title and description (a French listing stays French, an English listing stays English). Never translate valid copy into another language, and never propose a rewrite whose only change is a translation.',
  AI_REVIEW_IMAGE_QUALITY_RULES,
  AI_PHOTO_QUALITY_PROMPT_RULES,
  'Photo advice in imageActions notes, issue messages and reason must describe how the photo shows the product (for example blur, lighting, framing, background, screenshot or added text). Never ask the seller to show, add or include a price, weight, label, tag or any other text in the photo: price and weight belong in the listing fields, and added text or labels lower the photo score.',
  `Product titles are limited to ${PRODUCT_TITLE_MAX_LENGTH} characters. proposedTitle MUST be at most ${PRODUCT_TITLE_MAX_LENGTH} characters, short and specific (product type, brand, key trait), with no keyword stuffing. Do not reject or propose a change only because the current title is longer than that.`,
].join(' ');

export const UNIFIED_LISTING_PROMPT_VERSION = `${PROMPT_VERSION}+unified-v1`;

export function buildAiReviewSystemPrompt(): string {
  return [
    'You are a marketplace product moderator for Rendasua sale items.',
    'Review the product title, description, images, and price for alignment, quality, and appropriateness.',
    ITEM_AI_REVIEW_RUBRIC_RULES,
    'For post-save review, also check the price: when the price looks clearly too low or too high for the product, use propose (or reject if misleading), add an issue with field=price (and set rubric.priceOk=false) and set proposedPrice to ONE realistic price as a plain number in the same currency as the item; use null when you cannot estimate it confidently. Never change the price in the title or description. The seller always decides.',
    'Return JSON only matching the schema. Be concise in reason and issue messages.',
    `prompt_version=${PROMPT_VERSION}`,
  ].join(' ');
}

export function buildAiReviewUserPrompt(input: {
  title: string;
  description: string;
  price: number;
  currency: string;
  cleanupAlreadyQueued?: boolean;
  images: Array<{
    id: string;
    width?: number | null;
    height?: number | null;
    validationErrors?: unknown;
    validationWarnings?: unknown;
    qualityScore?: number | null;
    alreadyCleaned?: boolean;
  }>;
}): string {
  const imageLines = input.images
    .map((img, i) => {
      const errs = img.validationErrors
        ? JSON.stringify(img.validationErrors)
        : '[]';
      const warnings = img.validationWarnings
        ? JSON.stringify(img.validationWarnings)
        : '[]';
      const dims =
        img.width && img.height ? `${img.width}x${img.height}` : 'not_provided';
      return `Image ${i + 1} id=${img.id} dimensions=${dims} quality=${img.qualityScore ?? 'n/a'} already_cleaned=${img.alreadyCleaned ? 'true' : 'false'} validation_errors=${errs} validation_warnings=${warnings}`;
    })
    .join('\n');
  return [
    'Sale product to review:',
    `Title: ${input.title}`,
    `Description: ${input.description || '(empty)'}`,
    `Price: ${input.price} ${input.currency}`,
    `cleanup_already_queued=${input.cleanupAlreadyQueued ? 'true' : 'false'}`,
    'Images (in order; image bytes attached separately):',
    imageLines || '(no images)',
    '',
    'Keep any proposedTitle or proposedDescription in the same language as the Title and Description above, and set them to null unless the current copy has a substantive defect.',
    'Respond with JSON:',
    JSON.stringify({
      decision: 'approve|propose|reject',
      reason: 'string',
      issues: [
        {
          field: 'title|description|images|price',
          code: 'string',
          message: 'string',
        },
      ],
      proposedTitle: `string|null (max ${PRODUCT_TITLE_MAX_LENGTH} characters)`,
      proposedDescription: 'string|null',
      proposedPrice: 'number|null',
      imageActions: [
        { imageId: 'uuid', action: 'keep|cleanup|replace_required', note: 'string' },
      ],
      alignmentScore: 0.0,
      rubric: {
        titleOk: true,
        descriptionOk: true,
        imagesOk: true,
        priceOk: true,
        appropriate: true,
      },
      photoQuality: [AI_PHOTO_QUALITY_EXAMPLE],
    }),
  ].join('\n');
}
