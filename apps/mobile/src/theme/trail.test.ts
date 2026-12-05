import { describe, expect, it } from 'vitest';
import { TRAIL_LINES, trailMetrics } from './trail';

describe('trailMetrics', () => {
  it('draws three lines, longest first, fading out', () => {
    const m = trailMetrics(24);
    expect(m.lines.map((l) => l.width)).toEqual([24, 17, 11]);
    expect(m.lines.map((l) => l.opacity)).toEqual([1, 0.6, 0.35]);
    expect(TRAIL_LINES).toHaveLength(3);
  });

  it('uses thinner lines when it is small', () => {
    expect(trailMetrics(24).thickness).toBe(2);
    expect(trailMetrics(16).thickness).toBe(1.5);
  });

  it('is exactly as tall as its lines and gaps', () => {
    const m = trailMetrics(24);
    expect(m.height).toBe(m.thickness * 3 + m.gap * 2);
  });
});
