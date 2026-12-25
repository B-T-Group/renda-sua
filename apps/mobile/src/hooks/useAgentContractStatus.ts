import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  agentContractApi,
  type AgentContractStatus,
} from '../services/agentContractApi';
import { agentNeedsContract } from '../utils/agentClaimSetupGate';
import {
  DASHBOARD_CACHE_KEYS,
  getAgentContractStatusCache,
  getDashboardCacheGeneration,
  setAgentContractStatusCache,
  shareInflight,
} from '../utils/dashboardDataCache';

const AGENT_CONTRACT_FRESH_MS = 10_000;

async function fetchSharedContractStatus(): Promise<AgentContractStatus | null> {
  const cached = getAgentContractStatusCache();
  if (cached && Date.now() - cached.updatedAt < AGENT_CONTRACT_FRESH_MS) {
    return cached.value;
  }
  const gen = getDashboardCacheGeneration();
  const res = await shareInflight(DASHBOARD_CACHE_KEYS.agentContract, () =>
    agentContractApi.status()
  );
  if (res?.data && getDashboardCacheGeneration() === gen) {
    setAgentContractStatusCache(res.data);
  }
  return res?.data ?? null;
}

export function useAgentContractStatus(enabled = true): AgentContractStatus | null {
  const cached = enabled ? getAgentContractStatusCache() : null;
  const [status, setStatus] = useState<AgentContractStatus | null>(
    cached?.value ?? null
  );
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return undefined;
      return loadContractStatus(setStatus);
    }, [enabled])
  );
  return enabled ? status : null;
}

export function useAgentEntryGate() {
  const cached = getAgentContractStatusCache();
  const [status, setStatus] = useState<AgentContractStatus | null>(
    cached?.value ?? null
  );
  const [loading, setLoading] = useState(!cached);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchSharedContractStatus()
      .then((data) => {
        if (active) setStatus(data);
      })
      .catch(() => {
        if (active) setStatus(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const enter = useCallback(() => setEntered(true), []);
  const locked = !entered && (loading || !status || agentNeedsContract(status));
  const phase = loading && !status ? 'loading' : locked ? 'locked' : 'open';
  return { phase: phase as 'loading' | 'locked' | 'open', enter };
}

function loadContractStatus(
  setStatus: (value: AgentContractStatus | null) => void
): () => void {
  let active = true;
  void fetchSharedContractStatus()
    .then((data) => {
      if (active) setStatus(data);
    })
    .catch(() => {
      if (active) setStatus(null);
    });
  return () => {
    active = false;
  };
}
