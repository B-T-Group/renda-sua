import { Client } from 'pg';
import { parse as parsePgConnection } from 'pg-connection-string';

export const RENTAL_QA_URL =
  process.env.RENTAL_QA_DATABASE_URL || 'postgres://rental_qa:rental_qa@127.0.0.1:5432/rental_qa';

export function assertDisposableQaDatabase(connectionString: string): void {
  const endpoint = pgEndpoint(connectionString);
  const local = isLocalPgHost(endpoint.host, endpoint.port);
  const optedIn = process.env.RENTAL_QA_ALLOW_DROP === '1';
  if (local && isQaDatabaseName(endpoint.database) && optedIn) return;
  throw new Error('Refusing to drop schema: RENTAL_QA_DATABASE_URL is not a disposable database');
}

function pgEndpoint(connectionString: string): { host: string; port: string; database: string } {
  const parsed = parsePgConnection(connectionString);
  return {
    host: String(parsed.host ?? ''),
    port: String(parsed.port ?? ''),
    database: String(parsed.database ?? ''),
  };
}

function isLocalPgHost(host: string, port: string): boolean {
  if (port !== '' && !/^\d+$/.test(port)) return false;
  const parts = host.split(',').map((part) => part.trim().replace(/^\[|\]$/g, '')).filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every((part) => part === 'localhost' || part === '127.0.0.1' || part === '::1');
}

function isQaDatabaseName(name: string): boolean {
  if (!name || name.toLowerCase() === 'postgres') return false;
  return /(^|[^a-z0-9])(qa|test)([^a-z0-9]|$)/i.test(name);
}

/**
 * Recreates `<qa database>_<suffix>` and returns its URL, so a spec that drops
 * `public` does not race other pg specs that Jest runs in parallel workers.
 */
export async function recreateScratchQaDatabase(suffix: string): Promise<string> {
  assertDisposableQaDatabase(RENTAL_QA_URL);
  const url = new URL(RENTAL_QA_URL);
  const name = `${url.pathname.replace(/^\//, '')}_${suffix}`;
  if (!/^[a-z0-9_]+$/i.test(name)) throw new Error(`Unsafe scratch database name: ${name}`);
  const admin = new Client({ connectionString: RENTAL_QA_URL });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end();
  }
  url.pathname = `/${name}`;
  assertDisposableQaDatabase(url.toString());
  return url.toString();
}
