import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RedisClientType } from 'redis';
import {
  createAppRedisClient,
  isRedisConnectionNoise,
} from '../common/redis-client.util';
import type { Configuration } from '../config/configuration';
import {
  URL_IMPORT_RATE_LIMIT_PER_HOUR,
  URL_IMPORT_RATE_LIMIT_WINDOW_MS,
  URL_IMPORT_SESSION_TTL_SECONDS,
} from './url-import.constants';
import type { UrlImportSession } from './url-import.types';

const SESSION_KEY_PREFIX = 'url_import:session:';
const RATE_LIMIT_KEY_PREFIX = 'url_import:ratelimit:';
const MIN_RETRY_AFTER_SECONDS = 60;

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
  private readonly memorySessions = new Map<
    string,
    { session: UrlImportSession; expiresAt: number }
  >();
  private readonly memoryRateLimits = new Map<string, number[]>();

  constructor(private readonly configService: ConfigService<Configuration>) {}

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
          this.logger.warn('URL import Redis error: ' + String(err?.message ?? err));
        }
      });
      await client.connect();
      this.redis = client;
    } catch (err: any) {
      this.logger.warn(
        'URL import falling back to in-memory session store: ' + String(err?.message ?? err)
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

  async saveSession(session: UrlImportSession): Promise<void> {
    const key = SESSION_KEY_PREFIX + session.sessionId;
    const expiresAt = Date.now() + URL_IMPORT_SESSION_TTL_SECONDS * 1000;
    this.memorySessions.set(session.sessionId, { session, expiresAt });
    this.pruneMemorySessions();
    if (this.redis?.isReady) {
      try {
        await this.redis.set(key, JSON.stringify(session), {
          EX: URL_IMPORT_SESSION_TTL_SECONDS,
        });
      } catch (err: any) {
        if (!isRedisConnectionNoise(err)) {
          this.logger.warn('Failed to persist url-import session to Redis');
        }
      }
    }
  }

  async getSession(sessionId: string): Promise<UrlImportSession | null> {
    if (this.redis?.isReady) {
      try {
        const raw = await this.redis.get(SESSION_KEY_PREFIX + sessionId);
        if (raw) {
          return JSON.parse(raw) as UrlImportSession;
        }
      } catch (err: any) {
        if (!isRedisConnectionNoise(err)) {
          this.logger.warn('Failed to read url-import session from Redis');
        }
      }
    }
    const mem = this.memorySessions.get(sessionId);
    if (!mem) return null;
    if (mem.expiresAt < Date.now()) {
      this.memorySessions.delete(sessionId);
      return null;
    }
    return mem.session;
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

  private pruneMemorySessions(): void {
    if (this.memorySessions.size < 200) return;
    const now = Date.now();
    for (const [id, entry] of this.memorySessions.entries()) {
      if (entry.expiresAt < now) this.memorySessions.delete(id);
    }
  }
}
