import { describe, expect, it } from 'vitest';
import { SLIDE_COMPLETE_THRESHOLD, clampSlide, shouldCompleteSlide } from './slideToCompleteMath';

describe('clampSlide', () => {
  it('keeps the thumb inside the track', () => {
    expect(clampSlide(-30, 200)).toBe(0);
    expect(clampSlide(80, 200)).toBe(80);
    expect(clampSlide(260, 200)).toBe(200);
  });

  it('stays at zero before the track has been measured', () => {
    expect(clampSlide(50, 0)).toBe(0);
  });
});

describe('shouldCompleteSlide', () => {
  it('needs the thumb near the end of the track', () => {
    expect(shouldCompleteSlide(0, 200)).toBe(false);
    expect(shouldCompleteSlide(100, 200)).toBe(false);
    expect(shouldCompleteSlide(169, 200)).toBe(false);
    expect(shouldCompleteSlide(200 * SLIDE_COMPLETE_THRESHOLD, 200)).toBe(true);
    expect(shouldCompleteSlide(200, 200)).toBe(true);
  });

  it('never completes on an unmeasured track', () => {
    expect(shouldCompleteSlide(0, 0)).toBe(false);
  });
});
