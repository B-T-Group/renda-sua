import { Platform } from 'react-native';
import { getEnv } from '../config/auth0';
import { buildActivePersonaHeaders } from '../utils/activePersonaStorage';
import { api } from './apiClient';
import Auth0DirectService from './auth0DirectService';
import {
  mergeUrlImportEnrichment,
  withUrlImportTimeout,
  type UrlImportLanguage,
} from '../utils/urlImportEnrichment';
import type {
  UrlImportCandidate,
  UrlImportCandidateOverride,
  UrlImportCreateStartData,
  UrlImportCreateStatusData,
  UrlImportScanStartData,
  UrlImportSession,
} from '../types/business/urlImport';

const BASE_PATH = '/business-items/url-import';

function getApiBaseUrl(): string {
  const raw = getEnv().apiUrl ?? 'https://prod.api.rendasua.com/api';
  return raw.replace(/\/+$/, '');
}

/**
 * Resolves a server-returned relative previewPath into a full API URL.
 * Never hotlinks external URLs; only accepts paths under /business-items/url-import/.
 */
export function buildUrlImportPreviewUrl(previewPath: string | null | undefined): string | null {
  if (!previewPath || typeof previewPath !== 'string') return null;
  const trimmed = previewPath.trim();
  if (!trimmed.startsWith('/')) return null;
  if (!trimmed.includes('/business-items/url-import/')) return null;
  const base = getApiBaseUrl();
  // Avoid double /api prefix if backend returned /api/business-items/...
  if (trimmed.startsWith('/api/') && base.endsWith('/api')) {
    return `${base.slice(0, -4)}${trimmed}`;
  }
  return `${base}${trimmed}`;
}

/** Auth headers required for server-proxied preview thumbnails. */
export async function getUrlImportPreviewHeaders(): Promise<Record<string, string>> {
  const [token, personaHeaders] = await Promise.all([
    Auth0DirectService.getAccessToken(),
    buildActivePersonaHeaders(),
  ]);
  const headers: Record<string, string> = {
    Accept: 'image/webp,image/*;q=0.8',
    ...personaHeaders,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    headers['x-rendasua-platform'] = Platform.OS;
  }
  return headers;
}

export const urlImportApi = {
  startScan: (
    url: string
  ): Promise<{ success: boolean; data: UrlImportScanStartData; error?: string }> =>
    api.post(`${BASE_PATH}/scan`, { url }),

  getSession: (
    sessionId: string
  ): Promise<{ success: boolean; data: { session: UrlImportSession }; error?: string }> =>
    api.get(`${BASE_PATH}/sessions/${encodeURIComponent(sessionId)}`),

  enrich: (
    session: UrlImportSession,
    candidateIds: string[],
    language: UrlImportLanguage
  ): Promise<UrlImportSession> =>
    withUrlImportTimeout(async (signal) => {
      const res = await api.post<{
        success: boolean;
        data: { session: UrlImportSession; candidates: UrlImportCandidate[] };
      }>(
        BASE_PATH +
          '/sessions/' +
          encodeURIComponent(session.sessionId) +
          '/enrich',
        { candidateIds, language },
        { signal }
      );
      return mergeUrlImportEnrichment(session, candidateIds, res);
    }),

  startCreate: (
    sessionId: string,
    body: {
      candidateIds: string[];
      businessLocationId?: string;
      overrides?: Record<string, UrlImportCandidateOverride>;
    }
  ): Promise<{ success: boolean; data: UrlImportCreateStartData; error?: string }> =>
    api.post(`${BASE_PATH}/sessions/${encodeURIComponent(sessionId)}/create`, body),

  getCreateStatus: (
    sessionId: string
  ): Promise<{ success: boolean; data: UrlImportCreateStatusData; error?: string }> =>
    api.get(`${BASE_PATH}/sessions/${encodeURIComponent(sessionId)}/create-status`),
};
