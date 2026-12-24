import { HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AxiosError } from 'axios';
import { AiService } from './ai.service';
import {
  CLEANUP_QUOTA_CIRCUIT_MS,
  CLEANUP_UNAVAILABLE_MESSAGE,
  CleanupProviderHttpException,
  classifyOpenAiCleanupError,
  getCleanupFailureDiagnostic,
  isCleanupQuotaFailure,
  providerUnavailableHttpStatus,
  reportCleanupProviderFailure,
  sanitizeProviderMessage,
  toCleanupErrorDetail,
} from './openai-cleanup-error.util';

jest.mock('@sentry/nestjs', () => {
  const scope = {
    setTag: jest.fn(),
    setExtra: jest.fn(),
    setFingerprint: jest.fn(),
  };
  return {
    withScope: jest.fn((cb: (s: typeof scope) => void) => cb(scope)),
    captureException: jest.fn(),
    __scope: scope,
  };
});

const OPENAI_URL = 'https://api.openai.com/v1/images/edits';

function axiosError(
  status: number | null,
  body?: unknown,
  opts: { url?: string; code?: string } = {}
): AxiosError {
  const err = new AxiosError(
    status ? `Request failed with status code ${status}` : 'connect failed',
    opts.code,
    { url: opts.url ?? OPENAI_URL } as any,
    {},
    status
      ? ({ status, data: body, headers: {}, statusText: '', config: {} } as any)
      : undefined
  );
  return err;
}

describe('classifyOpenAiCleanupError', () => {
  it.each([
    [401, { error: { code: 'invalid_api_key', message: 'bad key' } }],
    [403, { error: { code: 'model_access_denied', message: 'no access' } }],
    [404, { error: { code: 'model_not_found', message: 'gone' } }],
    [429, { error: { code: 'rate_limit_exceeded', message: 'slow down' } }],
    [500, { error: { type: 'server_error', message: 'oops' } }],
    [503, undefined],
    [400, { error: { code: 'billing_hard_limit_reached', message: 'limit' } }],
    [400, { error: { code: 'insufficient_quota', message: 'quota' } }],
    [400, { error: { code: 'model_not_found', message: 'retired' } }],
    [400, { error: { message: 'Unsupported parameter' } }],
  ])('treats %s as a provider failure', (status, body) => {
    const d = classifyOpenAiCleanupError(axiosError(status, body), 'm');
    expect(d?.kind).toBe('provider');
    expect(d?.status).toBe(status);
    expect(d?.model).toBe('m');
  });

  it('treats OpenAI quota codes as quota failures on 400 or 429', () => {
    const quota429 = classifyOpenAiCleanupError(
      axiosError(429, {
        error: {
          code: 'credit_balance_exhausted',
          type: 'insufficient_quota',
          message: 'You have no credits remaining',
        },
      })
    )!;
    const quota400 = classifyOpenAiCleanupError(
      axiosError(400, { error: { code: 'insufficient_quota', message: 'quota' } })
    )!;
    const rateLimit = classifyOpenAiCleanupError(
      axiosError(429, { error: { code: 'rate_limit_exceeded', message: 'slow' } })
    )!;
    expect(isCleanupQuotaFailure(quota429)).toBe(true);
    expect(isCleanupQuotaFailure(quota400)).toBe(true);
    expect(isCleanupQuotaFailure(rateLimit)).toBe(false);
    expect(providerUnavailableHttpStatus(quota429)).toBe(
      HttpStatus.SERVICE_UNAVAILABLE
    );
    expect(providerUnavailableHttpStatus(rateLimit)).toBe(
      HttpStatus.TOO_MANY_REQUESTS
    );
  });

  it('keeps true bad-input 400s distinguishable by OpenAI code or type', () => {
    expect(
      classifyOpenAiCleanupError(
        axiosError(400, { error: { code: 'invalid_image_file', message: 'x' } })
      )?.kind
    ).toBe('bad_input');
    expect(
      classifyOpenAiCleanupError(
        axiosError(400, {
          error: { type: 'image_generation_user_error', code: 'moderation_blocked' },
        })
      )?.kind
    ).toBe('bad_input');
  });

  it('treats network failures as provider failures with the network code', () => {
    const d = classifyOpenAiCleanupError(
      axiosError(null, undefined, { code: 'ECONNRESET' })
    );
    expect(d).toMatchObject({ kind: 'provider', status: null, code: 'ECONNRESET' });
  });

  it('keeps a bad-image code as a provider failure unless the status is 400', () => {
    expect(
      classifyOpenAiCleanupError(
        axiosError(401, { error: { code: 'invalid_image_file', message: 'bad' } })
      )?.kind
    ).toBe('provider');
    expect(
      classifyOpenAiCleanupError(
        axiosError(400, { error: { code: ' invalid_image_file', message: 'bad' } })
      )?.kind
    ).toBe('provider');
  });

  it('drops a blank provider message', () => {
    expect(sanitizeProviderMessage('   ')).toBeNull();
    expect(sanitizeProviderMessage(12)).toBeNull();
    expect(getCleanupFailureDiagnostic(new Error('x'))).toBeNull();
  });

  it('ignores errors that did not come from OpenAI', () => {
    expect(
      classifyOpenAiCleanupError(
        axiosError(500, undefined, { url: 'https://bucket.s3.amazonaws.com/a.jpg' })
      )
    ).toBeNull();
    expect(classifyOpenAiCleanupError(new Error('boom'))).toBeNull();
  });

  it('masks key-like tokens and caps message length', () => {
    const msg = sanitizeProviderMessage(
      `Incorrect API key provided: sk-proj-abcdef1234567890. Bearer abc.def ${'x'.repeat(500)}`
    ) as string;
    expect(msg).not.toContain('abcdef1234567890');
    expect(msg).not.toContain('abc.def');
    expect(msg.length).toBeLessThanOrEqual(300);
  });
});

