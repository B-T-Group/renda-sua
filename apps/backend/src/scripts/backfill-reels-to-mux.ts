/**
 * One-off backfill script to migrate existing live approved CloudFront reels
 * to Mux Video Basic (adaptive 720p HLS).
 *
 * Keeps each reel's existing CloudFront `video_url` intact until Mux finishes
 * transcoding and fires the `video.asset.ready` webhook (`stage: 'backfill'`),
 * which atomically swaps `video_url`, `thumbnail_url`, and `video_provider = 'mux'`
 * without re-moderating or unpublishing the reel.
 *
 * Usage (from repo root):
 *   # Dry-run preview (default, safe — makes no Mux API calls):
 *   DEPLOYMENT_ENV=production npx ts-node -P apps/backend/tsconfig.app.json \
 *     apps/backend/src/scripts/backfill-reels-to-mux.ts --dry-run
 *
 *   # Execute with optional limit:
 *   DEPLOYMENT_ENV=production npx ts-node -P apps/backend/tsconfig.app.json \
 *     apps/backend/src/scripts/backfill-reels-to-mux.ts --execute --limit 10
 *
 *   # Execute all live CloudFront reels:
 *   DEPLOYMENT_ENV=production npx ts-node -P apps/backend/tsconfig.app.json \
 *     apps/backend/src/scripts/backfill-reels-to-mux.ts --execute
 */
import { webcrypto } from 'node:crypto';
if (
  typeof (globalThis as unknown as { crypto?: unknown }).crypto === 'undefined'
) {
  (globalThis as unknown as { crypto: unknown }).crypto = webcrypto;
}

import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { ClsModule } from 'nestjs-cls';
import configuration from '../config/configuration';
import { configureRuntimeDns } from '../config/configure-runtime-dns';
import { HasuraModule } from '../hasura/hasura.module';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { MuxModule } from '../mux/mux.module';
import { MuxApiService } from '../mux/mux-api.service';

configureRuntimeDns();

const FORCE_SECRET_KEYS = new Set([
  'HASURA_GRAPHQL_ADMIN_SECRET',
  'HASURA_GRAPHQL_ENDPOINT',
  'MUX_TOKEN_ID',
  'MUX_TOKEN_SECRET',
  'MUX_WEBHOOK_SECRET',
]);

interface BackfillReelRow {
  id: string;
  business_id: string;
  market_country: string | null;
  video_url: string;
  duration_ms: number | null;
  video_provider: string | null;
  mux_asset_id: string | null;
}

interface CliOptions {
  execute: boolean;
  limit: number | null;
  delayMs: number;
}

function parseCliArgs(argv: string[]): CliOptions {
  let execute = false;
  let limit: number | null = null;
  let delayMs = 250;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--execute') {
      execute = true;
    } else if (arg === '--dry-run') {
      execute = false;
    } else if (arg === '--limit' && argv[i + 1]) {
      const parsed = parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        limit = parsed;
      }
      i += 1;
    } else if (arg.startsWith('--limit=')) {
      const parsed = parseInt(arg.split('=')[1] || '', 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        limit = parsed;
      }
    } else if (arg === '--delay-ms' && argv[i + 1]) {
      const parsed = parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        delayMs = parsed;
      }
      i += 1;
    }
  }

  return { execute, limit, delayMs };
}

async function loadSecrets(): Promise<void> {
  if (process.env.SKIP_SECRETS_MANAGER === 'true') return;
  const deploymentEnv =
    process.env.DEPLOYMENT_ENV || process.env.NODE_ENV || 'development';
  const secretName =
    deploymentEnv === 'production'
      ? 'production-rendasua-backend-secrets'
      : 'development-rendasua-backend-secrets';

  const client = new SecretsManagerClient({
    region: process.env.AWS_REGION || 'ca-central-1',
  });
  const data = await client.send(
    new GetSecretValueCommand({ SecretId: secretName })
  );
  if (!data.SecretString) return;

  const secrets = JSON.parse(data.SecretString) as Record<string, string>;
  for (const [key, value] of Object.entries(secrets)) {
    if (FORCE_SECRET_KEYS.has(key) || !process.env[key]) {
      process.env[key] = value;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    ClsModule.forRoot({ global: true }),
    HasuraModule,
    MuxModule,
  ],
})
class BackfillReelsToMuxModule {}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  await loadSecrets();

  const app = await NestFactory.createApplicationContext(
    BackfillReelsToMuxModule,
    { logger: ['error', 'warn', 'log'] }
  );

  try {
    const hasura = app.get(HasuraSystemService);
    const muxApi = app.get(MuxApiService);

    const queryResult = await hasura.executeQuery<{
      reels: BackfillReelRow[];
    }>(
      `query($limit:Int){
        reels(
          where:{
            video_provider:{_neq:"mux"}
            mux_asset_id:{_is_null:true}
            video_url:{_is_null:false}
            is_active:{_eq:true}
            deleted_at:{_is_null:true}
            moderation_status:{_eq:approved}
            processing_status:{_eq:ready}
          }
          order_by:{created_at:asc}
          limit:$limit
        ){
          id business_id market_country video_url duration_ms video_provider mux_asset_id
        }
      }`,
      { limit: options.limit }
    );

    const reels = queryResult.reels ?? [];
    console.log(
      JSON.stringify({
        mode: options.execute ? 'execute' : 'dry-run',
        eligibleCount: reels.length,
        limit: options.limit,
        delayMs: options.delayMs,
      })
    );

    if (!options.execute) {
      for (const reel of reels) {
        console.log(
          JSON.stringify({
            preview: true,
            reelId: reel.id,
            marketCountry: reel.market_country,
            durationMs: reel.duration_ms,
            videoUrl: reel.video_url,
          })
        );
      }
      console.log(
        'Dry-run complete. Re-run with --execute to submit these reels to Mux.'
      );
      return;
    }

    if (!muxApi.isConfigured()) {
      throw new Error(
        'MUX_TOKEN_ID and MUX_TOKEN_SECRET must be configured before running with --execute'
      );
    }

    let submitted = 0;
    let failed = 0;

    for (let i = 0; i < reels.length; i += 1) {
      const reel = reels[i];
      try {
        const asset = await muxApi.createAssetFromUrl({
          url: reel.video_url,
          passthrough: { reelId: reel.id, stage: 'backfill' },
        });
        submitted += 1;
        console.log(
          JSON.stringify({
            index: i + 1,
            total: reels.length,
            reelId: reel.id,
            muxAssetId: asset.id,
            status: 'submitted',
          })
        );
      } catch (error: any) {
        failed += 1;
        console.error(
          JSON.stringify({
            index: i + 1,
            total: reels.length,
            reelId: reel.id,
            status: 'failed',
            error: error?.message || 'Unknown error',
          })
        );
      }

      if (options.delayMs > 0 && i < reels.length - 1) {
        await sleep(options.delayMs);
      }
    }

    console.log(
      JSON.stringify({
        mode: 'execute',
        total: reels.length,
        submitted,
        failed,
      })
    );
  } finally {
    await app.close();
  }
}

main().catch((error: any) => {
  console.error(error?.message ?? error);
  process.exit(1);
});
