import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The alert player loops this file as-is, so it must stay a short PCM clip
 * with a quiet tail that leaves a gap between repeats.
 */
describe('order alert sound asset', () => {
  const buf = readFileSync(
    path.join(__dirname, '../../assets/sounds/order-alert.wav')
  );

  it('is a 16-bit PCM WAV that lasts 2 to 4 seconds', () => {
    expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
    expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
    expect(buf.readUInt16LE(20)).toBe(1);
    const channels = buf.readUInt16LE(22);
    const sampleRate = buf.readUInt32LE(24);
    expect(buf.readUInt16LE(34)).toBe(16);
    const dataAt = buf.indexOf('data', 12, 'ascii');
    const dataBytes = buf.readUInt32LE(dataAt + 4);
    const seconds = dataBytes / (sampleRate * channels * 2);
    expect(seconds).toBeGreaterThanOrEqual(2);
    expect(seconds).toBeLessThanOrEqual(4);
  });

  it('ends in near silence so repeats have a gap', () => {
    const dataAt = buf.indexOf('data', 12, 'ascii');
    const sampleRate = buf.readUInt32LE(24);
    const samples = (buf.readUInt32LE(dataAt + 4) / 2) | 0;
    const tail = Math.floor(sampleRate * 0.3);
    let peak = 0;
    for (let i = samples - tail; i < samples; i += 1) {
      peak = Math.max(peak, Math.abs(buf.readInt16LE(dataAt + 8 + i * 2)));
    }
    expect(peak).toBeLessThan(32768 * 0.01);
  });
});
