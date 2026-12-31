/**
 * This is not a production server yet!
 * This is only a minimal backend to get started.
 */

// Polyfill global crypto for Node 18 (global crypto is available in Node 19+)
import { webcrypto } from 'node:crypto';
if (typeof (globalThis as unknown as { crypto?: unknown }).crypto === 'undefined') {
  (globalThis as unknown as { crypto: unknown }).crypto = webcrypto;
}

import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'fs';
import { json, raw, urlencoded, type NextFunction, type Request, type Response } from 'express';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { join } from 'path';
import { AppModule } from './app/app.module';
import { configureRuntimeDns } from './config/configure-runtime-dns';
import {
  CORS_ALLOWED_HEADERS,
  isCorsOriginAllowed,
  parseCorsOrigins,
} from './config/cors-origin';
import {
  assertProductionTrustProxy,
  resolveTrustProxy,
} from './common/utils/resolve-trust-proxy';
import { initSentry } from './instrument';
import { createResponseCompression } from './common/http/response-compression';

/** Load apps/backend .env files before Secrets Manager so local overrides can win. */
function loadLocalEnvFiles(): void {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const baseCandidates = [
    join(process.cwd(), 'apps/backend'),
    join(__dirname, '..', '..'),
  ];
  // Base env first, then .env.local with override so machine-specific values win.
  for (const dir of baseCandidates) {
    for (const name of [`.env.${nodeEnv}`, '.env']) {
      const path = join(dir, name);
      if (existsSync(path)) {
        loadDotenv({ path, override: false });
      }
    }
  }
  for (const dir of baseCandidates) {
    const localPath = join(dir, '.env.local');
    if (existsSync(localPath)) {
      loadDotenv({ path: localPath, override: true });
    }
  }
}

loadLocalEnvFiles();

// Must run before bootstrap / Nest so Hasura GraphQL clients can resolve hostnames.
configureRuntimeDns();

function usesLocalRedis(): boolean {
  return process.env.USE_LOCAL_REDIS === 'true';
}

async function loadSecrets() {
  const client = new SecretsManagerClient({
    region: process.env.AWS_REGION || 'ca-central-1',
  });

  // More explicit environment detection
  const nodeEnv = process.env.NODE_ENV || 'development';
  const deploymentEnv = process.env.DEPLOYMENT_ENV || nodeEnv;

  const secretName =
    deploymentEnv === 'production'
      ? 'production-rendasua-backend-secrets'
      : 'development-rendasua-backend-secrets';

  console.log(
    `Loading secrets for environment: ${deploymentEnv} (NODE_ENV: ${nodeEnv})`
  );
  console.log(`Using secret name: ${secretName}`);

  try {
    const command = new GetSecretValueCommand({ SecretId: secretName });
    const data = await client.send(command);

    let secrets: Record<string, string> = {};

    if (data.SecretString) {
      secrets = JSON.parse(data.SecretString);
      console.log(`Successfully loaded secrets from: ${secretName}`);
    } else if (data.SecretBinary) {
      const buff = Buffer.from(data.SecretBinary as Uint8Array);
      secrets = JSON.parse(buff.toString('ascii'));
      console.log(`Successfully loaded binary secrets from: ${secretName}`);
    } else {
      console.log(`No secret data found in: ${secretName}`);
      return;
    }

    // Inject into process.env. Force-override keys that must always come from
    // Secrets Manager (platform env / stale task defs must not win).
    const forceFromSecrets = new Set([
      'HASURA_GRAPHQL_ADMIN_SECRET',
      'HASURA_GRAPHQL_ENDPOINT',
      'GOOGLE_MAPS_API_KEY',
      'DATABASE_URL',
      'SESSION_ENCRYPTION_KEY',
      'ASSISTANT_ENABLED',
      'ASSISTANT_WHATSAPP_REPLIES_ENABLED',
      'ASSISTANT_MODEL',
      'ASSISTANT_MAX_HISTORY_MESSAGES',
      'ASSISTANT_MAX_TOOL_ITERATIONS',
      'ASSISTANT_WHATSAPP_MAX_REPLY_CHARS',
    ]);
    // Local Docker Redis (yarn redis:up) — do not overwrite with ECS service DNS.
    if (!usesLocalRedis()) {
      forceFromSecrets.add('REDIS_HOST');
      forceFromSecrets.add('REDIS_PORT');
      forceFromSecrets.add('REDIS_PASSWORD');
    } else {
      console.log(
        `USE_LOCAL_REDIS=true — keeping Redis at ${process.env.REDIS_HOST || 'localhost'}:${process.env.REDIS_PORT || '6379'}`
      );
    }
    for (const [key, value] of Object.entries(secrets)) {
      if (!process.env[key] || forceFromSecrets.has(key)) {
        process.env[key] = String(value);
      }
    }
    console.log(
      `Assistant flags after secrets: ENABLED=${process.env.ASSISTANT_ENABLED} WHATSAPP_REPLIES=${process.env.ASSISTANT_WHATSAPP_REPLIES_ENABLED}`
    );
  } catch (err) {
    console.error(`Failed to load secrets from ${secretName}:`, err);
    // Continue without secrets - some may be in process.env already
  }
}

