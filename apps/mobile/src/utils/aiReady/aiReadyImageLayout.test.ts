import { describe, expect, it } from 'vitest';
import {
  AI_READY_IMAGE_MAX_VH,
  AI_READY_PHOTO_ASPECT,
  AI_READY_REEL_ASPECT,
  aiReadyBeforeInsetSize,
  aiReadyImageAreaHeight,
  aiReadyMaxImageHeight,
  containedImageRect,
} from './aiReadyImageLayout';

describe('aiReadyImageAreaHeight', () => {
  const viewportHeight = 800;
  const cap = aiReadyMaxImageHeight(viewportHeight);

  it('is 70% of the viewport at the cap', () => {
    expect(cap).toBe(Math.round(800 * AI_READY_IMAGE_MAX_VH));
    expect(cap).toBe(560);
  });

  it('uses the full card width and the photo aspect when under the cap', () => {
    expect(
      aiReadyImageAreaHeight({
        cardWidth: 360,
        aspect: AI_READY_PHOTO_ASPECT,
        viewportHeight,
      })
    ).toBe(270);
  });

  it('gives a wide photo a short, uncropped area (no fixed banner height)', () => {
    expect(
      aiReadyImageAreaHeight({
        cardWidth: 360,
        aspect: 2.4,
        viewportHeight,
      })
    ).toBe(150);
  });

  it('caps a tall photo at 70% of the viewport instead of growing with the ratio', () => {
    const uncapped = Math.round(360 / AI_READY_REEL_ASPECT);
    expect(uncapped).toBeGreaterThan(cap);
    expect(
      aiReadyImageAreaHeight({
        cardWidth: 360,
        aspect: AI_READY_REEL_ASPECT,
        viewportHeight,
      })
    ).toBe(cap);
  });

  it('keeps the Before inset modest on short photos and capped on tall ones', () => {
    expect(aiReadyBeforeInsetSize(150)).toBe(48);
    expect(aiReadyBeforeInsetSize(270)).toBe(59);
    expect(aiReadyBeforeInsetSize(560)).toBe(64);
  });

  it('places a wide photo in the middle of a tall reserved carousel area', () => {
    const rect = containedImageRect({ wrapWidth: 360, wrapHeight: 560, aspect: 2 });
    expect(rect.width).toBe(360);
    expect(rect.height).toBe(180);
    expect(rect.x).toBe(0);
    expect(rect.y).toBe(190);
  });
});
