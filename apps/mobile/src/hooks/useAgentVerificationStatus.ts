import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/apiClient';
import { agentApi } from '../services/agentApi';
import {
  DASHBOARD_CACHE_KEYS,
  getDashboardCacheGeneration,
  getProfileMeEpoch,
  setProfileMeCache,
  shareInflight,
} from '../utils/dashboardDataCache';

type IdDocumentResponse = { hasIdDocument: boolean; idDocumentStatus?: IdDocumentStatus };

/** Same /users/me request (and cache) as useProfileMe, so Home asks once. */
async function loadMe() {
  const gen = getDashboardCacheGeneration();
  const epoch = getProfileMeEpoch();
  const res = await shareInflight(DASHBOARD_CACHE_KEYS.profileMe, () => agentApi.users.getMe());
  if (gen === getDashboardCacheGeneration() && epoch !== getProfileMeEpoch()) {
    return loadMe();
  }
  if (res?.success && res.user && gen === getDashboardCacheGeneration()) {
    setProfileMeCache({ me: res.user, auth0User: res.auth0User });
  }
  return res;
}

type AgentStatus = 'active' | 'suspended';

export type IdDocumentStatus = 'missing' | 'pending' | 'rejected' | 'approved';

export interface AgentVerificationStatus {
  agentStatus: AgentStatus;
  isVerified: boolean;
  hasIdDocument: boolean;
  idDocumentStatus: IdDocumentStatus;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export interface UseAgentVerificationStatusOptions {
  enabled?: boolean;
  /** When /users/me already confirms agent.is_verified, skip the ID document probe. */
  knownVerified?: boolean;
}

export function useAgentVerificationStatus(
  options: UseAgentVerificationStatusOptions = {}
): AgentVerificationStatus {
  const enabled = options.enabled !== false;
  const knownVerified = options.knownVerified === true;
  const [agentStatus, setAgentStatus] = useState<AgentStatus>('active');
  const [isVerified, setIsVerified] = useState(knownVerified);
  const [hasIdDocument, setHasIdDocument] = useState(knownVerified);
  const [idDocumentStatus, setIdDocumentStatus] = useState<IdDocumentStatus>(
    knownVerified ? 'approved' : 'missing'
  );
  const [loading, setLoading] = useState(enabled && !knownVerified);
  const [error, setError] = useState<string | null>(null);

  const fetch = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    if (knownVerified) {
      setIsVerified(true);
      setHasIdDocument(true);
      setIdDocumentStatus('approved');
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const meRes = await loadMe();
      const agent = meRes?.user?.agent;
      const verified = !!agent?.is_verified;
      setIsVerified(verified);
      setAgentStatus((agent?.status ?? 'active') as AgentStatus);

      if (verified) {
        setHasIdDocument(true);
        setIdDocumentStatus('approved');
        return;
      }

      const idRes = await shareInflight('agent:idDocument', () =>
        api.get<IdDocumentResponse>('/uploads/me/has-id-document')
      );

      const hasDoc = !!idRes?.hasIdDocument;
      setHasIdDocument(hasDoc);
      setIdDocumentStatus(
        idRes?.idDocumentStatus ?? (hasDoc ? 'pending' : 'missing')
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Erreur';
      setError(msg);
      setIsVerified(false);
      setHasIdDocument(false);
      setIdDocumentStatus('missing');
      setAgentStatus('active');
    } finally {
      setLoading(false);
    }
  }, [enabled, knownVerified]);

  useEffect(() => {
    if (enabled) {
      void fetch();
    } else {
      setLoading(false);
    }
  }, [enabled, fetch]);

  return {
    agentStatus,
    isVerified: knownVerified || isVerified,
    hasIdDocument: knownVerified || hasIdDocument,
    idDocumentStatus: knownVerified ? 'approved' : idDocumentStatus,
    loading: enabled ? (knownVerified ? false : loading) : false,
    error,
    refetch: fetch,
  };
}
