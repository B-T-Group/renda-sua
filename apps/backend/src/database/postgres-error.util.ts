import { Logger } from '@nestjs/common';

/** Same user-facing text as Hasura unavailability so clients and beforeSend stay aligned. */
export const POSTGRES_UNAVAILABLE_MESSAGE =
  'Temporarily unable to reach the data service';

/** Connect already waited up to 5s; retry immediately on a fresh client. */
export const DEFAULT_PG_RETRY_DELAY_MS = 0;
export const DEFAULT_PG_RETRY_ATTEMPTS = 3;

const CONNECT_TIMEOUT_MESSAGES = [
  /Connection terminated due to connection timeout/i,
  /timeout exceeded when trying to connect/i,
  /^connect ETIMEDOUT/i,
  /^connect ECONNREFUSED/i,
  /^connect ENOTFOUND/i,
  /^connect EHOSTUNREACH/i,
  /^connect ENETUNREACH/i,
];

const CONNECT_CODES = new Set([
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);

type PgErrorShape = {
  message?: string;
  code?: string;
  cause?: { message?: string; code?: string };
};

/**
 * Connect-time Postgres failures only. Mid-query drops (e.g. "Connection terminated
 * unexpectedly") are not retried — the statement may already have run.
 */
export function isTransientPostgresConnectError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as PgErrorShape;
  const messages = [err.message, err.cause?.message].filter(
    (value): value is string => !!value
  );
  if (messages.some(matchesConnectTimeout)) {
    return true;
  }
  const code = err.code || err.cause?.code;
  return !!code && CONNECT_CODES.has(code) && messages.some((text) => /connect/i.test(text));
}

export async function queryPostgresWithRetry<T>(
  request: () => Promise<T>,
  logger?: Pick<Logger, 'warn'>,
  options?: { maxAttempts?: number; delayMs?: number }
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? DEFAULT_PG_RETRY_ATTEMPTS;
  const delayMs = options?.delayMs ?? DEFAULT_PG_RETRY_DELAY_MS;
  return retryAttempt(request, logger, maxAttempts, delayMs, 1);
}

async function retryAttempt<T>(
  request: () => Promise<T>,
  logger: Pick<Logger, 'warn'> | undefined,
  maxAttempts: number,
  delayMs: number,
  attempt: number
): Promise<T> {
  try {
    return await request();
  } catch (error: any) {
    if (attempt >= maxAttempts || !isTransientPostgresConnectError(error)) {
      throw error;
    }
    logger?.warn(
      `Transient Postgres connect failed (attempt ${attempt}/${maxAttempts}): ${error?.message ?? error}`
    );
    if (delayMs > 0) await sleep(delayMs * attempt);
    return retryAttempt(request, logger, maxAttempts, delayMs, attempt + 1);
  }
}

function matchesConnectTimeout(text: string): boolean {
  return CONNECT_TIMEOUT_MESSAGES.some((re) => re.test(text));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
