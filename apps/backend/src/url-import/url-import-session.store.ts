import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import type { RedisClientType } from 'redis';
import {
  createAppRedisClient,
  isRedisConnectionNoise,
} from '../common/redis-client.util';
import type { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  MAX_URL_IMPORT_PRODUCTS,
  URL_IMPORT_ERROR_CODES,
  URL_IMPORT_RATE_LIMIT_PER_HOUR,
  URL_IMPORT_RATE_LIMIT_WINDOW_MS,
  URL_IMPORT_SESSION_CLEANUP_BATCH,
  URL_IMPORT_SESSION_MAX_BYTES,
  URL_IMPORT_SESSION_STALE_JOB_MS,
  URL_IMPORT_SESSION_TTL_SECONDS,
} from './url-import.constants';
import type { UrlImportSession } from './url-import.types';

const SESSION_KEY_PREFIX = 'url_import:session:';
const RATE_LIMIT_KEY_PREFIX = 'url_import:ratelimit:';
const MIN_RETRY_AFTER_SECONDS = 60;
const SESSION_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GET_SESSION = `
  query GetUrlImportSession($id: uuid!) {
    url_import_sessions_by_pk(id: $id) {
      id
      business_id
      payload
      expires_at
      create_status
      updated_at
    }
  }
`;

const SAVE_SESSION = `
  mutation SaveUrlImportSession($object: url_import_sessions_insert_input!) {
    insert_url_import_sessions_one(
      object: $object,
      on_conflict: {
        constraint: url_import_sessions_pkey,
        update_columns: [payload, create_status, updated_at]
      }
    ) {
      id
    }
  }
`;

const INSERT_LEGACY_SESSION = `
  mutation InsertLegacyUrlImportSession($object: url_import_sessions_insert_input!) {
    insert_url_import_sessions_one(
      object: $object,
      on_conflict: {
        constraint: url_import_sessions_pkey,
        update_columns: []
      }
    ) {
      id
    }
  }
`;

const CLAIM_SESSION_CREATE = `
  mutation ClaimUrlImportSessionCreate(
    $id: uuid!
    $businessId: uuid!
    $now: timestamptz!
    $staleBefore: timestamptz!
    $payload: jsonb!
    $updatedAt: timestamptz!
  ) {
    update_url_import_sessions(
      where: {
        id: { _eq: $id }
        business_id: { _eq: $businessId }
        expires_at: { _gt: $now }
        _or: [
          { create_status: { _neq: "creating" } }
          { create_status: { _eq: "creating" }, updated_at: { _lt: $staleBefore } }
        ]
      }
      _set: { payload: $payload, create_status: "creating", updated_at: $updatedAt }
    ) {
      affected_rows
    }
  }
`;

const SAVE_SESSION_BEFORE_CREATE = `
  mutation EnrichUrlImportSessionBeforeCreate(
    $id: uuid!
    $businessId: uuid!
    $now: timestamptz!
    $previousUpdatedAt: timestamptz!
    $payload: jsonb!
    $updatedAt: timestamptz!
  ) {
    update_url_import_sessions(
      where: {
        id: { _eq: $id }
        business_id: { _eq: $businessId }
        expires_at: { _gt: $now }
        create_status: { _eq: "idle" }
        updated_at: { _eq: $previousUpdatedAt }
      }
      _set: { payload: $payload, updated_at: $updatedAt }
    ) {
      affected_rows
    }
  }
`;

const CLAIM_SESSION_CREATE_IF_UNCHANGED = CLAIM_SESSION_CREATE.replace(
  '$updatedAt: timestamptz!',
  '$updatedAt: timestamptz!\n    $expectedUpdatedAt: timestamptz!'
).replace(
  'expires_at: { _gt: $now }',
  'expires_at: { _gt: $now }\n        updated_at: { _eq: $expectedUpdatedAt }'
);

const LIST_EXPIRED_SESSIONS = `
  query ListExpiredUrlImportSessions($now: timestamptz!, $limit: Int!) {
    url_import_sessions(
      where: { expires_at: { _lte: $now } }
      order_by: { expires_at: asc }
      limit: $limit
    ) {
      id
    }
  }
`;

