import { readFileSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';
import { convertHeicToJpeg, isHeicBuffer } from './heic-convert.util';
import { detectWashedOut, measurePhoto, photoIssues, photoRecordRow, rankPhotoScore, scorePhoto } from './photo-quality-scorer';
import { aiPhotoRankScore, parseAiPhotoQuality, recordAiPhotoQuality } from './photo-quality-ai.util';
import { loadSellerPhotoQuality, toSellerPhotoQuality } from './photo-quality-seller';
import { HeicConversionService } from './heic-conversion.service';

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
    const m = await measurePhoto(await img((x, y) => (inC(x, y, 150) ? [253, 252, 253] : inC(x, y, 260) ? [232, 232, 232] : [150, 150, 150])));
    expect(m.washedOut).toBe(true);
    expect(photoIssues(m)).toContain('washed_out');
    expect(rankPhotoScore({ ...m, blurVariance: 500 })).toBe(100);
  });
  it('does not flag a flat white shape on a coloured graphic', async () => {
    const m = await measurePhoto(await img((x, y) => (inC(x, y, 140) ? [255, 255, 255] : [190, 190, 190])));
    expect(m.washedOut).toBe(false);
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

const BUCKET = 'rendasua-uploads';
const OLD = 'https://rendasua-uploads.s3.ca-central-1.amazonaws.com/businesses/b1/images/a.jpg';
const wrap = (result: any) => ({ catalog_photo_queue: [{ result }] });

describe('HEIC', () => {
  jest.setTimeout(30_000);
  const heic = readFileSync(join(__dirname, 'fixtures/example.heic'));
  const brand = (major: string, compat: string) => {
    const b = Buffer.alloc(24); b.writeUInt32BE(24, 0); b.write('ftyp' + major, 4, 'latin1'); b.write(compat, 16, 'latin1'); return b;
  };
  it('detects HEIC by its bytes', async () => {
    expect(isHeicBuffer(heic)).toBe(true);
    expect(isHeicBuffer(brand('mif1', 'heic'))).toBe(true);
    expect(isHeicBuffer(brand('mif1', 'avif'))).toBe(false);
    expect(isHeicBuffer(brand('avif', 'mif1'))).toBe(false);
    expect(isHeicBuffer(await img(() => [10, 20, 30]))).toBe(false);
    await expect(convertHeicToJpeg(Buffer.concat([brand('heic', 'mif1'), Buffer.alloc(64)]))).rejects.toThrow();
  });

  const service = (affected = 1) => {
    const send = jest.fn(async () => ({}));
    const hasura = {
      executeQuery: jest.fn(async () => ({ item_images_by_pk: { id: '1', image_url: OLD, business_id: 'b1', original_image_url: OLD } })),
      executeMutation: jest.fn(async () => ({ update_item_images: { affected_rows: affected } })),
    };
    const thumbs = { enqueueGeneration: jest.fn(async () => undefined) };
    const s = new HeicConversionService(hasura as any, { getDefaultBucketName: () => BUCKET, getS3Client: () => ({ send }) } as any, thumbs as any);
    return { s, send, hasura, thumbs };
  };
  const get = (async () => new Response(new Uint8Array(heic))) as any;

  it('rewrites a HEIC stored as .jpg and scores the new JPEG', async () => {
    expect((await scorePhoto({ id: '1', url: OLD }, BUCKET, get)).status).toBe('failed');
    const { s, send, hasura, thumbs } = service();
    const r = await scorePhoto({ id: '1', url: OLD }, BUCKET, get, s.normalize);
    const set = (hasura.executeMutation.mock.calls[0] as any)[1].set;
    expect(set).toMatchObject({ format: 'jpeg', original_image_url: set.image_url, thumbnail_status: 'pending' });
    expect(set.s3_key).toMatch(/^businesses\/b1\/images\/heic-.*\.jpg$/);
    expect((await sharp((send.mock.calls[0] as any)[0].input.Body).metadata()).format).toBe('jpeg');
    expect(thumbs.enqueueGeneration).toHaveBeenCalledWith('item_image', '1');
    expect(photoRecordRow(r)).toMatchObject({ id: '1', url: set.image_url, status: 'scored', converted_from: OLD, washed_out: expect.any(Boolean) });
  });
  it('leaves other formats untouched', async () => {
    const { s, hasura } = service();
    expect(await s.normalize({ id: '1', url: OLD }, await img(() => [1, 2, 3]))).toBeNull();
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });
  it('still scores decoded pixels when a concurrent replacement wins the URL lock', async () => {
    const { s, send, hasura, thumbs } = service(0);
    const r = await scorePhoto({ id: '1', url: OLD }, BUCKET, get, s.normalize);
    expect(send).toHaveBeenCalled();
    expect(hasura.executeMutation).toHaveBeenCalled();
    expect(thumbs.enqueueGeneration).not.toHaveBeenCalled();
    expect(r).toMatchObject({ id: '1', url: OLD, status: 'scored' });
    expect(photoRecordRow(r).converted_from).toBeUndefined();
  });
  it('still scores decoded pixels when the JPEG write-back throws', async () => {
    const { s, hasura } = service();
    hasura.executeMutation.mockRejectedValue(new Error('s3 down'));
    const r = await scorePhoto({ id: '1', url: OLD }, BUCKET, get, s.normalize);
    expect(r).toMatchObject({ id: '1', url: OLD, status: 'scored' });
  });
});

describe('AI photo verdict', () => {
  it('keeps only shown ids and derives issues', () => {
    const out = parseAiPhotoQuality([
      { imageId: 'a', contentScore: 140, imageKind: 'screenshot', productFraming: 'small' },
      { imageId: 'b', contentScore: '55', productFraming: 'good', background: 'busy', imageKind: 'real_photo' },
      { imageId: 'zzz', contentScore: 10, productFraming: 'small' },
      { imageId: 'c', contentScore: 0 },
      { imageId: 'd', productFraming: 'small' },
    ], ['a', 'b', 'c', 'd']);
    expect(out).toEqual([
      expect.objectContaining({ imageId: 'a', contentScore: 100, issues: ['screenshot', 'product_small'] }),
      expect.objectContaining({ imageId: 'b', contentScore: 55, issues: [] }),
    ]);
    expect(out.map(aiPhotoRankScore)).toEqual([60, 100]);
    expect(aiPhotoRankScore({ issues: ['off_center'] })).toBe(80);
    expect(parseAiPhotoQuality(undefined, ['a'])).toEqual([]);
    expect(parseAiPhotoQuality([{ imageId: 'a', productFraming: 'small' }], [])).toEqual([]);
  });
  it('drops a fourth image, duplicates, score-only rows, and treats busy as not distracting', () => {
    const shown = ['a', 'b', 'c', 'd'];
    expect(parseAiPhotoQuality([{ imageId: 'd', imageKind: 'collage' }], shown)).toEqual([]);
    expect(parseAiPhotoQuality([
      { imageId: 'a', imageKind: 'text_overlay' },
      { imageId: 'a', imageKind: 'screenshot' },
      { imageId: 'b', contentScore: 40 },
      { imageId: 'c', background: 'distracting', imageKind: 'real_photo', reason: '  clutter  ' },
    ], shown)).toEqual([
      expect.objectContaining({ imageId: 'a', issues: ['text_overlay'] }),
      expect.objectContaining({ imageId: 'c', issues: ['busy_background'], reason: 'clutter' }),
    ]);
    expect(aiPhotoRankScore({ issues: ['text_overlay'] })).toBe(60);
    expect(aiPhotoRankScore({ issues: ['busy_background'] })).toBe(70);
  });
  it('records against the judged file only and swallows errors', async () => {
    const v = [{ imageId: 'a', contentScore: 50, issues: ['busy_background' as const] }, { imageId: 'x', contentScore: 0, issues: [] }];
    const mutate = jest.fn(async () => wrap({ recorded: 1 }));
    expect(await recordAiPhotoQuality(mutate, v, new Map([['a', 'u']]))).toBe(1);
    expect((mutate.mock.calls[0] as any)[1].args.rows).toEqual([expect.objectContaining({ id: 'a', url: 'u', score: 70 })]);
    expect(await recordAiPhotoQuality(async () => { throw new Error('down'); }, v, new Map([['a', 'u']]))).toBe(0);
  });
});

describe('seller view', () => {
  const row = { id: 'm', url: 'u1', status: 'scored', score: 20, blur_variance: 20, brightness: 30, width: 300, height: 900, washed_out: true, ai_content_score: 70, ai_issues: { issues: ['busy_background', 'x'] } } as any;
  const pending = { ...row, id: 'g', url: 'u2', status: 'pending', score: null, blur_variance: null, ai_issues: null };
  it('maps issues in order', () => {
    const out = toSellerPhotoQuality([row, pending, { ...pending, id: 'n', status: null }]);
    expect(out[0]).toMatchObject({ imageId: 'm', isMain: true, status: 'scored', issues: ['blurry', 'dark', 'low_resolution', 'washed_out'], aiIssues: ['busy_background'] });
    expect(out[0]).not.toHaveProperty('reason');
    expect(JSON.stringify(out[0])).not.toContain('price');
    expect(out[1]).toMatchObject({ imageId: 'g', isMain: false, status: 'pending', issues: [] });
    expect(out[2].status).toBe('unavailable');
  });
  it('measures pending photos inline and gives up after the budget', async () => {
    const mutate = jest.fn(async (_q: string, v: any) => wrap(v.args.op === 'seller_view' ? { rows: [{ ...pending }] } : { recorded: 1 }));
    const score = async (j: any) => ({ ...j, status: 'scored' as const, score: 60, metrics: { width: 900, height: 900, blurVariance: 10, brightness: 120, washedOut: false } });
    expect((await loadSellerPhotoQuality(mutate, 'i', score))[0]).toMatchObject({ status: 'scored', score: 60, issues: ['blurry'] });
    expect(mutate).toHaveBeenCalledTimes(2);
    expect((await loadSellerPhotoQuality(mutate, 'i', () => new Promise(() => undefined), 10))[0].status).toBe('pending');
    expect(await loadSellerPhotoQuality(async () => { throw new Error('x'); }, 'i')).toEqual([]);
  });
});
