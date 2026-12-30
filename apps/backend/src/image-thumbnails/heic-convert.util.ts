/**
 * HEIC/HEIF -> JPEG conversion for item photos. sharp's prebuilt libheif only reads AVIF, so
 * HEVC-coded HEIC files are decoded with heic-decode, the libheif WASM decoder behind heic-convert.
 * Decoding is slow and synchronous, so it runs in a short-lived worker thread, one file at a time.
 */
import { Worker } from 'worker_threads';
import sharp from 'sharp';
import { THUMBNAIL_MAX_SOURCE_BYTES, THUMBNAIL_MAX_SOURCE_PIXELS } from './image-thumbnails.types';

/** Brands the bundled decoder accepts. */
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx']);
const GENERIC_BRANDS = new Set(['mif1', 'msf1']);
const DECODE_TIMEOUT_MS = 60_000;
/** Longest side of the stored JPEG. Keeps the file well under the 10 MB source limit. */
export const HEIC_JPEG_MAX_SIDE = 4096;

/** True when the bytes are an ISO-BMFF file branded as HEIC/HEIF (not AVIF, which sharp reads). */
export function isHeicBuffer(buf: Buffer): boolean {
  if (buf.length < 16 || buf.toString('latin1', 4, 8) !== 'ftyp') return false;
  const major = buf.toString('latin1', 8, 12);
  if (HEIC_BRANDS.has(major)) return true;
  if (!GENERIC_BRANDS.has(major)) return false;
  const boxSize = Math.min(buf.readUInt32BE(0), buf.length, 256);
  for (let o = 16; o + 4 <= boxSize; o += 4) {
    const b = buf.toString('latin1', o, o + 4);
    if (b === 'avif' || b === 'avis') return false;
  }
  return true;
}

const WORKER_SRC = `
const { parentPort, workerData } = require('worker_threads');
(async () => {
  const decode = require(workerData.decoder);
  const images = await decode.all({ buffer: Buffer.from(workerData.bytes) });
  try {
    const img = images[0];
    if (!img || !(img.width > 0 && img.height > 0)) throw new Error('HEIF image not found');
    if (img.width * img.height > workerData.maxPixels) throw new Error('HEIC image exceeds the pixel limit');
    const { width, height, data } = await img.decode();
    parentPort.postMessage({ width, height, data }, [data.buffer]);
  } finally { images.dispose(); }
})().catch((e) => parentPort.postMessage({ error: String((e && e.message) || e) }));
`;

interface Decoded { width: number; height: number; data: Uint8ClampedArray }

function decodeOffThread(buf: Buffer): Promise<Decoded> {
  // Loaded lazily: the WASM decoder is only needed for the rare HEIC upload.
  const decoder = require.resolve('heic-decode');
  return new Promise((resolve, reject) => {
    const w = new Worker(WORKER_SRC, { eval: true, workerData: { decoder, bytes: buf, maxPixels: THUMBNAIL_MAX_SOURCE_PIXELS } });
    const done = (fn: () => void) => { clearTimeout(timer); void w.terminate(); fn(); };
    const timer = setTimeout(() => done(() => reject(new Error('HEIC decode timed out'))), DECODE_TIMEOUT_MS);
    w.once('message', (m) => done(() => (m.error ? reject(new Error(m.error)) : resolve(m))));
    w.once('error', (e) => done(() => reject(e)));
    w.once('exit', (code) => done(() => reject(new Error('HEIC decoder exited with ' + code))));
  });
}

let chain: Promise<unknown> = Promise.resolve();

/**
 * Converts HEIC bytes to an upright JPEG. Returns null when the bytes are not HEIC.
 * Throws when the file is HEIC but cannot be decoded. libheif applies the container rotation.
 */
export function convertHeicToJpeg(buf: Buffer): Promise<Buffer | null> {
  if (!isHeicBuffer(buf)) return Promise.resolve(null);
  const run = chain.then(async () => {
    const { width, height, data } = await decodeOffThread(buf);
    const raw = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const encode = (side: number, quality: number) =>
      sharp(raw, { raw: { width, height, channels: 4 } })
        .flatten({ background: '#ffffff' })
        .resize(side, side, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality })
        .toBuffer();
    const out = await encode(HEIC_JPEG_MAX_SIDE, 88);
    return out.length > THUMBNAIL_MAX_SOURCE_BYTES ? encode(2560, 80) : out;
  });
  chain = run.catch(() => undefined);
  return run;
}
