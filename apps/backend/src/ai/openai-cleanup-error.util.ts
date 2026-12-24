import { HttpException, HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import axios from 'axios';

export const CLEANUP_UNAVAILABLE_MESSAGE =
  'Image cleanup is temporarily unavailable. Please try again later.';

/** OpenAI Images host; only errors from this call are treated as provider errors. */
const OPENAI_HOST = 'api.openai.com';

/**
 * 400 error codes / types that mean the photo (or its content) was the problem.
 * Every other 400 (billing hard limit, quota, model access, unknown) is treated
 * as a provider-side failure so users never see "bad image" for our own outage.
 */
const BAD_INPUT_CODES = new Set([
  'invalid_image_file',
  'invalid_image_format',
  'invalid_image',
  'image_parse_error',
  'image_too_large',
  'image_too_small',
  'unsupported_image_media_type',
  'moderation_blocked',
  'content_policy_violation',
  'invalid_base64_image',
]);
const BAD_INPUT_TYPES = new Set(['image_generation_user_error']);

/**
 * Billing/quota — not a per-request rate limit. OpenAI may send these as
 * HTTP 400 or 429 (`credit_balance_exhausted` / `insufficient_quota`).
 * Retrying burns the queue and Sentry without recovering the feature.
 */
const QUOTA_CODES = new Set([
  'credit_balance_exhausted',
  'insufficient_quota',
  'billing_hard_limit_reached',
]);
const QUOTA_TYPES = new Set(['insufficient_quota']);

/** Skip further OpenAI image-edit calls after quota exhaustion. */
export const CLEANUP_QUOTA_CIRCUIT_MS = 2 * 60 * 1000;

export type CleanupFailureKind = 'provider' | 'bad_input';

/** Safe, secret-free description of an OpenAI image-edit failure. */
export interface CleanupFailureDiagnostic {
  kind: CleanupFailureKind;
  /** HTTP status from OpenAI, or null for network failures. */
  status: number | null;
  /** OpenAI error.code, or a network error code such as ECONNRESET. */
  code: string | null;
  /** OpenAI error.type. */
  type: string | null;
  /** Short OpenAI message (truncated, key-like tokens masked). */
  message: string | null;
  model: string | null;
}

/** HttpException carrying a diagnostic that is never sent to the client. */
export class CleanupProviderHttpException extends HttpException {
  constructor(
    response: string | Record<string, unknown>,
    status: HttpStatus,
    readonly diagnostic: CleanupFailureDiagnostic
  ) {
    super(response, status);
  }
}

const MAX_MESSAGE_LENGTH = 300;

/** Mask anything that looks like a key/token and cap the length. */
export function sanitizeProviderMessage(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  return raw
    .replace(/\b(sk|rk|pk)-[A-Za-z0-9_-]{6,}/g, '$1-***')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1***')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH);
}

function asString(v: unknown): string | null {
  return typeof v === 'string' && v ? v.slice(0, 80) : null;
}

function readOpenAiError(data: unknown): {
  code: string | null;
  type: string | null;
  message: string | null;
} {
  const err =
    data && typeof data === 'object'
      ? (data as { error?: Record<string, unknown> }).error
      : undefined;
  return {
    code: asString(err?.code),
    type: asString(err?.type),
    message: sanitizeProviderMessage(err?.message),
  };
}

function isOpenAiRequest(error: { config?: { url?: string } }): boolean {
  return (error.config?.url ?? '').includes(OPENAI_HOST);
}

/**
 * Classify an axios failure from the OpenAI image edit call.
 * Returns null when the error did not come from OpenAI (e.g. fetching the
 * source photo failed), so callers keep their existing handling.
 */
export function classifyOpenAiCleanupError(
  error: unknown,
  model?: string | null
): CleanupFailureDiagnostic | null {
  if (!axios.isAxiosError(error) || !isOpenAiRequest(error)) return null;
  const modelName = asString(model);
  const status = error.response?.status ?? null;
  if (status === null) {
    return {
      kind: 'provider',
      status: null,
      code: asString(error.code),
      type: 'network',
      message: sanitizeProviderMessage(error.message),
      model: modelName,
    };
  }
  const detail = readOpenAiError(error.response?.data);
  const badInput =
    status === 400 &&
    ((detail.code !== null && BAD_INPUT_CODES.has(detail.code)) ||
      (detail.type !== null && BAD_INPUT_TYPES.has(detail.type)));
  return {
    kind: badInput ? 'bad_input' : 'provider',
    status,
    ...detail,
    model: modelName,
  };
}

/** True when OpenAI refused because the org has no credits / hit a billing cap. */
export function isCleanupQuotaFailure(
  diagnostic: CleanupFailureDiagnostic
): boolean {
  if (diagnostic.kind !== 'provider') return false;
  if (diagnostic.code !== null && QUOTA_CODES.has(diagnostic.code)) return true;
  return diagnostic.type !== null && QUOTA_TYPES.has(diagnostic.type);
}

/**
 * Quota exhaustion is not retryable; only a true rate-limit 429 is.
 * Clients and SQS should not treat billing 429s as "slow down and retry".
 */
export function providerUnavailableHttpStatus(
  diagnostic: CleanupFailureDiagnostic
): HttpStatus {
  if (isCleanupQuotaFailure(diagnostic)) {
    return HttpStatus.SERVICE_UNAVAILABLE;
  }
  if (diagnostic.status === 429) {
    return HttpStatus.TOO_MANY_REQUESTS;
  }
  return HttpStatus.SERVICE_UNAVAILABLE;
}

/** Report a provider-side failure to Sentry with safe tags only. */
export function reportCleanupProviderFailure(
  diagnostic: CleanupFailureDiagnostic
): void {
  try {
    Sentry.withScope((scope) => {
      scope.setTag('feature', 'ai_image_cleanup');
      scope.setTag('openai_status', String(diagnostic.status ?? 'network'));
      scope.setTag('openai_code', diagnostic.code ?? 'unknown');
      scope.setTag('openai_model', diagnostic.model ?? 'unknown');
      scope.setTag(
        'openai_quota',
        isCleanupQuotaFailure(diagnostic) ? 'yes' : 'no'
      );
      scope.setExtra('openai_type', diagnostic.type);
      scope.setExtra('openai_message', diagnostic.message);
      scope.setFingerprint([
        'ai_image_cleanup_provider',
        String(diagnostic.status ?? 'network'),
        diagnostic.code ?? 'unknown',
      ]);
      Sentry.captureException(
        new Error(
          `OpenAI image cleanup failed (status ${diagnostic.status ?? 'network'}, code ${diagnostic.code ?? 'unknown'})`
        ),
        { captureContext: { level: 'error' } }
      );
    });
  } catch {
    // Sentry must never break the cleanup path.
  }
}

/** Diagnostic attached to a cleanup failure, if any. */
export function getCleanupFailureDiagnostic(
  error: unknown
): CleanupFailureDiagnostic | null {
  return error instanceof CleanupProviderHttpException
    ? error.diagnostic
    : null;
}

/** Compact JSON saved on the result row and the site_event payload. */
export function toCleanupErrorDetail(
  diagnostic: CleanupFailureDiagnostic
): Record<string, unknown> {
  return {
    kind: diagnostic.kind,
    status: diagnostic.status,
    code: diagnostic.code,
    type: diagnostic.type,
    message: diagnostic.message,
    model: diagnostic.model,
  };
}
