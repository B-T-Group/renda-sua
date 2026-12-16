import { describe, expect, it } from 'vitest';
import { homeSkeletonVisible } from './businessHomeReveal';

const base = { revealed: false, blocking: false, pending: false, expired: false };

describe('homeSkeletonVisible', () => {
  it('shows the skeleton while the core data has never loaded', () => {
    expect(homeSkeletonVisible({ ...base, blocking: true })).toBe(true);
  });

  it('keeps the skeleton while secondary inputs are unknown, so banners do not pop in', () => {
    expect(homeSkeletonVisible({ ...base, pending: true })).toBe(true);
  });

  it('shows the content once everything is known', () => {
    expect(homeSkeletonVisible(base)).toBe(false);
  });

  it('gives up waiting on secondary inputs after the grace period', () => {
    expect(homeSkeletonVisible({ ...base, pending: true, expired: true })).toBe(false);
  });

  it('the grace period never hides a missing core load', () => {
    expect(homeSkeletonVisible({ ...base, blocking: true, expired: true })).toBe(true);
  });

  it('never brings the skeleton back after the first reveal (refresh keeps content)', () => {
    expect(homeSkeletonVisible({ revealed: true, blocking: true, pending: true, expired: false })).toBe(false);
  });
});
