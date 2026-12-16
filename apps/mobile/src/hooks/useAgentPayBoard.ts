import { useCallback, useEffect, useRef, useState } from 'react';
import { agentApi } from '../services/agentApi';
import type { PayBoard, PayBoardStatus } from '../types/agentPayBoard';
import { shareInflight } from '../utils/dashboardDataCache';

function withoutItems(board: PayBoard | null): PayBoard | null {
  return board ? { ...board, items: [] } : null;
}

/**
 * Agent pay board. Components mounted together (Home strip + prospecting block)
 * share one request per status; pass enabled=false where it is not rendered.
 */
export function useAgentPayBoard(status: PayBoardStatus, enabled = true) {
  const [board, setBoard] = useState<PayBoard | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const loadedStatus = useRef<PayBoardStatus | null>(null);

  const refetch = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    const switching = loadedStatus.current !== status;
    try {
      setBoard(
        await shareInflight(`agent:payBoard:${status}`, () => agentApi.agents.getPayBoard(status))
      );
      loadedStatus.current = status;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load pay';
      setError(message);
      if (switching) setBoard(withoutItems);
    } finally {
      setLoading(false);
    }
  }, [enabled, status]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { board, loading, error, refetch };
}
