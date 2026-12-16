export interface QuickCommentDef {
  id: string;
  labelKey: string;
  labelDefault: string;
}

function def(
  id: string,
  labelKey: string,
  labelDefault: string
): QuickCommentDef {
  return { id, labelKey, labelDefault };
}

const CLIENT_POSITIVE: QuickCommentDef[] = [
  def('polite', 'orders.deliverySuccess.quickComments.polite', 'Client was polite'),
  def('onTime', 'orders.deliverySuccess.quickComments.onTime', 'Client was on time'),
  def('ready', 'orders.deliverySuccess.quickComments.ready', 'Client was ready'),
  def(
    'professional',
    'orders.deliverySuccess.quickComments.professional',
    'Service was professional'
  ),
  def('easyToFind', 'orders.deliverySuccess.quickComments.easyToFind', 'Easy to find'),
  def(
    'clearInstructions',
    'orders.deliverySuccess.quickComments.clearInstructions',
    'Clear instructions'
  ),
];

const CLIENT_CONSTRUCTIVE: QuickCommentDef[] = [
  def('hardToFind', 'orders.deliverySuccess.quickComments.hardToFind', 'Hard to find'),
  def('notReady', 'orders.deliverySuccess.quickComments.notReady', 'Client was not ready'),
  def('late', 'orders.deliverySuccess.quickComments.late', 'Client was late'),
  def(
    'unclearInstructions',
    'orders.deliverySuccess.quickComments.unclearInstructions',
    'Unclear instructions'
  ),
  def(
    'unprofessional',
    'orders.deliverySuccess.quickComments.unprofessional',
    'Unprofessional'
  ),
];

const AGENT_POSITIVE: QuickCommentDef[] = [
  def('onTime', 'rating.quickComments.agent.onTime', 'On time'),
  def('friendly', 'rating.quickComments.agent.friendly', 'Friendly'),
  def('careful', 'rating.quickComments.agent.careful', 'Careful with the package'),
  def('easyToReach', 'rating.quickComments.agent.easyToReach', 'Easy to reach'),
  def('professional', 'rating.quickComments.agent.professional', 'Professional'),
];

const AGENT_CONSTRUCTIVE: QuickCommentDef[] = [
  def('late', 'rating.quickComments.agent.late', 'Late'),
  def('hardToReach', 'rating.quickComments.agent.hardToReach', 'Hard to reach'),
  def('careless', 'rating.quickComments.agent.careless', 'Careless with the package'),
  def('unprofessional', 'rating.quickComments.agent.unprofessional', 'Unprofessional'),
  def('wrongPlace', 'rating.quickComments.agent.wrongPlace', 'Went to the wrong place'),
];

const ITEM_POSITIVE: QuickCommentDef[] = [
  def('asDescribed', 'rating.quickComments.item.asDescribed', 'As described'),
  def('goodQuality', 'rating.quickComments.item.goodQuality', 'Good quality'),
  def('greatValue', 'rating.quickComments.item.greatValue', 'Great value'),
  def('wellPacked', 'rating.quickComments.item.wellPacked', 'Well packed'),
  def('buyAgain', 'rating.quickComments.item.buyAgain', 'Would buy again'),
];

const ITEM_CONSTRUCTIVE: QuickCommentDef[] = [
  def('notAsDescribed', 'rating.quickComments.item.notAsDescribed', 'Not as described'),
  def('poorQuality', 'rating.quickComments.item.poorQuality', 'Poor quality'),
  def('damaged', 'rating.quickComments.item.damaged', 'Arrived damaged'),
  def('overpriced', 'rating.quickComments.item.overpriced', 'Overpriced'),
  def('incomplete', 'rating.quickComments.item.incomplete', 'Missing pieces'),
];

const RENTAL_POSITIVE: QuickCommentDef[] = [
  def('asDescribed', 'rating.quickComments.rental.asDescribed', 'As described'),
  def('clean', 'rating.quickComments.rental.clean', 'Clean and ready'),
  def('easyPickup', 'rating.quickComments.rental.easyPickup', 'Easy pickup'),
  def('helpful', 'rating.quickComments.rental.helpful', 'Helpful staff'),
  def('rentAgain', 'rating.quickComments.rental.rentAgain', 'Would rent again'),
];

const RENTAL_CONSTRUCTIVE: QuickCommentDef[] = [
  def('notAsDescribed', 'rating.quickComments.rental.notAsDescribed', 'Not as described'),
  def('dirty', 'rating.quickComments.rental.dirty', 'Dirty or damaged'),
  def('hardPickup', 'rating.quickComments.rental.hardPickup', 'Difficult pickup'),
  def('unhelpful', 'rating.quickComments.rental.unhelpful', 'Unhelpful staff'),
  def('overpriced', 'rating.quickComments.rental.overpriced', 'Overpriced'),
];

function forStars(
  stars: number,
  positive: QuickCommentDef[],
  constructive: QuickCommentDef[]
): QuickCommentDef[] {
  if (stars <= 0) return [];
  return stars >= 4 ? positive : constructive;
}

/** Positive chips for 4–5 stars; constructive chips for 1–3. Agent → client. */
export function clientQuickCommentsForStars(stars: number): QuickCommentDef[] {
  return forStars(stars, CLIENT_POSITIVE, CLIENT_CONSTRUCTIVE);
}

/** Client → delivery agent. */
export function agentQuickCommentsForStars(stars: number): QuickCommentDef[] {
  return forStars(stars, AGENT_POSITIVE, AGENT_CONSTRUCTIVE);
}

/** Client → order item. */
export function itemQuickCommentsForStars(stars: number): QuickCommentDef[] {
  return forStars(stars, ITEM_POSITIVE, ITEM_CONSTRUCTIVE);
}

/** Client → rental business. */
export function rentalQuickCommentsForStars(stars: number): QuickCommentDef[] {
  return forStars(stars, RENTAL_POSITIVE, RENTAL_CONSTRUCTIVE);
}

export function pruneQuickCommentIds(
  selected: string[],
  allowed: ReadonlyArray<Pick<QuickCommentDef, 'id'>>
): string[] {
  const ids = new Set(allowed.map((c) => c.id));
  return selected.filter((id) => ids.has(id));
}

export function labelsForSelectedComments(
  selected: string[],
  defs: ReadonlyArray<QuickCommentDef>,
  translate: (key: string, fallback: string) => string
): string[] {
  const byId = new Map(defs.map((d) => [d.id, d]));
  return selected.flatMap((id) => {
    const found = byId.get(id);
    return found ? [translate(found.labelKey, found.labelDefault)] : [];
  });
}

export function composeRatingComment(labels: string[], extra: string): string {
  const chips = labels.map((l) => l.trim()).filter(Boolean);
  const more = extra.trim();
  if (chips.length === 0) return more;
  const chipText = chips.join('. ');
  if (!more) return chipText;
  const prefix = /[.!?]$/.test(chipText) ? chipText : `${chipText}.`;
  return `${prefix} ${more}`;
}

export function toggleQuickCommentId(selected: string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
}

export function buildComposedComment(
  selectedIds: string[],
  defs: ReadonlyArray<QuickCommentDef>,
  extra: string,
  translate: (key: string, fallback: string) => string
): string {
  return composeRatingComment(
    labelsForSelectedComments(selectedIds, defs, translate),
    extra
  );
}