const DELETE_EXPIRED_SESSIONS = `
  mutation DeleteExpiredUrlImportSessions($ids: [uuid!]!, $now: timestamptz!) {
    delete_url_import_sessions(
      where: { id: { _in: $ids }, expires_at: { _lte: $now } }
    ) {
      affected_rows
    }
  }
`;

interface SessionRow {
  id: string;
  business_id: string;
  payload: UrlImportSession;
  expires_at: string;
  create_status?: UrlImportSession['createStatus'];
  updated_at?: string;
}

export class UrlImportSessionTooLargeError extends Error {
  constructor() {
    super('URL import session exceeds the storage limit.');
    this.name = 'UrlImportSessionTooLargeError';
  }
}

// PostgreSQL jsonb rejects NUL characters and unpaired UTF-16 surrogates.
const NUL = String.fromCharCode(0);
const UNPAIRED_SURROGATES = /[\uD800-\uDFFF]/gu;

function hasInvalidJsonChars(value: string): boolean {
  return value.includes(NUL) || /[\uD800-\uDFFF]/u.test(value);
}

function cleanJsonString(value: string): string {
  return value.split(NUL).join('').replace(UNPAIRED_SURROGATES, '');
}

function sanitizePayload(payload: UrlImportSession): UrlImportSession {
  const clean = JSON.parse(
    JSON.stringify(payload, (_key, value) =>
      typeof value === 'string' ? cleanJsonString(value) : value
    )
  ) as UrlImportSession;

  // Never turn an invalid URL into a different, fetchable URL.
  for (let i = 0; i < payload.candidates.length; i++) {
    const original = payload.candidates[i];
    const target = clean.candidates[i];
    if (
      original.sourceImageUrl &&
      hasInvalidJsonChars(original.sourceImageUrl)
    ) {
      target.sourceImageUrl = null;
      target.previewPath = null;
    }
    if (original.productUrl && hasInvalidJsonChars(original.productUrl)) {
      target.productUrl = null;
    }
  }
  if (payload.finalUrl && hasInvalidJsonChars(payload.finalUrl)) {
    clean.finalUrl = null;
  }
  if (hasInvalidJsonChars(payload.sourceUrl)) {
    throw new Error('URL import session contains an invalid source URL.');
  }
  return clean;
}

function sessionExpiry(session: UrlImportSession): number {
  const created = Date.parse(session.createdAt);
  if (!Number.isFinite(created)) {
    throw new Error('URL import session has an invalid creation time.');
  }
  return created + URL_IMPORT_SESSION_TTL_SECONDS * 1000;
}

function isStale(session: UrlImportSession): boolean {
  const updated = Date.parse(session.updatedAt);
  return (
    Number.isFinite(updated) &&
    Date.now() - updated > URL_IMPORT_SESSION_STALE_JOB_MS
  );
}

// Background work does not survive a process restart. Expose a retryable state
// instead of leaving a durable session stuck in progress.
function recoverInterruptedJob(session: UrlImportSession): UrlImportSession {
  if (!isStale(session)) return session;
  if (session.status === 'scanning' || session.status === 'queued') {
    return {
      ...session,
      status: 'failed',
      progress: 100,
      stage: 'failed',
      errorCode: URL_IMPORT_ERROR_CODES.FETCH_FAILED,
      errorMessage:
        'The scan was interrupted. Paste the link again to start a new scan.',
    };
  }
  if (session.createStatus === 'creating') {
    return {
      ...session,
      createStatus: session.createResults.some((r) => r.status === 'created')
        ? 'partial'
        : 'failed',
    };
  }
  return session;
}

// Atomic so concurrent refunds can never create a negative counter.
// DECR preserves the existing expiry; the key is removed when it reaches zero.
const REFUND_RATE_LIMIT_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0') or 0
if current <= 0 then
  return 0
end
if current == 1 then
  redis.call('DEL', KEYS[1])
  return 0
