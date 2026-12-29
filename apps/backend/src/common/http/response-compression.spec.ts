import express from 'express';
import { readFileSync } from 'fs';
import { createServer, type Server } from 'http';
import { join } from 'path';
import { brotliDecompressSync, gunzipSync } from 'zlib';
import {
  createResponseCompression,
  RESPONSE_COMPRESSION_THRESHOLD_BYTES,
} from './response-compression';

interface Result {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

function request(
  server: Server,
  path: string,
  acceptEncoding?: string,
  extraHeaders: Record<string, string> = {}
): Promise<Result> {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return new Promise((resolve, reject) => {
    const http = require('http') as typeof import('http');
    const req = http.request(
      {
        port,
        path,
        headers: {
          ...(acceptEncoding ? { 'Accept-Encoding': acceptEncoding } : {}),
          ...extraHeaders,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: Object.fromEntries(
              Object.entries(res.headers).map(([k, v]) => [k, String(v)])
            ),
            body: Buffer.concat(chunks),
          })
        );
      }
    );
    req.on('error', reject);
    req.end();
  });
}

const bigJson = {
  success: true,
  data: Array.from({ length: 60 }, (_, i) => ({
    id: `item-${i}`,
    name: `Catalog item number ${i}`,
    description: 'A repeated description that compresses well. '.repeat(4),
  })),
};

describe('response compression', () => {
  let server: Server;

  beforeAll(async () => {
    const app = express();
    app.use(createResponseCompression());
    app.get('/big', (_req, res) => {
      res.json(bigJson);
    });
    app.get('/small', (_req, res) => {
      res.json({ ok: true });
    });
    app.get('/pdf', (_req, res) => {
      res.setHeader('Content-Type', 'application/pdf');
      res.end(Buffer.alloc(4096, 1));
    });
    app.get('/image', (_req, res) => {
      res.setHeader('Content-Type', 'image/jpeg');
      res.end(Buffer.alloc(4096, 1));
    });
    app.get('/sse', (_req, res) => {
      res.setHeader('Content-Type', 'text/event-stream');
      res.end(`data: ${'x'.repeat(4096)}\n\n`);
    });
    app.get('/no-transform', (_req, res) => {
      res.setHeader('Cache-Control', 'no-transform');
      res.json(bigJson);
    });
    app.get('/already-encoded', (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Encoding', 'gzip');
      res.end(Buffer.from(JSON.stringify(bigJson)));
    });
    app.get('/csv', (_req, res) => {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.send('a,b,c\n'.repeat(500));
    });
    await new Promise<void>((resolve) => {
      server = createServer(app).listen(0, resolve);
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('gzips a large JSON response when the client accepts gzip', async () => {
    const res = await request(server, '/big', 'gzip');
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers['vary']).toContain('Accept-Encoding');
    expect(JSON.parse(gunzipSync(res.body).toString())).toEqual(bigJson);
    expect(res.body.length).toBeLessThan(JSON.stringify(bigJson).length / 2);
  });

  it('prefers brotli when the client accepts br and gzip', async () => {
    const res = await request(server, '/big', 'gzip, deflate, br');
    expect(res.headers['content-encoding']).toBe('br');
    expect(JSON.parse(brotliDecompressSync(res.body).toString())).toEqual(bigJson);
  });

  it('compresses CSV exports', async () => {
    const res = await request(server, '/csv', 'gzip');
    expect(res.headers['content-encoding']).toBe('gzip');
  });

  it('leaves the body uncompressed when the client does not accept encodings', async () => {
    const res = await request(server, '/big');
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(JSON.parse(res.body.toString())).toEqual(bigJson);
  });

  it('does not compress responses below the ~1 KB threshold', async () => {
    expect(RESPONSE_COMPRESSION_THRESHOLD_BYTES).toBe(1024);
    const res = await request(server, '/small', 'gzip, br');
    expect(res.headers['content-encoding']).toBeUndefined();
  });

  it.each(['/pdf', '/image'])('does not compress binary downloads (%s)', async (path) => {
    const res = await request(server, path, 'gzip, br');
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.body.length).toBe(4096);
  });

  it('does not compress event streams', async () => {
    const res = await request(server, '/sse', 'gzip, br');
    expect(res.headers['content-encoding']).toBeUndefined();
  });

  it('honours Cache-Control: no-transform and X-No-Compression', async () => {
    const a = await request(server, '/no-transform', 'gzip');
    expect(a.headers['content-encoding']).toBeUndefined();
    const b = await request(server, '/big', 'gzip', { 'X-No-Compression': '1' });
    expect(b.headers['content-encoding']).toBeUndefined();
  });

  it('never compresses an already encoded response twice', async () => {
    const res = await request(server, '/already-encoded', 'gzip, br');
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.body.toString()).toBe(JSON.stringify(bigJson));
  });

  it('is wired into main.ts after the body parsers', () => {
    const main = readFileSync(join(__dirname, '..', '..', 'main.ts'), 'utf8');
    const parsers = main.indexOf('app.use(cookieParser());');
    const compress = main.indexOf('app.use(createResponseCompression());');
    expect(parsers).toBeGreaterThan(-1);
    expect(compress).toBeGreaterThan(parsers);
  });
});
