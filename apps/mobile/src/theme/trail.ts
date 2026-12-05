/**
 * The Rendasua trail: three tapered lines, the way the cat in the logo leaves speed lines behind.
 * It means "fast, on its way". Use it small and sparingly (section titles, delivery lines, order
 * progress), never on the edge of a card. Longest line first.
 */
export const TRAIL_LINES = [
  { length: 1, opacity: 1 },
  { length: 0.7, opacity: 0.6 },
  { length: 0.45, opacity: 0.35 },
] as const;

export type TrailMetrics = {
  thickness: number;
  gap: number;
  height: number;
  lines: { width: number; opacity: number }[];
};

/** Pixel sizes for a trail that is `width` wide. */
export function trailMetrics(width: number): TrailMetrics {
  const thickness = width >= 20 ? 2 : 1.5;
  const gap = thickness * 1.5;
  return {
    thickness,
    gap,
    height: thickness * TRAIL_LINES.length + gap * (TRAIL_LINES.length - 1),
    lines: TRAIL_LINES.map((l) => ({ width: Math.round(width * l.length), opacity: l.opacity })),
  };
}
