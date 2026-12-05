import { describe, expect, it } from 'vitest';
import { activeCarouselLayout, activeCarouselPageIndex } from './activeCarouselLayout';

describe('activeCarouselLayout', () => {
  it('one order fills the width', () => {
    expect(activeCarouselLayout(390, 1, 16).cardWidth).toBe(358);
  });
  it('several orders leave a peek of the next card', () => {
    const l = activeCarouselLayout(390, 3, 16);
    expect(l.cardWidth).toBe(330);
    expect(l.interval).toBe(342);
  });
});

describe('activeCarouselPageIndex', () => {
  it('rounds to the nearest page and clamps', () => {
    expect(activeCarouselPageIndex(0, 342, 3)).toBe(0);
    expect(activeCarouselPageIndex(200, 342, 3)).toBe(1);
    expect(activeCarouselPageIndex(5000, 342, 3)).toBe(2);
    expect(activeCarouselPageIndex(-20, 342, 3)).toBe(0);
    expect(activeCarouselPageIndex(10, 0, 3)).toBe(0);
  });
});
