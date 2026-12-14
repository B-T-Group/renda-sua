import type { BusinessItemAiProposalPayload } from '../../types/adminItems';
import type { ReviewQueueEntry } from '../../types/reviewQueue';

/** A field the AI suggests changing, as the dashboard suggestion card shows it. */
export type SuggestionFieldKey = 'title' | 'description' | 'price';

export type SuggestionField =
  | { key: 'title'; current: string; suggested: string }
  | { key: 'description'; current: string; suggested: string }
  | { key: 'price'; current: number | null; suggested: number };

/** Most suggestion items the dashboard loads at once (the inbox has the rest). */
export const AI_SUGGESTION_CARDS_LIMIT = 10;

/** Fields order on the card: what buyers see first. */
const FIELD_ORDER: SuggestionFieldKey[] = ['title', 'price', 'description'];

const clean = (value: string | null | undefined) => (value ?? '').trim();

/**
 * Only the fields that have a real suggestion: a proposed title or description
 * that differs from what the item has now, and a flagged price with a suggested
 * amount. Everything else stays off the card.
 */
export function suggestionFields(
  payload: BusinessItemAiProposalPayload | null | undefined
): SuggestionField[] {
  const item = payload?.item;
  const proposal = payload?.proposal;
  if (!item || !proposal) return [];
  const out: SuggestionField[] = [];
  const title = clean(proposal.proposed_title);
  if (title && title !== clean(item.name)) {
    out.push({ key: 'title', current: clean(item.name), suggested: title });
  }
  const description = clean(proposal.proposed_description);
  if (description && description !== clean(item.description)) {
    out.push({
      key: 'description',
      current: clean(item.description),
      suggested: description,
    });
  }
  const review = proposal.price_review;
  const current = item.price == null || item.price === '' ? null : Number(item.price);
  if (
    review?.flagged &&
    typeof review.suggested_price === 'number' &&
    Number.isFinite(review.suggested_price) &&
    review.suggested_price > 0 &&
    review.suggested_price !== current
  ) {
    out.push({
      key: 'price',
      current: current != null && Number.isFinite(current) ? current : null,
      suggested: review.suggested_price,
    });
  }
  return out.sort((a, b) => FIELD_ORDER.indexOf(a.key) - FIELD_ORDER.indexOf(b.key));
}

/** Field keys the queue says will have a suggestion, for the loading skeleton. */
export function expectedFieldKeys(entry: Pick<ReviewQueueEntry, 'proposal'>): SuggestionFieldKey[] {
  const p = entry.proposal;
  if (!p) return [];
  return FIELD_ORDER.filter(
    (key) =>
      (key === 'title' && p.has_title) ||
      (key === 'description' && p.has_description) ||
      (key === 'price' && p.has_price)
  );
}

/** Items the dashboard shows a suggestion card for. */
export function suggestionEntries(items: ReviewQueueEntry[]): ReviewQueueEntry[] {
  return items.filter((i) => !!i.proposal);
}

export type AcceptEdits = {
  applyTitle: boolean;
  applyDescription: boolean;
  applyPrice?: true;
  price?: number;
};

/**
 * The accept request for the checked fields. Unchecked fields keep the item's
 * value; the stored suggestion text is used for checked ones (the server
 * shortens an over-long stored title), and a checked price sends the amount.
 * Nothing checked is the same request as Ignore: publish with no changes.
 */
export function acceptEditsFor(
  fields: SuggestionField[],
  checked: ReadonlySet<SuggestionFieldKey>
): AcceptEdits {
  const on = (key: SuggestionFieldKey) =>
    checked.has(key) && fields.some((f) => f.key === key);
  const edits: AcceptEdits = {
    applyTitle: on('title'),
    applyDescription: on('description'),
  };
  const price = fields.find((f) => f.key === 'price');
  if (price && on('price')) {
    edits.applyPrice = true;
    edits.price = price.suggested as number;
  }
  return edits;
}

/** The request Ignore sends: keep every current value and publish. */
export const IGNORE_EDITS: AcceptEdits = { applyTitle: false, applyDescription: false };

/** "Accept all" when every field is checked, "Accept selected" for some, disabled for none. */
export function acceptButtonMode(
  fields: SuggestionField[],
  checked: ReadonlySet<SuggestionFieldKey>
): 'all' | 'selected' | 'none' {
  const n = fields.filter((f) => checked.has(f.key)).length;
  if (n === 0) return 'none';
  return n === fields.length ? 'all' : 'selected';
}

// —— Carousel ——

export type CarouselSyncPlan =
  /** Show the new list at this index right away. */
  | { kind: 'sync'; index: number }
  /**
   * The card on screen left: slide to the neighbour first (index `slideTo` in
   * the old list), then show the new list at `index` with no animation. The
   * neighbour sits at `index` in the new list, so nothing jumps.
   */
  | { kind: 'slide'; slideTo: number; index: number };

/**
 * How the carousel moves when its list changes. When the visible card is
 * removed (accepted, rejected, ignored), it slides to the next card, or the
 * previous one when it was the last. Other changes (a rollback re-adding a
 * card, a refresh) keep the same card on screen when it is still there.
 */
export function planCarouselSync(
  shownKeys: readonly string[],
  nextKeys: readonly string[],
  index: number
): CarouselSyncPlan {
  if (nextKeys.length === 0) return { kind: 'sync', index: 0 };
  const current = shownKeys[index];
  const stillThere = current != null ? nextKeys.indexOf(current) : -1;
  if (stillThere >= 0) return { kind: 'sync', index: stillThere };
  if (current == null) {
    return { kind: 'sync', index: Math.min(Math.max(0, index), nextKeys.length - 1) };
  }
  // The visible card left. Prefer the next one that is still in the list.
  for (let i = index + 1; i < shownKeys.length; i++) {
    const at = nextKeys.indexOf(shownKeys[i]);
    if (at >= 0) return { kind: 'slide', slideTo: i, index: at };
  }
  for (let i = index - 1; i >= 0; i--) {
    const at = nextKeys.indexOf(shownKeys[i]);
    if (at >= 0) return { kind: 'slide', slideTo: i, index: at };
  }
  return { kind: 'sync', index: Math.min(index, nextKeys.length - 1) };
}

// —— Optimistic actions ——

/**
 * Hide a card at once, run the request, and put the card back when it fails.
 * Returns true when the request succeeded.
 */
export async function runOptimistic(steps: {
  hide: () => void;
  request: () => Promise<unknown>;
  restore: () => void;
  onError: (error: unknown) => void;
  onSuccess?: () => void;
}): Promise<boolean> {
  steps.hide();
  try {
    const result = await steps.request();
    if (result === false) throw new Error('Request failed');
    steps.onSuccess?.();
    return true;
  } catch (e) {
    steps.restore();
    steps.onError(e);
    return false;
  }
}

/** Put a card back where it was (by its old neighbours) after a failed action. */
export function restoreAt<T>(
  list: readonly T[],
  item: T,
  position: number,
  keyOf: (t: T) => string
): T[] {
  if (list.some((x) => keyOf(x) === keyOf(item))) return [...list];
  const next = [...list];
  next.splice(Math.min(Math.max(0, position), next.length), 0, item);
  return next;
}
