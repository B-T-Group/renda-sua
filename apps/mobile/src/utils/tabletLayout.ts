/**
 * Tablet (iPad / Android tablet / wide web) layout rules for Home.
 * Wide when the shorter side is at least an iPad mini (744 pt), so a phone in
 * landscape never counts. Landscape = two columns; portrait = orders on top,
 * side cards two-up below.
 */
export const TABLET_MIN_SHORT_SIDE = 744;

export type HomeLayoutMode = 'phone' | 'tablet-landscape' | 'tablet-portrait';

export function homeLayoutFor(width: number, height: number): HomeLayoutMode {
  if (Math.min(width, height) < TABLET_MIN_SHORT_SIDE) return 'phone';
  return width > height ? 'tablet-landscape' : 'tablet-portrait';
}

/** Splits cards over two columns, alternating, so heights stay balanced. */
export function splitTwoColumns<T>(items: T[]): [T[], T[]] {
  const left: T[] = [];
  const right: T[] = [];
  items.forEach((item, i) => (i % 2 === 0 ? left : right).push(item));
  return [left, right];
}
