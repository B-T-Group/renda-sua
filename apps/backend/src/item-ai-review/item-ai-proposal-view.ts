import type { AiReviewIssue } from './item-ai-review.types';

export interface AiProposalReviewRow {
  rubric?: Record<string, unknown> | null;
  raw_model_response?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface AiProposalPriceReview {
  flagged: boolean;
  message: string | null;
  suggested_price: number | null;
}

export interface AiProposalView extends Record<string, unknown> {
  issues: AiReviewIssue[];
  proposed_price: number | null;
  price_review: AiProposalPriceReview;
}

function readIssues(raw: unknown): AiReviewIssue[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((i) => i && typeof i === 'object')
    .map((i) => ({
      field: (i as AiReviewIssue).field,
      code: String((i as AiReviewIssue).code ?? ''),
      message: String((i as AiReviewIssue).message ?? ''),
    }))
    .filter((i) => !!i.field);
}

function readPrice(raw: unknown, current: number | null): number | null {
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return null;
  if (current != null && Number(current) === n) return null;
  return n;
}

/**
 * What the seller sees for a pending AI proposal. Exposes the AI issues and a
 * price review (flag + optional suggested price) without leaking the raw model
 * response. Old reviews that flagged the price only in `issues`/`rubric` still
 * get a price card, just without a suggested value.
 */
export function buildAiProposalView(
  review: AiProposalReviewRow,
  currentPrice: number | null
): AiProposalView {
  const { raw_model_response: raw, ...rest } = review;
  const issues = readIssues(raw?.issues);
  const priceIssue = issues.find((i) => i.field === 'price');
  const priceFlagged = !!priceIssue || review.rubric?.priceOk === false;
  const proposedPrice = readPrice(raw?.proposedPrice, currentPrice);
  return {
    ...rest,
    issues,
    proposed_price: proposedPrice,
    price_review: {
      flagged: priceFlagged,
      message: priceIssue?.message || null,
      suggested_price: priceFlagged ? proposedPrice : null,
    },
  };
}
