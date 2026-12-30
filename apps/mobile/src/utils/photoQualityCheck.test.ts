import { describe, expect, it } from 'vitest';
import {
  computeLaplacianVariance,
  detectWashedOut,
  evaluatePhotoMetrics,
  scorePhotoMetrics,
} from './photoQualityCheck';

describe('photoQualityCheck (on-phone parity with backend)', () => {
  it('flags blurry when Laplacian variance < 100', () => {
    const flat = new Uint8Array(16 * 16).fill(128);
    expect(computeLaplacianVariance(flat, 16, 16)).toBe(0);
    const res = evaluatePhotoMetrics({
      width: 1000,
      height: 1000,
      blurVariance: 50,
      brightness: 128,
      washedOut: false,
    });
    expect(res.issues).toContain('blurry');
    expect(res.score).toBe(60);
  });

  it('flags dark when brightness < 40', () => {
    const res = evaluatePhotoMetrics({
      width: 1000,
      height: 1000,
      blurVariance: 300,
      brightness: 25,
      washedOut: false,
    });
    expect(res.issues).toContain('dark');
    expect(res.score).toBe(60);
  });

  it('ramps resolution penalty from 0 at 400px to 20 at <= 224px', () => {
    expect(
      scorePhotoMetrics({ width: 400, height: 800, blurVariance: 300, brightness: 128, washedOut: false })
    ).toBe(100);
    expect(
      scorePhotoMetrics({ width: 224, height: 800, blurVariance: 300, brightness: 128, washedOut: false })
    ).toBe(80);
  });

  it('detects washed-out central highlights on a dark border', () => {
    const w = 40;
    const h = 40;
    const gray = new Uint8Array(w * h).fill(60);
    for (let y = 10; y < 30; y++) {
      for (let x = 10; x < 30; x++) {
        // Mix of clipped (>=250) and near-white (230) so fade rule passes
        gray[y * w + x] = (x + y) % 2 === 0 ? 254 : 232;
      }
    }
    expect(detectWashedOut(gray, w, h)).toBe(true);
  });
});
