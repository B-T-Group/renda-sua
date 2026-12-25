import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

export const AGENT_CONTRACT_ID_TYPES = [
  'id_card',
  'passport',
  'driver_license',
] as const;

export type AgentContractIdType = (typeof AGENT_CONTRACT_ID_TYPES)[number];

export const AGENT_CONTRACT_ACTIVITIES = [
  'business_development',
  'courier',
  'both',
] as const;

export type AgentContractActivity = (typeof AGENT_CONTRACT_ACTIVITIES)[number];

export interface AgentContractEnsureBody {
  language?: 'en' | 'fr';
  nationality?: string;
  idType?: string;
  idNumber?: string;
  idIssueDate?: string;
  idExpiryDate?: string;
  activity?: AgentContractActivity;
}

export interface AgentContractLanguageNeeds {
  needsNationality: boolean;
  needsIdNumber: boolean;
  needsIdDetails?: boolean;
  needsActivity?: boolean;
}

export interface AgentContractStatus {
  required: boolean;
  signed: boolean;
  status: string | null;
  templateKey: string | null;
  language?: 'en' | 'fr';
  byLanguage?: Record<'en' | 'fr', AgentContractLanguageNeeds>;
  needsNationality: boolean;
  needsIdNumber: boolean;
  needsIdDetails?: boolean;
  needsActivity?: boolean;
  missingPhone: boolean;
  missingEmail: boolean;
  signerEmail: string | null;
}

interface StatusResponse {
  success: boolean;
  data: AgentContractStatus;
}

const CONTRACT_CACHE_TTL_MS = 10_000;
let cachedStatus: { value: AgentContractStatus; updatedAt: number; api: unknown } | null = null;
let inflightRequest: { promise: Promise<AgentContractStatus>; api: unknown } | null = null;

export function clearAgentContractCache(): void {
  cachedStatus = null;
  inflightRequest = null;
}

export function useAgentContract(enabled = true) {
  const api = useApiClient();
  const initialCached =
    enabled &&
    cachedStatus &&
    cachedStatus.api === api &&
    Date.now() - cachedStatus.updatedAt < CONTRACT_CACHE_TTL_MS
      ? cachedStatus.value
      : null;
  const [status, setStatus] = useState<AgentContractStatus | null>(initialCached);
  const [loading, setLoading] = useState(enabled && !initialCached);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      if (!enabled) return;
      if (
        !force &&
        cachedStatus &&
        cachedStatus.api === api &&
        Date.now() - cachedStatus.updatedAt < CONTRACT_CACHE_TTL_MS
      ) {
        setStatus(cachedStatus.value);
        setLoading(false);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        let promise: Promise<AgentContractStatus>;
        if (!force && inflightRequest && inflightRequest.api === api) {
          promise = inflightRequest.promise;
        } else {
          promise = api
            .get<StatusResponse>('/agent-contracts/status')
            .then((res) => {
              const data = res.data.data;
              cachedStatus = { value: data, updatedAt: Date.now(), api };
              return data;
            })
            .finally(() => {
              if (inflightRequest?.promise === promise) {
                inflightRequest = null;
              }
            });
          inflightRequest = { promise, api };
        }
        const data = await promise;
        setStatus(data);
      } catch (err: any) {
        setError(err?.response?.data?.message || err?.message || 'Failed to load agreement');
      } finally {
        setLoading(false);
      }
    },
    [api, enabled]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const reload = useCallback(() => load(true), [load]);

  const submit = useCallback(
    async (
      path: 'ensure' | 'resend' | 'refresh',
      body?: AgentContractEnsureBody
    ): Promise<AgentContractStatus | null> => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.post<StatusResponse>(`/agent-contracts/${path}`, body ?? {});
        const data = res.data.data;
        cachedStatus = { value: data, updatedAt: Date.now(), api };
        setStatus(data);
        return data;
      } catch (err: any) {
        setError(err?.response?.data?.message || err?.message || 'Failed to update agreement');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [api]
  );

  return { status, loading, error, reload, submit };
}
