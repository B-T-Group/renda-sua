import { render, screen } from '@testing-library/react';
import React from 'react';
import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';
import {
  extractUrlImportErrorCode,
  extractUrlImportRetryAfterSeconds,
} from '../../../utils/urlImport';
import UrlImportPasteStep, { getUrlImportErrorMessage } from './UrlImportPasteStep';

let mockLanguage: 'en' | 'fr' = 'en';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string, options?: Record<string, unknown>) => {
      const locale = mockLanguage === 'fr' ? jest.requireActual('../../../../public/locales/fr.json') : jest.requireActual('../../../../public/locales/en.json');
      const value = key
        .split('.')
        .reduce<unknown>(
          (obj, part) =>
            obj && typeof obj === 'object'
              ? (obj as Record<string, unknown>)[part]
              : undefined,
          locale
        );
      const template = typeof value === 'string' ? value : defaultValue ?? key;
      return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
        String(options?.[k] ?? '')
      );
    },
  }),
}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => jest.fn(),
}));

function translator(lang: 'en' | 'fr') {
  const errors: Record<string, string> = (lang === 'en' ? en : fr).business.urlImport.errors;
  return (key: string, defaultValue: string, options?: Record<string, unknown>) => {
    const template = errors[key.replace('business.urlImport.errors.', '')] ?? defaultValue;
    return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(options?.[k] ?? ''));
  };
}

describe('web URL import rate limit copy', () => {
  afterEach(() => {
    mockLanguage = 'en';
  });

  const axiosError = {
    response: {
      status: 429,
      data: {
        success: false,
        code: 'RATE_LIMITED',
        error: 'Too many URL import scans.',
        retryAfterSeconds: 125,
      },
    },
  };

  it('extracts the retry time from an axios 429 and localizes it', () => {
    const code = extractUrlImportErrorCode(axiosError);
    const retry = extractUrlImportRetryAfterSeconds(axiosError);
    expect(code).toBe('RATE_LIMITED');
    expect(retry).toBe(125);
    expect(getUrlImportErrorMessage(translator('en'), code, null, retry)).toBe(
      'You’ve scanned several links recently. Try again in about 3 min.'
    );
    const french = getUrlImportErrorMessage(translator('fr'), code, null, retry);
    expect(french).toBe(
      'Vous avez analysé plusieurs liens récemment. Réessayez dans environ 3 min.'
    );
    expect(french).not.toContain("'");
  });

  it('rounds short waits up to one minute', () => {
    expect(getUrlImportErrorMessage(translator('en'), 'RATE_LIMITED', null, 1)).toContain(
      'about 1 min.'
    );
  });

  it.each([undefined, null, 0, -5, '120', Number.NaN, Number.POSITIVE_INFINITY])(
    'falls back to the generic message when retry time is %s',
    (value) => {
      const err = {
        response: { status: 429, data: { code: 'RATE_LIMITED', retryAfterSeconds: value } },
      };
      const retry = extractUrlImportRetryAfterSeconds(err);
      expect(retry).toBeUndefined();
      expect(getUrlImportErrorMessage(translator('en'), 'RATE_LIMITED', null, retry)).toBe(
        en.business.urlImport.errors.RATE_LIMITED
      );
      expect(getUrlImportErrorMessage(translator('fr'), 'RATE_LIMITED', null, retry)).toBe(
        fr.business.urlImport.errors.RATE_LIMITED
      );
    }
  );

  it('handles burst throttling and non-rate-limit errors', () => {
    const burst = {
      response: { status: 429, data: { message: 'ThrottlerException: Too Many Requests' } },
    };
    expect(extractUrlImportErrorCode(burst)).toBe('RATE_LIMITED');
    expect(extractUrlImportRetryAfterSeconds(burst)).toBeUndefined();
    expect(extractUrlImportRetryAfterSeconds(new Error('network'))).toBeUndefined();
    expect(getUrlImportErrorMessage(translator('en'), 'FETCH_FAILED', null, 120)).toBe(
      en.business.urlImport.errors.FETCH_FAILED
    );
  });

  it.each(['en', 'fr'] as const)('renders the remaining time in %s', (lang) => {
    mockLanguage = lang;
    render(
      <UrlImportPasteStep
        locations={[]}
        locationsLoading={false}
        locationId=""
        onLocationChange={jest.fn()}
        urlInput=""
        onUrlChange={jest.fn()}
        onScan={jest.fn()}
        scanning={false}
        scanProgress={0}
        scanStage="scanning"
        onCancelScan={jest.fn()}
        errorCode="RATE_LIMITED"
        errorFallbackMessage={null}
        retryAfterSeconds={extractUrlImportRetryAfterSeconds(axiosError)}
      />
    );
    expect(
      screen.getByText(
        lang === 'en'
          ? 'You’ve scanned several links recently. Try again in about 3 min.'
          : 'Vous avez analysé plusieurs liens récemment. Réessayez dans environ 3 min.'
      )
    ).toBeTruthy();
  });
});
