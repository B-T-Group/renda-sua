/** Page width for the Home active-deliveries carousel. */
export const ACTIVE_CAROUSEL_GAP = 12;
/** How much of the next card shows when there are several. */
export const ACTIVE_CAROUSEL_PEEK = 28;

export function activeCarouselLayout(windowWidth: number, count: number, sidePadding: number) {
  const full = Math.max(0, windowWidth - sidePadding * 2);
  const cardWidth = count > 1 ? Math.max(0, full - ACTIVE_CAROUSEL_PEEK) : full;
  return { cardWidth, gap: ACTIVE_CAROUSEL_GAP, interval: cardWidth + ACTIVE_CAROUSEL_GAP };
}

export function activeCarouselPageIndex(offsetX: number, interval: number, count: number): number {
  if (interval <= 0 || count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(offsetX / interval)));
}
