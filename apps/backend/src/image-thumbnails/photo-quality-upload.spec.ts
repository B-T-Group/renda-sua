import { readFileSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';
import { convertHeicToJpeg, isHeicBuffer } from './heic-convert.util';
import { detectWashedOut, measurePhoto, photoIssues, photoRecordRow, rankPhotoScore, scorePhoto } from './photo-quality-scorer';
import { parseAiPhotoQuality } from './photo-quality-ai.util';
import { toSellerPhotoQuality } from './photo-quality-seller';

const W = 800;
async function img(fn: (x: number, y: number) => [number, number, number]) {
  const b = Buffer.alloc(W * W * 3);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const [r, g, bl] = fn(x, y);
    const i = (y * W + x) * 3;
    b[i] = r; b[i + 1] = g; b[i + 2] = bl;
  }
  return sharp(b, { raw: { width: W, height: W, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
}
const inC = (x: number, y: number, s: number) => Math.abs(x - W / 2) < s && Math.abs(y - W / 2) < s;

describe('washed-out warning (warning only)', () => {
  it('does not flag a product on a white background', async () => {
    const m = await measurePhoto(await img((x, y) => (inC(x, y, 220) ? [30 + (x % 40), 60, 180] : [252, 252, 252])));
    expect(m.washedOut).toBe(false);
    expect(rankPhotoScore(m)).toBe(100);
  });
  it('does not flag a white product on a white background', async () => {
    const m = await measurePhoto(await img((x, y) => (inC(x, y, 220) ? [250, 250, 248] : [255, 255, 255])));
    expect(m.washedOut).toBe(false);
  });
  it('flags a washed-out product on a non-white background without changing the score', async () => {
    const m = await measurePhoto(await img((x, y) => (inC(x, y, 250) ? [252, 250, 251] : [150, 150, 150])));
    expect(m.washedOut).toBe(true);
    expect(photoIssues(m)).toContain('washed_out');
    expect(rankPhotoScore({ ...m, blurVariance: 500 })).toBe(100);
  });
  it('returns false for tiny images', () => {
    expect(detectWashedOut(new Uint8Array(16).fill(255), 4, 4)).toBe(false);
  });
});

it('applies EXIF orientation before measuring (scorer version 3)', async () => {
  const base = await img((x, y) => [(x * 7) % 200 + 20, (y * 3) % 180 + 30, 90]);
  const rotated = await sharp(base).resize(800, 400).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const m = await measurePhoto(rotated);
  expect([m.width, m.height]).toEqual([400, 800]);
});

it('detects and converts HEIC to JPEG that sharp can score', async () => {
  const heic = readFileSync(join(__dirname, 'fixtures/example.heic'));
  expect(isHeicBuffer(heic)).toBe(true);
  expect(isHeicBuffer(await img(() => [10, 20, 30]))).toBe(false);
  const jpeg = await convertHeicToJpeg(heic);
  expect((await sharp(jpeg!).metadata()).format).toBe('jpeg');
  const url = 'https://rendasua-uploads.s3.ca-central-1.amazonaws.com/a.jpg';
  const get = (async () => new Response(new Uint8Array(heic))) as any;
  expect((await scorePhoto({ id: '1', url }, 'rendasua-uploads', get)).status).toBe('failed');
  const scored = await scorePhoto({ id: '1', url }, 'rendasua-uploads', get, convertHeicToJpeg);
  expect(scored.status).toBe('scored');
  expect(photoRecordRow(scored)).toMatchObject({ id: '1', status: 'scored', washed_out: expect.any(Boolean) });
});

describe('AI photo verdict parsing', () => {
  it('validates, clamps and drops unknown ids', () => {
    const out = parseAiPhotoQuality([
      { imageId: 'a', contentScore: 140, issues: ['screenshot', 'nope'] },
      { imageId: 'b', contentScore: '55', productFraming: 'small' },
      { imageId: 'zzz', contentScore: 10 },
      { imageId: 'c' },
    ], ['a', 'b', 'c']);
    expect(out).toEqual([
      expect.objectContaining({ imageId: 'a', contentScore: 100, issues: ['screenshot'] }),
      expect.objectContaining({ imageId: 'b', contentScore: 55, productFraming: 'small' }),
    ]);
    expect(parseAiPhotoQuality(undefined)).toEqual([]);
  });
});

it('builds the seller view with issues and main photo first', () => {
  const rows = [
    { id: 'g', url: 'u2', item_id: 'i', image_type: 'gallery', display_order: 1, status: 'pending', score: null, blur_variance: null, brightness: null, width: null, height: null, washed_out: null, ai_content_score: null, ai_issues: null, converted_from: null },
    { id: 'm', url: 'u1', item_id: 'i', image_type: 'main', display_order: 0, status: 'scored', score: 60, blur_variance: 20, brightness: 30, width: 300, height: 900, washed_out: true, ai_content_score: 45, ai_issues: { issues: ['busy_background'] }, converted_from: 'old' },
  ] as any;
  const out = toSellerPhotoQuality(rows);
  expect(out[0]).toMatchObject({ imageId: 'm', isMain: true, status: 'scored', issues: ['blurry', 'dark', 'low_resolution', 'washed_out'], aiIssues: ['busy_background'], convertedFromHeic: true });
  expect(out[1]).toMatchObject({ imageId: 'g', isMain: false, status: 'pending', issues: [] });
});