end
return redis.call('DECR', KEYS[1])
`;

function toRetryAfterSeconds(ms: number): number {
  return Math.max(MIN_RETRY_AFTER_SECONDS, Math.ceil(ms / 1000));
}

@Injectable()
export class UrlImportSessionStore implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UrlImportSessionStore.name);
  private redis: RedisClientType | null = null;
  private readonly writes = new Map<string, Promise<unknown>>();
  private readonly memoryRateLimits = new Map<string, number[]>();

  constructor(
    private readonly configService: ConfigService<Configuration>,
    private readonly hasura: HasuraSystemService
  ) {}

  async onModuleInit(): Promise<void> {
    const redisCfg = this.configService.get('redis', { infer: true });
    if (!redisCfg?.host) return;
    try {
      const client = createAppRedisClient({
        host: redisCfg.host,
        port: redisCfg.port ?? 6379,
        password: redisCfg.password,
        tls: redisCfg.tls,
      });
      client.on('error', (err) => {
        if (!isRedisConnectionNoise(err)) {
          this.logger.warn(
            'URL import Redis error: ' + String(err?.message ?? err)
          );
        }
      });
      await client.connect();
      this.redis = client;
    } catch (err: any) {
      this.logger.warn(
        'URL import falling back to in-memory rate limiter: ' +
          String(err?.message ?? err)
      );
      this.redis = null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        // ignore shutdown errors
      }
      this.redis = null;
    }
  }

  private prepareRow(session: UrlImportSession) {
    if (session.candidates.length > MAX_URL_IMPORT_PRODUCTS) {
      throw new UrlImportSessionTooLargeError();
    }
    const expires = sessionExpiry(session);
    let payload = sanitizePayload(session);
    let size = Buffer.byteLength(JSON.stringify(payload), 'utf8');
    if (size > URL_IMPORT_SESSION_MAX_BYTES) {
      const shorten = (value: string | null, max: number): string | null =>
        value == null
          ? null
          : cleanJsonString(value.slice(0, max));
      payload = {
        ...payload,
        candidates: payload.candidates.map((candidate) => ({
          ...candidate,
          name: shorten(candidate.name, 200) ?? '',
          description: shorten(candidate.description, 1500) ?? '',
          brand: shorten(candidate.brand, 120),
          categoryHint: shorten(candidate.categoryHint, 120),
          sku: shorten(candidate.sku, 80),
          existingItemName: shorten(candidate.existingItemName, 200),
        })),
        createResults: payload.createResults.map((result) => ({
          ...result,
          ...(result.name !== undefined
            ? { name: shorten(result.name, 200) ?? '' }
            : {}),
          ...(result.error !== undefined
            ? { error: shorten(result.error, 500) ?? '' }
            : {}),
        })),
      };
      size = Buffer.byteLength(JSON.stringify(payload), 'utf8');
    }
    if (size > URL_IMPORT_SESSION_MAX_BYTES) {
      throw new UrlImportSessionTooLargeError();
    }
    return {
      id: session.sessionId,
      business_id: session.businessId,
      payload,
      create_status: session.createStatus,
      created_at: session.createdAt,
      updated_at: session.updatedAt,
      expires_at: new Date(expires).toISOString(),
    };
  }

  // Batch creation saves progress from several workers. Keep writes for one
  // session ordered so an earlier progress update cannot overwrite completion.
  private enqueue<T>(
    sessionId: string,
    operation: () => Promise<T>
  ): Promise<T> {
    const previous = this.writes.get(sessionId) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(operation);
    const tracked = current.finally(() => {
      if (this.writes.get(sessionId) === tracked) {
        this.writes.delete(sessionId);
      }
    });
    this.writes.set(sessionId, tracked);
    return tracked;
  }

  async saveSession(session: UrlImportSession): Promise<void> {
    await this.enqueue(session.sessionId, async () => {
      const object = this.prepareRow(session);
      if (Date.parse(object.expires_at) <= Date.now()) {
        throw new Error('Cannot save an expired URL import session.');
      }
      const result = await this.hasura.executeMutation<{
        insert_url_import_sessions_one: { id: string } | null;
      }>(SAVE_SESSION, { object });
      if (!result?.insert_url_import_sessions_one) {
        throw new Error('Failed to persist URL import session.');
      }
    });
  }

  /**
   * Read-modify-write for enrichment. Compare-and-swap prevents a late AI
   * response from overwriting a session whose draft creation has started.
   */
  async updateBeforeCreate(
    businessId: string,
    sessionId: string,
    mutate: (session: UrlImportSession) => UrlImportSession
  ): Promise<UrlImportSession | null> {
    return this.enqueue(sessionId, async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const row = await this.loadRow(sessionId);
        if (
          !row ||
          row.business_id !== businessId ||
          Date.parse(row.expires_at) <= Date.now()
        ) {
          return null;
        }
        const current = this.fromRow(row);
        if (
          !current ||
          current.status !== 'ready' ||
          (row.create_status ?? current.createStatus) !== 'idle'
        ) {
          return null;
        }
        const previousUpdatedAt = row.updated_at ?? current.updatedAt;
        const next = mutate(current);
        next.updatedAt = new Date(
          Math.max(Date.now(), Date.parse(previousUpdatedAt) + 1 || 0)
        ).toISOString();
        const object = this.prepareRow(next);
        const result = await this.hasura.executeMutation<{
          update_url_import_sessions: { affected_rows: number } | null;
        }>(SAVE_SESSION_BEFORE_CREATE, {
          id: sessionId,
          businessId,
          now: new Date().toISOString(),
          previousUpdatedAt,
          payload: object.payload,
          updatedAt: object.updated_at,
        });
        if ((result?.update_url_import_sessions?.affected_rows ?? 0) === 1) {
          return object.payload;
        }
      }
      throw new Error('Import session changed repeatedly during enrichment.');
    });
  }

  async claimCreate(
    session: UrlImportSession,
    expectedUpdatedAt?: string
  ): Promise<boolean> {
    return this.enqueue(session.sessionId, async () => {
      const object = this.prepareRow(session);
      const now = Date.now();
      const result = await this.hasura.executeMutation<{
        update_url_import_sessions: { affected_rows: number } | null;
      }>(
        expectedUpdatedAt
          ? CLAIM_SESSION_CREATE_IF_UNCHANGED
          : CLAIM_SESSION_CREATE,
        {
          ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
          id: session.sessionId,
          businessId: session.businessId,
          now: new Date(now).toISOString(),
          staleBefore: new Date(
            now - URL_IMPORT_SESSION_STALE_JOB_MS
          ).toISOString(),
          payload: object.payload,
          updatedAt: object.updated_at,
        }
      );
      return (result?.update_url_import_sessions?.affected_rows ?? 0) === 1;
    });
  }

  private async loadRow(sessionId: string): Promise<SessionRow | null> {
    const data = await this.hasura.executeQuery<{
      url_import_sessions_by_pk: SessionRow | null;
    }>(GET_SESSION, { id: sessionId });
    return data?.url_import_sessions_by_pk ?? null;
  }

  private fromRow(row: SessionRow): UrlImportSession | null {
    const expires = Date.parse(row.expires_at);
    if (!Number.isFinite(expires) || expires <= Date.now()) return null;
    const session = row.payload;
    if (
      !session ||
      session.sessionId !== row.id ||
      session.businessId !== row.business_id
    ) {
      return null;
    }
    return recoverInterruptedJob(session);
  }

  async getSession(sessionId: string): Promise<UrlImportSession | null> {
    if (!SESSION_UUID_RE.test(sessionId)) return null;
    const row = await this.loadRow(sessionId);
    if (row) return this.fromRow(row);

    // Rolling-deploy compatibility for sessions created by the previous backend.
    // New sessions are never written to Redis or process memory.
    if (this.redis?.isReady) {
      let legacy: UrlImportSession | null = null;
      try {
        const raw = await this.redis.get(SESSION_KEY_PREFIX + sessionId);
        if (raw) legacy = JSON.parse(raw) as UrlImportSession;
      } catch (err: any) {
        if (!isRedisConnectionNoise(err)) {
          this.logger.warn(
            'Failed to read legacy url-import session from Redis'
          );
        }
      }
      if (
        legacy &&
        legacy.sessionId === sessionId &&
        Number.isFinite(Date.parse(legacy.createdAt)) &&
        sessionExpiry(legacy) > Date.now()
      ) {
        // Leave in-flight work to the old instance until it finishes.
        if (
          (legacy.status === 'scanning' ||
            legacy.status === 'queued' ||
            legacy.createStatus === 'creating') &&
          !isStale(legacy)
        ) {
          return legacy;
        }
        await this.hasura.executeMutation(INSERT_LEGACY_SESSION, {
          object: this.prepareRow(legacy),
        });
        const copied = await this.loadRow(sessionId);
        return copied ? this.fromRow(copied) : null;
      }
    }
    return null;
  }

  @Cron('*/15 * * * *')
  async cleanupExpiredSessions(): Promise<void> {
    try {
      const now = new Date().toISOString();
      for (let batch = 0; batch < 10; batch++) {
        const data = await this.hasura.executeQuery<{
          url_import_sessions: { id: string }[];
        }>(LIST_EXPIRED_SESSIONS, {
          now,
          limit: URL_IMPORT_SESSION_CLEANUP_BATCH,
        });
        const ids = (data?.url_import_sessions ?? []).map((row) => row.id);
        if (ids.length === 0) return;
        await this.hasura.executeMutation(DELETE_EXPIRED_SESSIONS, {
          ids,
          now,
        });
        if (ids.length < URL_IMPORT_SESSION_CLEANUP_BATCH) return;
      }
    } catch (err: any) {
      this.logger.warn(
        'Failed to clean up expired URL import sessions: ' +
          String(err?.message ?? err)
      );
    }
  }

  async checkAndRecordScanRateLimit(businessId: string): Promise<{
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
  }> {
    const now = Date.now();
    if (this.redis?.isReady) {
      try {
        const key = RATE_LIMIT_KEY_PREFIX + businessId;
        const count = await this.redis.incr(key);
        let ttl = URL_IMPORT_RATE_LIMIT_WINDOW_MS;
        if (count === 1) {
          await this.redis.pExpire(key, URL_IMPORT_RATE_LIMIT_WINDOW_MS);
        } else {
          ttl = await this.redis.pTTL(key);
          if (ttl < 0) {
            await this.redis.pExpire(key, URL_IMPORT_RATE_LIMIT_WINDOW_MS);
            ttl = URL_IMPORT_RATE_LIMIT_WINDOW_MS;
          }
        }
        const allowed = count <= URL_IMPORT_RATE_LIMIT_PER_HOUR;
        if (!allowed) {
          // Rejected attempts must not inflate the counter, otherwise refunding
          // a failed scan would not free a slot for the business.
          try {
            await this.redis.eval(REFUND_RATE_LIMIT_SCRIPT, {
              keys: [key],
              arguments: [],
            });
          } catch {
            this.logger.warn(
              'Failed to undo rejected url-import rate limit attempt'
            );
          }
        }
        return {
          allowed,
          remaining: Math.max(0, URL_IMPORT_RATE_LIMIT_PER_HOUR - count),
          retryAfterSeconds: allowed ? 0 : toRetryAfterSeconds(ttl),
        };
      } catch {
        // fall through to memory limiter
      }
    }

    const cutoff = now - URL_IMPORT_RATE_LIMIT_WINDOW_MS;
    const recent = (this.memoryRateLimits.get(businessId) ?? []).filter(
      (ts) => ts > cutoff
    );
    if (recent.length >= URL_IMPORT_RATE_LIMIT_PER_HOUR) {
      this.memoryRateLimits.set(businessId, recent);
      const oldest = Math.min(...recent);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: toRetryAfterSeconds(
          oldest + URL_IMPORT_RATE_LIMIT_WINDOW_MS - now
        ),
      };
    }
    recent.push(now);
    this.memoryRateLimits.set(businessId, recent);
    return {
      allowed: true,
      remaining: Math.max(0, URL_IMPORT_RATE_LIMIT_PER_HOUR - recent.length),
      retryAfterSeconds: 0,
    };
  }

  async refundScanRateLimit(businessId: string): Promise<void> {
    if (this.redis?.isReady) {
      await this.redis.eval(REFUND_RATE_LIMIT_SCRIPT, {
        keys: [RATE_LIMIT_KEY_PREFIX + businessId],
        arguments: [],
      });
      return;
    }
    const timestamps = this.memoryRateLimits.get(businessId);
    if (timestamps && timestamps.length > 0) {
      timestamps.pop();
      if (timestamps.length === 0) {
        this.memoryRateLimits.delete(businessId);
      }
    }
  }
}
