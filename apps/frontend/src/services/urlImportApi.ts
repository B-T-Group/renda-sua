import type { AxiosInstance } from 'axios';
import { businessItemsApiParams } from '../utils/businessItemsApiParams';
import {
  mergeUrlImportEnrichment,
  URL_IMPORT_ENRICH_TIMEOUT_MS,
  withUrlImportTimeout,
  type UrlImportLanguage,
} from '../utils/urlImportEnrichment';
import type {
  CandidateCreateOverride,
  UrlImportCandidate,
  UrlImportCreateStatusData,
  UrlImportSession,
} from '../utils/urlImport';

const BASE = '/business-items/url-import';

export interface StartUrlImportScanResponse {
  sessionId: string;
  status: 'scanning';
  maxProducts: number;
}

export interface StartUrlImportCreateBody {
  candidateIds: string[];
  businessLocationId?: string;
  overrides?: Record<string, CandidateCreateOverride>;
}

export interface StartUrlImportCreateResponse {
  sessionId: string;
  createStatus: 'creating';
  totalSelected: number;
}

export async function startUrlImportScan(
  apiClient: AxiosInstance,
  url: string,
  businessId?: string
): Promise<StartUrlImportScanResponse> {
  const { data } = await apiClient.post<{
    success: boolean;
    data: StartUrlImportScanResponse;
  }>(`${BASE}/scan`, { url }, businessItemsApiParams(businessId));
  return data.data;
}

export async function getUrlImportSession(
  apiClient: AxiosInstance,
  sessionId: string,
  businessId?: string
): Promise<UrlImportSession> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: { session: UrlImportSession };
  }>(
    `${BASE}/sessions/${encodeURIComponent(sessionId)}`,
    businessItemsApiParams(businessId)
  );
  return data.data.session;
}

export async function fetchUrlImportPreviewBlobUrl(
  apiClient: AxiosInstance,
  previewPath: string,
  businessId?: string,
  signal?: AbortSignal
): Promise<string> {
  const normalizedPath = previewPath.startsWith('/')
    ? previewPath
    : `/${previewPath}`;
  const { data } = await apiClient.get<Blob>(normalizedPath, {
    ...businessItemsApiParams(businessId),
    responseType: 'blob',
    signal,
  });
  return URL.createObjectURL(data);
}

export async function enrichUrlImport(
  apiClient: AxiosInstance,
  session: UrlImportSession,
  candidateIds: string[],
  language: UrlImportLanguage,
  businessId?: string
): Promise<UrlImportSession> {
  return withUrlImportTimeout(async (signal) => {
    const { data } = await apiClient.post<{
      success: boolean;
      data: { session: UrlImportSession; candidates: UrlImportCandidate[] };
    }>(
      BASE + '/sessions/' + encodeURIComponent(session.sessionId) + '/enrich',
      { candidateIds, language },
      {
        ...businessItemsApiParams(businessId),
        timeout: URL_IMPORT_ENRICH_TIMEOUT_MS,
        signal,
      }
    );
    return mergeUrlImportEnrichment(session, candidateIds, data);
  });
}

export async function startUrlImportCreate(
  apiClient: AxiosInstance,
  sessionId: string,
  body: StartUrlImportCreateBody,
  businessId?: string
): Promise<StartUrlImportCreateResponse> {
  const { data } = await apiClient.post<{
    success: boolean;
    data: StartUrlImportCreateResponse;
  }>(
    `${BASE}/sessions/${encodeURIComponent(sessionId)}/create`,
    body,
    businessItemsApiParams(businessId)
  );
  return data.data;
}

export async function getUrlImportCreateStatus(
  apiClient: AxiosInstance,
  sessionId: string,
  businessId?: string
): Promise<UrlImportCreateStatusData> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: UrlImportCreateStatusData;
  }>(
    `${BASE}/sessions/${encodeURIComponent(sessionId)}/create-status`,
    businessItemsApiParams(businessId)
  );
  return data.data;
}
