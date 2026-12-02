/**
 * Soft-delete specific failed AI reels and regenerate them (platform-sponsored).
 *
 * From repo root (after nx build backend):
 *   NODE_ENV=production DEPLOYMENT_ENV=production \
 *     VIDEO_GENERATION_PRIMARY_PROVIDER=runway \
 *     node dist/apps/backend/src/scripts/retry-failed-ai-reels-once.js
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
import { AwsModule } from '../aws/aws.module';
import configuration from '../config/configuration';
import { configureRuntimeDns } from '../config/configure-runtime-dns';
import { HasuraModule } from '../hasura/hasura.module';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { ReelMerchantNotifyService } from '../notifications/reel-merchant-notify.service';
import { RbacService } from '../rbac/rbac.service';
import { ReelAiTokensService } from '../reel-ai-tokens/reel-ai-tokens.service';
import { ReelMediaQueueService } from '../reels/reel-media-queue.service';
import { ReelAiGenerateService } from '../reel-ai-generate/reel-ai-generate.service';
import { VeoReelClient } from '../reel-ai-generate/veo-reel-client';
import { GoogleVideoGenerationProvider } from '../reel-ai-generate/video-generation/providers/google-video-generation.provider';
import { RunwayReelClient } from '../reel-ai-generate/video-generation/providers/runway-reel-client';
import { RunwayVideoGenerationProvider } from '../reel-ai-generate/video-generation/providers/runway-video-generation.provider';
import { VideoGenerationRouter } from '../reel-ai-generate/video-generation/video-generation-router.service';

configureRuntimeDns();

const FORCE_SECRET_KEYS = new Set([
  'HASURA_GRAPHQL_ADMIN_SECRET',
  'HASURA_GRAPHQL_ENDPOINT',
  'DATABASE_URL',
  'GOOGLE_API_KEY',
  'GEMINI_API_KEY',
  'RUNWAY_API_KEY',
  'RUNWAYML_API_SECRET',
  'REELS_BUCKET_NAME',
  'REELS_CLOUDFRONT_DOMAIN',
  'REEL_MEDIA_QUEUE_URL',
  'VIDEO_GENERATION_PRIMARY_PROVIDER',
]);

/**
 * In-place retries (reuse reel row — avoids platform-sponsored daily unique index).
 * Soft-delete+sponsored regenerate is only for when no sponsored reel exists today.
 */
const IN_PLACE_RETRIES: Array<{
  reelId: string;
  businessId: string;
  subjectId: string;
  marketCountry: string;
  presetId?: string;
}> = [
  {
    reelId: '3e736949-0b15-4ecc-85e2-0dbd0e4131e5',
    businessId: 'fa3e535c-b713-44d2-8853-c71f4944c2ec',
    subjectId: '629dce81-2a24-4fc7-bb5f-25cd9e66626f',
    marketCountry: 'CA',
    presetId: 'dynamic',
  },
];

async function loadSecrets(): Promise<void> {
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
  const secrets = JSON.parse(data.SecretString || '{}') as Record<
    string,
    string
  >;
  for (const [key, value] of Object.entries(secrets)) {
    if (!process.env[key] || FORCE_SECRET_KEYS.has(key)) {
      process.env[key] = String(value);
    }
  }
  process.env.VIDEO_GENERATION_PRIMARY_PROVIDER =
    process.env.VIDEO_GENERATION_PRIMARY_PROVIDER?.trim() || 'runway';
  if (deploymentEnv === 'production' && !process.env.HASURA_GRAPHQL_ENDPOINT) {
    process.env.HASURA_GRAPHQL_ENDPOINT =
      'https://hasura.rendasua.com/v1/graphql';
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    ClsModule.forRoot({ global: true }),
    AwsModule,
    HasuraModule,
  ],
  providers: [
    ReelMediaQueueService,
    VeoReelClient,
    RunwayReelClient,
    GoogleVideoGenerationProvider,
    RunwayVideoGenerationProvider,
    VideoGenerationRouter,
    {
      provide: RbacService,
      useValue: { getEffectiveAccess: async () => ({ isSuperuser: true }) },
    },
    {
      provide: ReelAiTokensService,
      useValue: {
        tryReserveTokens: async () => 0,
        refundTokens: async () => undefined,
        recordUsage: async () => undefined,
      },
    },
    {
      provide: ReelMerchantNotifyService,
      useValue: { notifyFailed: async () => undefined },
    },
    ReelAiGenerateService,
  ],
})
class RetryFailedAiReelsModule {}

async function reviveReel(
  hasura: HasuraSystemService,
  reelId: string
): Promise<void> {
  const now = new Date().toISOString();
  await hasura.executeMutation(
    `mutation($id:uuid!,$now:timestamptz!){
      update_reels_by_pk(
        pk_columns:{id:$id}
        _set:{
          deleted_at:null
          is_active:true
          processing_status:generating
          processing_error:null
          updated_at:$now
        }
      ){id}
    }`,
    { id: reelId, now }
  );
}

async function waitForReady(
  generate: ReelAiGenerateService,
  reelId: string,
  hasura: HasuraSystemService,
  timeoutMs: number
): Promise<string> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    await generate.pollPendingGenerations();
    const row = await hasura.executeQuery<{
      reels_by_pk: {
        processing_status: string;
        processing_error: string | null;
      } | null;
    }>(
      `query($id:uuid!){reels_by_pk(id:$id){processing_status processing_error}}`,
      { id: reelId }
    );
    const status = row.reels_by_pk?.processing_status;
    if (status === 'ready' || status === 'failed') {
      return status;
    }
    await new Promise((r) => setTimeout(r, 15_000));
  }
  return 'timeout';
}

async function resubmitInPlace(
  generate: ReelAiGenerateService,
  failed: (typeof IN_PLACE_RETRIES)[number]
): Promise<void> {
  const dto = {
    subjectType: 'item' as const,
    subjectId: failed.subjectId,
    presetId: (failed.presetId || 'dynamic') as 'dynamic',
    marketCountry: failed.marketCountry.toUpperCase(),
    tier: 'fast' as const,
  };
  const product = await (generate as any).loadProduct(failed.businessId, dto);
  await (generate as any).startGenerationJob({
    reelId: failed.reelId,
    businessId: failed.businessId,
    dto,
    product,
    tokensReserved: 0,
    tier: 'fast',
  });
}

async function main(): Promise<void> {
  await loadSecrets();
  const app = await NestFactory.createApplicationContext(
    RetryFailedAiReelsModule,
    { logger: ['error', 'warn', 'log'] }
  );
  try {
    const generate = app.get(ReelAiGenerateService);
    const hasura = app.get(HasuraSystemService);
    const pollOnly = process.env.REEL_RETRY_POLL_ONLY === '1';
    const results: Array<Record<string, unknown>> = [];
    for (const failed of IN_PLACE_RETRIES) {
      if (!pollOnly) {
        await reviveReel(hasura, failed.reelId);
        await resubmitInPlace(generate, failed);
      }
      const status = await waitForReady(
        generate,
        failed.reelId,
        hasura,
        8 * 60_000
      );
      results.push({ reelId: failed.reelId, status });
      console.log(JSON.stringify(results[results.length - 1]));
    }
    console.log(JSON.stringify({ success: true, results }, null, 2));
  } finally {
    await app.close();
  }
}

main().catch((error: any) => {
  console.error(error?.message ?? error);
  process.exit(1);
});