describe('Sentry report + detail', () => {
  it('tags status, code and model without message bodies in tags', () => {
    const d = classifyOpenAiCleanupError(
      axiosError(400, { error: { code: 'billing_hard_limit_reached', message: 'limit' } }),
      'gpt-image-2.6-flare'
    )!;
    reportCleanupProviderFailure(d);
    const scope = (Sentry as any).__scope;
    expect(scope.setTag).toHaveBeenCalledWith('openai_status', '400');
    expect(scope.setTag).toHaveBeenCalledWith('openai_code', 'billing_hard_limit_reached');
    expect(scope.setTag).toHaveBeenCalledWith('openai_model', 'gpt-image-2.6-flare');
    expect(scope.setTag).toHaveBeenCalledWith('openai_quota', 'yes');
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('does not throw when Sentry itself fails', () => {
    (Sentry.withScope as jest.Mock).mockImplementationOnce(() => {
      throw new Error('sentry down');
    });
    expect(() =>
      reportCleanupProviderFailure({
        kind: 'provider',
        status: 500,
        code: 'server_error',
        type: 'server_error',
        message: 'oops',
        model: 'gpt-image-2.6-flare',
      })
    ).not.toThrow();
  });

  it('serialises a compact detail with no extra fields', () => {
    const d = classifyOpenAiCleanupError(
      axiosError(403, { error: { code: 'x', type: 'y', message: 'z' } }),
      'm'
    )!;
    expect(toCleanupErrorDetail(d)).toEqual({
      kind: 'provider',
      status: 403,
      code: 'x',
      type: 'y',
      message: 'z',
      model: 'm',
    });
  });
});

describe('AiService.cleanupProductImage error mapping', () => {
  function make() {
    const config = { get: jest.fn().mockReturnValue('test-key') };
    const service = new AiService(config as any, {} as any);
    jest
      .spyOn(service as any, 'resolveCleanupImageFile')
      .mockResolvedValue({ buffer: Buffer.from('a'), mimeType: 'image/jpeg', filename: 'a.jpg' });
    return service;
  }
  async function failWith(service: AiService, err: unknown) {
    jest.spyOn(require('axios').default, 'post').mockRejectedValue(err);
    return service
      .cleanupProductImage({ imageUrl: 'https://x/a.jpg' })
      .then(() => null, (e) => e);
  }

  afterEach(() => jest.restoreAllMocks());

  it.each([
    [401, HttpStatus.SERVICE_UNAVAILABLE, { error: { code: 'c' } }],
    [403, HttpStatus.SERVICE_UNAVAILABLE, { error: { code: 'c' } }],
    [404, HttpStatus.SERVICE_UNAVAILABLE, { error: { code: 'c' } }],
    [
      429,
      HttpStatus.TOO_MANY_REQUESTS,
      { error: { code: 'rate_limit_exceeded' } },
    ],
    [
      429,
      HttpStatus.SERVICE_UNAVAILABLE,
      {
        error: {
          code: 'credit_balance_exhausted',
          type: 'insufficient_quota',
        },
      },
    ],
    [500, HttpStatus.SERVICE_UNAVAILABLE, { error: { code: 'c' } }],
  ])('maps %s to HTTP %s', async (status, http, body) => {
    const e = await failWith(make(), axiosError(status, body));
    expect(e).toBeInstanceOf(CleanupProviderHttpException);
    expect(e.message).toBe(CLEANUP_UNAVAILABLE_MESSAGE);
    expect(e.getStatus()).toBe(http);
    expect(getCleanupFailureDiagnostic(e)).toMatchObject({ status, kind: 'provider' });
  });

  it('maps a 400 billing/model error to unavailable but invalid image to generic', async () => {
    const billing = await failWith(
      make(),
      axiosError(400, { error: { code: 'billing_hard_limit_reached', message: 'limit' } })
    );
    expect(billing.message).toBe(CLEANUP_UNAVAILABLE_MESSAGE);
    const bad = await failWith(
      make(),
      axiosError(400, { error: { code: 'invalid_image_file', message: 'bad image' } })
    );
    expect(bad.message).toBe('Failed to cleanup image');
    expect(bad.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(getCleanupFailureDiagnostic(bad)?.kind).toBe('bad_input');
  });

  it('maps network errors to unavailable and keeps the timeout wording', async () => {
    const net = await failWith(make(), axiosError(null, undefined, { code: 'ECONNRESET' }));
    expect(net.message).toBe(CLEANUP_UNAVAILABLE_MESSAGE);
    const timeout = await failWith(make(), axiosError(null, undefined, { code: 'ECONNABORTED' }));
    expect(timeout.message).toBe('Request timeout. Please try again.');
    expect(getCleanupFailureDiagnostic(timeout)?.code).toBe('ECONNABORTED');
  });

  it('opens a quota circuit so later cleanups skip OpenAI and Sentry', async () => {
    const service = make();
    const axiosPost = jest
      .spyOn(require('axios').default, 'post')
      .mockRejectedValue(
        axiosError(429, {
          error: {
            code: 'credit_balance_exhausted',
            type: 'insufficient_quota',
            message: 'You have no credits remaining',
          },
        })
      );
    (Sentry.captureException as jest.Mock).mockClear();

    const first = await service
      .cleanupProductImage({ imageUrl: 'https://x/a.jpg' })
      .then(
        () => null,
        (e) => e
      );
    expect(first.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);

    axiosPost.mockClear();
    (Sentry.captureException as jest.Mock).mockClear();
    const second = await service
      .cleanupProductImage({ imageUrl: 'https://x/a.jpg' })
      .then(
        () => null,
        (e) => e
      );
    expect(axiosPost).not.toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
    expect(second.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(getCleanupFailureDiagnostic(second)?.code).toBe(
      'credit_balance_exhausted'
    );
  });

  it('calls OpenAI again after the quota circuit expires', async () => {
    const service = make();
    const now = 1_700_000_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(now);
    const axiosPost = jest
      .spyOn(require('axios').default, 'post')
      .mockRejectedValue(
        axiosError(429, {
          error: { code: 'credit_balance_exhausted', type: 'insufficient_quota' },
        })
      );
    await service.cleanupProductImage({ imageUrl: 'https://x/a.jpg' }).catch(() => undefined);

    jest.spyOn(Date, 'now').mockReturnValue(now + CLEANUP_QUOTA_CIRCUIT_MS + 1);
    axiosPost.mockClear();
    axiosPost.mockRejectedValueOnce(
      axiosError(429, { error: { code: 'rate_limit_exceeded' } })
    );
    const after = await service
      .cleanupProductImage({ imageUrl: 'https://x/a.jpg' })
      .then(
        () => null,
        (e) => e
      );
    expect(axiosPost).toHaveBeenCalled();
    expect(after.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
  });

  it('does not open the quota circuit for a true rate-limit 429', async () => {
    const service = make();
    const axiosPost = jest
      .spyOn(require('axios').default, 'post')
      .mockRejectedValue(
        axiosError(429, { error: { code: 'rate_limit_exceeded', message: 'slow' } })
      );
    await service.cleanupProductImage({ imageUrl: 'https://x/a.jpg' }).catch(() => undefined);
    axiosPost.mockClear();
    axiosPost.mockRejectedValueOnce(
      axiosError(500, { error: { code: 'server_error' } })
    );
    const second = await service
      .cleanupProductImage({ imageUrl: 'https://x/a.jpg' })
      .then(
        () => null,
        (e) => e
      );
    expect(axiosPost).toHaveBeenCalled();
    expect(second.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
  });

  it('never exposes the diagnostic in the client response body', async () => {
    const e = await failWith(
      make(),
      axiosError(400, { error: { code: 'billing_hard_limit_reached', message: 'limit' } })
    );
    expect(JSON.stringify(e.getResponse())).not.toContain('billing_hard_limit_reached');
  });
});
