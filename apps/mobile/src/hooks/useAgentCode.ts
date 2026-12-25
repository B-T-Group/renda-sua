import { useCallback, useMemo } from 'react';
import { useProfileMe } from './useProfileMe';

/** Prefers user-level referral_code; falls back to legacy agent_code. */
export function useAgentCode() {
  const { me, loading, refetch: refetchMe } = useProfileMe(true);

  const agentCode = useMemo(() => {
    const code =
      me?.referral_code?.trim() ||
      me?.agent?.agent_code?.trim() ||
      null;
    return code || null;
  }, [me?.referral_code, me?.agent?.agent_code]);

  const refetch = useCallback(async () => {
    await refetchMe({ silent: false });
  }, [refetchMe]);

  return { agentCode, loading, refetch };
}
