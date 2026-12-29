import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PostHog } from 'posthog-node';
import {
  safeAnalyticsId,
  sanitizeAnalyticsProperties,
} from './posthog-privacy';

export interface PostHogCaptureInput {
  distinctId?: string | null;
  event: string;
  properties?: Record<string, unknown>;
}

@Injectable()
export class PostHogService implements OnModuleDestroy {
  private readonly logger = new Logger(PostHogService.name);
  private client: PostHog | null = null;
  private shutdownPromise: Promise<void> | null = null;
  private readonly environment: string;

  private readonly onSigterm = () => this.handleSignal('SIGTERM');
  private readonly onSigint = () => this.handleSignal('SIGINT');

  constructor() {
    const env =
      process.env.DEPLOYMENT_ENV || process.env.NODE_ENV || 'development';
    this.environment =
      env === 'dev' ? 'development' : env === 'prod' ? 'production' : env;

    if (process.env.NODE_ENV === 'test') return;
    const key = (
      process.env.POSTHOG_API_KEY ||
      process.env.POSTHOG_KEY ||
      ''
    ).trim();
    if (!key) return;

    try {
      this.client = new PostHog(key, {
        host: process.env.POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
        flushAt: 20,
        flushInterval: 10000,
        disableGeoip: true,
        enableLocalEvaluation: false,
      });
      this.client.on('error', () => {
        this.logger.warn('PostHog delivery failed');
      });
      // The backend does not enable Nest shutdown hooks globally.
      process.on('SIGTERM', this.onSigterm);
      process.on('SIGINT', this.onSigint);
    } catch {
      this.client = null;
      this.removeSignalHandlers();
      this.logger.warn('PostHog initialization failed');
    }
  }

  isEnabled(): boolean {
    return this.client !== null;
  }

  capture(input: PostHogCaptureInput): void {
    if (!this.client) return;
    try {
      const distinctId = safeAnalyticsId(input.distinctId);
      const properties = sanitizeAnalyticsProperties(input.properties);
      const sourcePlatform = properties['platform'];
      delete properties['platform'];
      this.client.capture({
        ...(distinctId
          ? { distinctId }
          : { options: { process_person_profile: false } }),
        event: input.event,
        properties: {
          ...properties,
          ...(typeof sourcePlatform === 'string' && sourcePlatform !== 'backend'
            ? { source_platform: sourcePlatform }
            : {}),
          environment: this.environment,
          platform: 'backend',
        },
      });
    } catch {
      this.logger.warn('PostHog capture failed');
    }
  }

  /** Merge a pre-authentication anonymous id into the verified user's person. */
  alias(distinctId: string, anonymousId: string): void {
    if (!this.client) return;
    try {
      const id = safeAnalyticsId(distinctId);
      const alias = safeAnalyticsId(anonymousId);
      if (!id || !alias || id === alias) return;
      this.client.alias({ distinctId: id, alias });
    } catch {
      this.logger.warn('PostHog alias failed');
    }
  }

  identify(
    distinctId: string,
    traits?: {
      user_type?: string | null;
      country_code?: string | null;
      preferred_language?: string | null;
    }
  ): void {
    if (!this.client) return;
    try {
      const id = safeAnalyticsId(distinctId);
      if (!id) return;
      const safe: Record<string, unknown> = {};
      for (const key of [
        'user_type',
        'country_code',
        'preferred_language',
      ] as const) {
        const value = traits?.[key];
        if (typeof value === 'string' && value.trim()) safe[key] = value.trim();
      }
      this.client.identify({
        distinctId: id,
        properties: {
          ...sanitizeAnalyticsProperties(safe),
          environment: this.environment,
          platform: 'backend',
        },
      });
    } catch {
      this.logger.warn('PostHog identify failed');
    }
  }

  onModuleDestroy(): Promise<void> {
    if (this.shutdownPromise) return this.shutdownPromise;
    const client = this.client;
    this.client = null;
    this.removeSignalHandlers();
    this.shutdownPromise = (async () => {
      if (!client) return;
      try {
        await client.shutdown(5000);
      } catch {
        this.logger.warn('PostHog shutdown failed');
      }
    })();
    return this.shutdownPromise;
  }

  private handleSignal(signal: 'SIGTERM' | 'SIGINT'): void {
    void this.onModuleDestroy().finally(() => {
      if (process.listenerCount(signal) > 0) return;
      // PID 1 in a container ignores re-raised signals that have no handler.
      if (process.pid === 1) {
        process.exit(signal === 'SIGINT' ? 130 : 143);
      } else {
        process.kill(process.pid, signal);
      }
    });
  }

  private removeSignalHandlers(): void {
    process.removeListener('SIGTERM', this.onSigterm);
    process.removeListener('SIGINT', this.onSigint);
  }
}
