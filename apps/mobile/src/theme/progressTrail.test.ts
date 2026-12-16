import { describe, expect, it } from 'vitest';
import { progressSegments } from './progressTrail';

describe('progressSegments', () => {
  it('marks done, now and next', () => {
    expect(progressSegments(3, 0)).toEqual(['now', 'next', 'next']);
    expect(progressSegments(3, 1)).toEqual(['done', 'now', 'next']);
    expect(progressSegments(3, 2)).toEqual(['done', 'done', 'now']);
  });
  it('has no gold once complete', () => {
    expect(progressSegments(3, 2, true)).toEqual(['done', 'done', 'done']);
  });
  it('clamps out-of-range input', () => {
    expect(progressSegments(3, 9)).toEqual(['done', 'done', 'now']);
    expect(progressSegments(3, -1)).toEqual(['now', 'next', 'next']);
    expect(progressSegments(0, 0)).toEqual([]);
  });
});
