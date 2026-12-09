import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { ORDER_STATUS_POLL_MS } from '../utils/orderStatusPolling';

export { shouldPollOrderStatus } from '../utils/orderStatusPolling';

/**
 * Calls `poll` every ORDER_STATUS_POLL_MS while `active`, the screen is focused
 * and the app is in the foreground. Requests never overlap (the next wait starts
 * after the previous one settles). Stops by itself once `active` turns false,
 * e.g. when the order reaches a terminal status.
 */
export function useOrderStatusPolling(
  active: boolean,
  poll: () => Promise<void>,
  intervalMs = ORDER_STATUS_POLL_MS
): void {
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const pollRef = useRef(poll);
  pollRef.current = poll;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active')
    );
    return () => sub.remove();
  }, []);

  const running = active && focused && foreground;
  useEffect(() => {
    if (!running) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        await pollRef.current();
      } catch {
        // A failed poll keeps the last good order; try again next time.
      }
      if (!cancelled) timer = setTimeout(() => void tick(), intervalMs);
    };
    timer = setTimeout(() => void tick(), intervalMs);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [running, intervalMs]);
}
