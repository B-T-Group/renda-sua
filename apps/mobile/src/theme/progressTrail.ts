export type SegmentState = 'done' | 'now' | 'next';

/** State of each progress segment. Gold marks only the current step; nothing is gold once complete. */
export function progressSegments(steps: number, current: number, complete = false): SegmentState[] {
  const n = Math.max(0, Math.floor(steps));
  const at = Math.min(Math.max(Math.floor(current), 0), Math.max(n - 1, 0));
  return Array.from({ length: n }, (_, i) => (complete || i < at ? 'done' : i === at ? 'now' : 'next'));
}
