import { readFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/auth0', () => ({
  getEnv: () => ({ apiUrl: 'https://dev.api.rendasua.com/api' }),
}));
vi.mock('../services/auth0DirectService', () => ({
  default: {
    getAccessToken: vi.fn().mockResolvedValue('token'),
    refreshAccessTokenDetailed: vi.fn(),
  },
}));
vi.mock('../utils/activePersonaStorage', () => ({
  buildActivePersonaHeaders: vi.fn().mockResolvedValue({}),
}));

import { apiRequest } from '../services/apiClient';
import {
  getUrlImportRetryAfterSeconds,
  localizeUrlImportError,
  type TranslateFn,
} from './urlImport';

function translator(lang: 'en' | 'fr'): TranslateFn {
  const locale = JSON.parse(
    readFileSync(join(__dirname, '..', 'i18n', 'locales', lang + '.json'), 'utf8')
  ) as { business: { urlImport: { errors: Record<string, string> } } };
  return (key, defaultValue, options) => {
    const short = key.replace('business.urlImport.errors.', '');
    const template = locale.business.urlImport.errors[short] ?? defaultValue;
    return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(options?.[k] ?? ''));
  };
}

async function requestError(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: false,
      status,
      statusText: 'Error',
      text: async () => JSON.stringify(body),
    })
  );
  try {
    await apiRequest('/business-items/url-import/scan', { method: 'POST' });
  } catch (err) {
    return err as Error & { code?: string; status?: number; retryAfterSeconds?: number; data?: unknown };
  }
  throw new Error('Expected request to fail');
}

describe('mobile URL import rate limit copy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves retryAfterSeconds from a 429 response and localizes the message', async () => {
    const body = {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Too many URL import scans.',
      retryAfterSeconds: 125,
    };
    const err = await requestError(429, body);
    expect(err).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      retryAfterSeconds: 125,
      data: body,
    });
    const retry = getUrlImportRetryAfterSeconds(err);
    expect(localizeUrlImportError(err.code, err.message, translator('en'), retry)).toBe(
      'You’ve scanned several links recently. Try again in about 3 min.'
    );
    const fr = localizeUrlImportError(err.code, err.message, translator('fr'), retry);
    expect(fr).toBe('Vous avez analysé plusieurs liens récemment. Réessayez dans environ 3 min.');
    expect(fr).not.toContain("'");
  });

  it('shows at least one minute', () => {
    expect(localizeUrlImportError('RATE_LIMITED', null, translator('en'), 5)).toContain(
      'about 1 min.'
    );
  });

  it.each([undefined, null, 0, -10, Number.NaN, Number.POSITIVE_INFINITY])(
    'falls back to the generic message for retryAfterSeconds=%s',
    (value) => {
      expect(localizeUrlImportError('RATE_LIMITED', null, translator('en'), value)).toBe(
        'You’ve scanned several links recently. Please wait a bit before scanning another page.'
      );
      expect(localizeUrlImportError('RATE_LIMITED', null, translator('fr'), value)).toBe(
        'Vous avez analysé plusieurs liens récemment. Patientez un instant avant d’en analyser un autre.'
      );
    }
  );

  it('keeps other errors unchanged', async () => {
    const err = await requestError(429, {
      statusCode: 429,
      message: 'ThrottlerException: Too Many Requests',
    });
    expect(err.retryAfterSeconds).toBeUndefined();
    expect(getUrlImportRetryAfterSeconds(err)).toBeUndefined();

    const invalid = await requestError(429, {
      code: 'RATE_LIMITED',
      error: 'Limited',
      retryAfterSeconds: '120',
    });
    expect(invalid.retryAfterSeconds).toBeUndefined();

    expect(localizeUrlImportError('FETCH_FAILED', null, translator('en'), 120)).toBe(
      localizeUrlImportError('FETCH_FAILED', null, translator('en'))
    );
  });
});
