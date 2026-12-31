/**
 * Unauthenticated REST calls to the Rendasua Nest API (e.g. public catalog).
 * Avoids Auth0 refresh logic from {@link apiClient} on unexpected 401s.
 */

import { getEnv } from '../config/auth0';
import { parseAddressRetryAfter } from './addressRateLimit';
import { applyBuyerPrices } from '../utils/buyerPrices';
import { CLIENT_PLATFORM_HEADERS } from './clientPlatformHeaders';

function baseUrl(): string {
  return getEnv().apiUrl ?? 'https://prod.api.rendasua.com/api';
}

function mergeHeaders(
  extra?: Record<string, string>
): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...CLIENT_PLATFORM_HEADERS,
    ...(extra ?? {}),
  };
}

function buildUrl(endpoint: string, params?: Record<string, string | number | boolean | undefined>): string {
  const path = endpoint.startsWith('http')
    ? endpoint
    : `${baseUrl()}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
  if (!params) return path;
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '') continue;
    search.set(k, String(v));
  }
  const q = search.toString();
  return q ? `${path}?${q}` : path;
}

export async function publicApiGet<T>(
  endpoint: string,
  params?: Record<string, string | number | boolean | undefined>,
  init?: { signal?: AbortSignal }
): Promise<T> {
  const url = buildUrl(endpoint, params);
  const res = await fetch(url, {
    method: 'GET',
    headers: mergeHeaders(),
    signal: init?.signal,
  });
  const text = await res.text();
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = text ? (JSON.parse(text) as { message?: string }) : null;
      if (body?.message) message = body.message;
    } catch {
      /* ignore */
    }
    const error = new Error(message || `HTTP ${res.status}`) as Error & {
      status?: number;
      retryAfterSeconds?: number;
    };
    if (res.status === 429) {
      error.status = 429;
      error.retryAfterSeconds = parseAddressRetryAfter(
        res.headers?.get('Retry-After'),
        res.headers?.get('Retry-After-short')
      );
    }
    throw error;
  }
  if (!text) return undefined as T;
  // Clients see the buyer price (see utils/buyerPrices.ts).
  return applyBuyerPrices(JSON.parse(text)) as T;
}

export async function publicApiPost<T>(
  endpoint: string,
  body: unknown,
  init?: { signal?: AbortSignal; headers?: Record<string, string> }
): Promise<T> {
  const url = buildUrl(endpoint);
  const res = await fetch(url, {
    method: 'POST',
    headers: mergeHeaders(init?.headers),
    body: JSON.stringify(body ?? {}),
    signal: init?.signal,
  });
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = {};
  }
  if (!res.ok) {
    const o = parsed as { message?: string; error?: string };
    const message = o?.error || o?.message || res.statusText || `HTTP ${res.status}`;
    throw new Error(message);
  }
  return parsed as T;
}
