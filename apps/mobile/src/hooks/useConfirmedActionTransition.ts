import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { createModalDismissWaiter } from '../utils/modalDismissWaiter';

/**
 * iOS can leave a transparent modal blocking touches when a loading Modal is
 * presented while the confirmation dialog is still dismissing.
 */
export function useConfirmedActionTransition(options?: { fixedDelayMs?: number }) {
  const fixedDelayMs = options?.fixedDelayMs;
  const [state] = useState(() => ({ locked: false, waiter: createModalDismissWaiter() }));
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);

  const run = useCallback(
    async (orderId: string, close: () => void, action: () => void | Promise<void>) => {
      if (state.locked) return;
      state.locked = true;
      try {
        if (Platform.OS === 'ios') {
          setPendingOrderId(orderId);
          const dismissed =
            fixedDelayMs != null
              ? new Promise<void>((resolve) => setTimeout(resolve, fixedDelayMs))
              : state.waiter.wait();
          close();
          await dismissed;
          setPendingOrderId(null);
        } else {
          close();
        }
        await action();
      } finally {
        state.locked = false;
        setPendingOrderId(null);
      }
    },
    [state, fixedDelayMs]
  );

  return { run, pendingOrderId, onClosed: state.waiter.onDismiss };
}
