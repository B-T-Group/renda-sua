import { describe, expect, it } from 'vitest';
import {
  COMPARE_A11Y_STEP,
  clampFraction,
  fractionAtX,
} from './beforeAfterSliderMath';

describe('beforeAfterSliderMath', () => {
  it('clamps the divider to 0..1', () => {
    expect(clampFraction(-0.3)).toBe(0);
    expect(clampFraction(0.42)).toBe(0.42);
    expect(clampFraction(1.7)).toBe(1);
    expect(clampFraction(Number.NaN)).toBe(0);
  });

  it('maps a touch x to a fraction of the width, clamped at the edges', () => {
    expect(fractionAtX(150, 300)).toBe(0.5);
    expect(fractionAtX(-20, 300)).toBe(0);
    expect(fractionAtX(340, 300)).toBe(1);
  });

  it('follows small finger moves continuously instead of in steps', () => {
    const a = fractionAtX(150, 300);
    const b = fractionAtX(151, 300);
    expect(b - a).toBeCloseTo(1 / 300, 10);
  });

  it('stays at 0 before the width is measured', () => {
    expect(fractionAtX(120, 0)).toBe(0);
  });

  it('keeps screen-reader steps inside the range', () => {
    expect(clampFraction(0.9 + COMPARE_A11Y_STEP)).toBe(1);
    expect(clampFraction(0.1 - COMPARE_A11Y_STEP)).toBe(0);
  });
});
