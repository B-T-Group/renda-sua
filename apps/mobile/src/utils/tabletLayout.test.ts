import { describe, expect, it } from 'vitest';
import { homeLayoutFor, splitTwoColumns } from './tabletLayout';

describe('homeLayoutFor', () => {
  it('keeps phones on one column in both orientations', () => {
    expect(homeLayoutFor(390, 844)).toBe('phone');
    expect(homeLayoutFor(844, 390)).toBe('phone');
    expect(homeLayoutFor(430, 932)).toBe('phone');
    expect(homeLayoutFor(932, 430)).toBe('phone');
  });

  it('treats iPad mini and up as a tablet', () => {
    expect(homeLayoutFor(1133, 744)).toBe('tablet-landscape');
    expect(homeLayoutFor(744, 1133)).toBe('tablet-portrait');
    expect(homeLayoutFor(1180, 820)).toBe('tablet-landscape');
    expect(homeLayoutFor(820, 1180)).toBe('tablet-portrait');
    expect(homeLayoutFor(1366, 1024)).toBe('tablet-landscape');
  });

  it('leaves a narrow split-screen iPad window on the phone layout', () => {
    expect(homeLayoutFor(507, 1024)).toBe('phone');
  });

  it('is a tablet only from 744 on the short side', () => {
    expect(homeLayoutFor(743, 1024)).toBe('phone');
    expect(homeLayoutFor(744, 1024)).toBe('tablet-portrait');
  });
});

describe('splitTwoColumns', () => {
  it('alternates cards so the columns stay balanced', () => {
    expect(splitTwoColumns(['todo', 'reels', 'preview', 'today'])).toEqual([
      ['todo', 'preview'],
      ['reels', 'today'],
    ]);
    expect(splitTwoColumns(['a'])).toEqual([['a'], []]);
  });
});
