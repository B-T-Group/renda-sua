import { createHmac } from 'crypto';
import {
  buildMuxModerationFrameUrls,
  buildMuxPlaybackUrl,
  buildMuxThumbnailUrl,
  parseMuxPassthrough,
  serializeMuxPassthrough,
  verifyMuxWebhookSignature,
} from './mux.util';

describe('mux.util', () => {
  describe('URL builders', () => {
    it('builds 720p max HLS playback URL', () => {
      expect(buildMuxPlaybackUrl('play123')).toBe(
        'https://stream.mux.com/play123.m3u8?max_resolution=720p'
      );
    });

    it('builds smart-cropped poster thumbnail URL', () => {
      expect(
        buildMuxThumbnailUrl('play123', { width: 640, fitMode: 'smartcrop' })
      ).toBe(
        'https://image.mux.com/play123/thumbnail.jpg?width=640&fit_mode=smartcrop'
      );
    });

    it('generates 4 evenly spaced moderation frame URLs for known duration', () => {
      const frames = buildMuxModerationFrameUrls('play123', 20_000);
      expect(frames).toEqual([
        'https://image.mux.com/play123/thumbnail.jpg?time=3&width=640',
        'https://image.mux.com/play123/thumbnail.jpg?time=8&width=640',
        'https://image.mux.com/play123/thumbnail.jpg?time=13&width=640',
        'https://image.mux.com/play123/thumbnail.jpg?time=17&width=640',
      ]);
    });

    it('falls back to default timestamps when duration is missing', () => {
      const frames = buildMuxModerationFrameUrls('play123', null);
      expect(frames).toEqual([
        'https://image.mux.com/play123/thumbnail.jpg?time=0&width=640',
        'https://image.mux.com/play123/thumbnail.jpg?time=2&width=640',
        'https://image.mux.com/play123/thumbnail.jpg?time=4&width=640',
        'https://image.mux.com/play123/thumbnail.jpg?time=6&width=640',
      ]);
    });
  });

  describe('passthrough serialization', () => {
    it('round-trips valid passthrough payloads', () => {
      const raw = serializeMuxPassthrough({
        reelId: 'reel-1',
        stage: 'clip',
        sourceAssetId: 'src-1',
      });
      expect(parseMuxPassthrough(raw)).toEqual({
        reelId: 'reel-1',
        stage: 'clip',
        sourceAssetId: 'src-1',
      });
    });

    it('returns null for malformed or unknown stage payloads', () => {
      expect(parseMuxPassthrough(null)).toBeNull();
      expect(parseMuxPassthrough('not-json')).toBeNull();
      expect(
        parseMuxPassthrough(JSON.stringify({ reelId: 'r1', stage: 'other' }))
      ).toBeNull();
    });
  });

  describe('verifyMuxWebhookSignature', () => {
    const secret = 'whsec_test_mux_secret';
    const rawBody = Buffer.from(
      JSON.stringify({ type: 'video.asset.ready', data: { id: 'asset-1' } }),
      'utf8'
    );
    const now = 1_700_000_000;

    function sign(ts: number, body: Buffer | string, key = secret): string {
      const str = Buffer.isBuffer(body) ? body.toString('utf8') : body;
      const sig = createHmac('sha256', key)
        .update(`${ts}.${str}`, 'utf8')
        .digest('hex');
      return `t=${ts},v1=${sig}`;
    }

    it('accepts a valid signature within tolerance', () => {
      const header = sign(now - 30, rawBody);
      expect(
        verifyMuxWebhookSignature(rawBody, header, secret, 300, now)
      ).toBe(true);
    });

    it('supports multiple v1 signatures during secret rotation', () => {
      const validSig = createHmac('sha256', secret)
        .update(`${now}.${rawBody.toString('utf8')}`, 'utf8')
        .digest('hex');
      const header = `t=${now},v1=deadbeef,v1=${validSig}`;
      expect(
        verifyMuxWebhookSignature(rawBody, header, secret, 300, now)
      ).toBe(true);
    });

    it('rejects tampered body or wrong secret', () => {
      const header = sign(now, rawBody, 'wrong-secret');
      expect(
        verifyMuxWebhookSignature(rawBody, header, secret, 300, now)
      ).toBe(false);
    });

    it('rejects expired timestamps outside tolerance', () => {
      const header = sign(now - 301, rawBody);
      expect(
        verifyMuxWebhookSignature(rawBody, header, secret, 300, now)
      ).toBe(false);
    });

    it('rejects missing header or missing secret', () => {
      const header = sign(now, rawBody);
      expect(verifyMuxWebhookSignature(rawBody, undefined, secret, 300, now)).toBe(false);
      expect(verifyMuxWebhookSignature(rawBody, header, '', 300, now)).toBe(false);
    });
  });
});
