import compression from 'compression';
import type { Request, RequestHandler, Response } from 'express';

/** Compress responses larger than ~1 KB. Smaller bodies gain little and pay CPU + framing overhead. */
export const RESPONSE_COMPRESSION_THRESHOLD_BYTES = 1024;

/**
 * Response compression (gzip / brotli / deflate, negotiated from Accept-Encoding) for the API.
 *
 * Skipped when:
 * - the response is already encoded (never compress twice);
 * - the response is a stream (`text/event-stream`) or the handler asked not to be transformed
 *   (`Cache-Control: no-transform`, `X-No-Compression`);
 * - the content type is not compressible (PDF, images, audio, video, zip...).
 *
 * Request bodies are untouched, so webhook routes that read the raw body for signature
 * verification keep working.
 */
export function shouldCompressResponse(req: Request, res: Response): boolean {
  if (req.headers['x-no-compression']) return false;
  const type = String(res.getHeader('Content-Type') ?? '').toLowerCase();
  if (type.includes('text/event-stream')) return false;
  return compression.filter(req, res);
}

export function createResponseCompression(): RequestHandler {
  return compression({
    threshold: RESPONSE_COMPRESSION_THRESHOLD_BYTES,
    filter: shouldCompressResponse,
  });
}
