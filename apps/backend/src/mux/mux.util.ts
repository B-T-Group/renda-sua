import { createHmac, timingSafeEqual } from 'crypto';

export type MuxIngestStage = 'ingest' | 'clip' | 'backfill';

export interface MuxPassthrough {
  reelId: string;
  stage: MuxIngestStage;
  sourceAssetId?: string;
}

export const MUX_MAX_DIRECT_DURATION_SECONDS = 30.5;
export const MUX_CLIP_END_SECONDS = 30;
export const MUX_MAX_UPLOAD_DURATION_SECONDS = 120.5;
export const MUX_WEBHOOK_TOLERANCE_SECONDS = 300;

/** 720p max adaptive HLS playback URL for Mux Video Basic reels. */
export function buildMuxPlaybackUrl(playbackId: string): string {
  return `https://stream.mux.com/${playbackId}.m3u8?max_resolution=720p`;
}

/** Smart-cropped JPEG poster thumbnail URL from Mux Image API. */
export function buildMuxThumbnailUrl(
  playbackId: string,
  options?: { width?: number; time?: number; fitMode?: string }
): string {
  const params = new URLSearchParams();
  if (typeof options?.time === 'number' && Number.isFinite(options.time)) {
    const rounded = Math.max(0, Math.round(options.time * 100) / 100);
    params.set('time', String(rounded));
  }
  params.set('width', String(options?.width ?? 640));
  if (options?.fitMode) {
    params.set('fit_mode', options.fitMode);
  }
  return `https://image.mux.com/${playbackId}/thumbnail.jpg?${params.toString()}`;
}

/**
 * Generates 4 evenly spaced JPEG frame URLs from Mux's instant thumbnail API
 * for Bedrock visual moderation of Mux-hosted reels.
 */
export function buildMuxModerationFrameUrls(
  playbackId: string,
  durationMs?: number | null
): string[] {
  const durationSec =
    typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0
      ? durationMs / 1000
      : null;

  const timestamps = durationSec
    ? [0.15, 0.4, 0.65, 0.85].map(
        (ratio) => Math.round(durationSec * ratio * 100) / 100
      )
    : [0, 2, 4, 6];

  return timestamps.map((time) =>
    buildMuxThumbnailUrl(playbackId, { time, width: 640 })
  );
}

export function serializeMuxPassthrough(payload: MuxPassthrough): string {
  return JSON.stringify(payload);
}

export function parseMuxPassthrough(
  passthrough?: string | null
): MuxPassthrough | null {
  if (!passthrough || typeof passthrough !== 'string') return null;
  try {
    const parsed = JSON.parse(passthrough) as Partial<MuxPassthrough>;
    if (
      typeof parsed.reelId !== 'string' ||
      !parsed.reelId.trim() ||
      (parsed.stage !== 'ingest' &&
        parsed.stage !== 'clip' &&
        parsed.stage !== 'backfill')
    ) {
      return null;
    }
    return {
      reelId: parsed.reelId.trim(),
      stage: parsed.stage,
      ...(typeof parsed.sourceAssetId === 'string' && parsed.sourceAssetId.trim()
        ? { sourceAssetId: parsed.sourceAssetId.trim() }
        : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Verifies the Mux-Signature webhook header (`t=<unix_ts>,v1=<hmac_sha256_hex>`).
 * Supports multiple `v1=` signatures for signing secret rotation and enforces
 * a timestamp tolerance window (default 5 minutes) with constant-time comparison.
 */
export function verifyMuxWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  secret: string | undefined,
  toleranceSeconds = MUX_WEBHOOK_TOLERANCE_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000)
): boolean {
  if (!signatureHeader || !secret) return false;

  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const value = part.slice(eqIndex + 1).trim();
    if (!value) continue;
    if (key === 't') {
      const parsed = Number(value);
      if (Number.isInteger(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === 'v1') {
      signatures.push(value);
    }
  }

  if (timestamp === null || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;

  const bodyString = Buffer.isBuffer(rawBody)
    ? rawBody.toString('utf8')
    : rawBody;
  const signedPayload = `${timestamp}.${bodyString}`;
  const expectedHex = createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const candidate of signatures) {
    if (!/^[0-9a-fA-F]+$/.test(candidate)) continue;
    const candidateBuf = Buffer.from(candidate, 'hex');
    if (
      candidateBuf.length === expectedBuf.length &&
      timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return true;
    }
  }

  return false;
}
