/**
 * HEIC/HEIF -> JPEG conversion for item photos. sharp's prebuilt libheif only reads AVIF, so
 * HEVC-coded HEIC files are decoded with heic-convert (libheif WASM, loaded lazily on first use).
 */
import sharp from 'sharp';
import { THUMBNAIL_MAX_SOURCE_PIXELS } from './image-thumbnails.types';

const HEIC_BRANDS = new Set(['heic', 'heix', 'heif', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs']);
const GENERIC_BRANDS = new Set(['mif1', 'msf1']);

/** True when the bytes are an ISO-BMFF file branded as HEIC/HEIF (not AVIF, which sharp reads). */
export function isHeicBuffer(buf: Buffer): boolean {
  if (buf.length < 16 || buf.toString('latin1', 4, 8) !== 'ftyp') return false;
  const major = buf.toString('latin1', 8, 12);
  if (HEIC_BRANDS.has(major)) return true;
  if (!GENERIC_BRANDS.has(major)) return false;
  const boxSize = Math.min(buf.readUInt32BE(0), buf.length);
  let avif = false;
  let heic = false;
  for (let o = 16; o + 4 <= boxSize; o += 4) {
    const b = buf.toString('latin1', o, o + 4);
    if (b === 'avif' || b === 'avis') avif = true;
    if (HEIC_BRANDS.has(b)) heic = true;
  }
  return heic && !avif;
}

let converter: Promise<typeof import('heic-convert')> | null = null;
async function loadConverter() {
  converter ??= import('heic-convert').then((m: any) => m.default ?? m);
  return converter;
}

/**
 * Converts HEIC bytes to an orientation-corrected JPEG. Returns null when the bytes are not HEIC.
 * Throws when the file is HEIC but cannot be decoded.
 */
export async function convertHeicToJpeg(buf: Buffer, quality = 0.9): Promise<Buffer | null> {
  if (!isHeicBuffer(buf)) return null;
  const convert = await loadConverter();
  const out = await (convert as any)({ buffer: buf, format: 'JPEG', quality });
  // Apply EXIF orientation and normalise to a plain JPEG that every client can show.
  return sharp(Buffer.from(out), { limitInputPixels: THUMBNAIL_MAX_SOURCE_PIXELS })
    .rotate()
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
}