// Up to 10 images × 10MB each, base64-encoded (~4/3 overhead).
const JSON_BODY_LIMIT = '150mb';

async function bootstrap() {
  // Load secrets BEFORE NestJS starts so SENTRY_DSN from Secrets Manager is available.
  await loadSecrets();
  initSentry();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  // Lightsail container HTTPS endpoint (1 hop): honor X-Forwarded-For for
  // client IP (e.g. Meta CAPI Event Match Quality). Override via TRUST_PROXY.
  const trustProxy = resolveTrustProxy(process.env.TRUST_PROXY);
  // Prod must trust exactly the Lightsail LB hop (IP allowlists depend on req.ip).
  assertProductionTrustProxy(trustProxy);
  app.set('trust proxy', trustProxy);
  // Stripe webhooks require the raw, unparsed request body for signature
  // verification, so they must be registered BEFORE the global JSON parser.
  app.use('/api/stripe-payments/webhook', raw({ type: '*/*' }));
  app.use('/api/stripe-payments/connect/webhook', raw({ type: '*/*' }));
  app.use('/api/business-contracts/webhook', raw({ type: '*/*' }));
  app.use('/api/commerce-integrations/webhooks/shopify', raw({ type: '*/*' }));
  app.use('/api/whatsapp/webhook', raw({ type: '*/*' }));
  app.use('/api/mobile-payments/callback/fedapay', raw({ type: '*/*' }));
  app.use('/api/webhooks/mux', raw({ type: '*/*' }));
  app.use(json({ limit: JSON_BODY_LIMIT }));
  app.use(urlencoded({ extended: true, limit: JSON_BODY_LIMIT }));
  app.use(cookieParser());
  // gzip/brotli for JSON and other compressible responses over 1 KB. Lightsail's load
  // balancer does not compress, so this is the only compression hop. Streams, already
  // encoded responses and binary downloads are skipped (see response-compression.ts).
  app.use(createResponseCompression());

  // Use Winston as the NestJS logger
  app.useLogger(app.get(WINSTON_MODULE_NEST_PROVIDER));

  if (process.env.LOG_FORWARDED_CHAIN === 'true') {
    let forwardedChainLogged = false;
    const chainLogger = app.get(WINSTON_MODULE_NEST_PROVIDER);
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (!forwardedChainLogged) {
        forwardedChainLogged = true;
        const xff = req.headers['x-forwarded-for'];
        const remote = req.socket.remoteAddress ?? '(unknown)';
        const message = `Forwarded chain probe: remote=${remote} x-forwarded-for=${xff ?? '(none)'}`;
        chainLogger.log(message, 'Bootstrap');
      }
      next();
    });
  }

  // CORS: CORS_ORIGIN is a comma list, or * to reflect any browser Origin.
  // Deny unknown origins without throwing — an Error becomes a 500 and a Sentry event.
  const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGIN);

  app.enableCors({
    origin: (origin, callback) => {
      callback(null, isCorsOriginAllowed(origin, corsOrigins));
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
    allowedHeaders: [...CORS_ALLOWED_HEADERS],
    exposedHeaders: ['Retry-After', 'Retry-After-short'],
  });

  const globalPrefix = 'api';
  app.setGlobalPrefix(globalPrefix);

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Rendasua API')
    .setDescription('Rendasua API documentation')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        in: 'header',
      },
      'access-token'
    )
    .build();

  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDocument, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
  const port = process.env.PORT || 3000;

  await app.listen(port);

  const logger = app.get(WINSTON_MODULE_NEST_PROVIDER);
  logger.log(
    `🚀 Application is running on: http://localhost:${port}/${globalPrefix}`,
    'Bootstrap'
  );
  logger.log(
    `📊 Environment: ${process.env.NODE_ENV || 'development'}`,
    'Bootstrap'
  );
  logger.log(`🔧 Log Level: ${process.env.LOG_LEVEL || 'debug'}`, 'Bootstrap');
}

bootstrap().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});
