import { useEffect, useRef, useState } from 'react';
import { HOME_REVEAL_GRACE_MS, homeSkeletonVisible } from '../../utils/businessHomeReveal';

/**
 * First-load gate for Business Home. Returns true while the skeleton should
 * show; once Home has been revealed it never returns true again, so pull to
 * refresh keeps the content on screen. A Home that mounts with cached data
 * (`blocking` false on the first render) is revealed straight away.
 */
export function useBusinessHomeReveal(blocking: boolean, pending: boolean): boolean {
  const [revealed, setRevealed] = useState(!blocking);
  const [expired, setExpired] = useState(false);
  const mountedBlocking = useRef(blocking);

  useEffect(() => {
    if (!mountedBlocking.current) return undefined;
    const timer = setTimeout(() => setExpired(true), HOME_REVEAL_GRACE_MS);
    return () => clearTimeout(timer);
  }, []);

  const visible = homeSkeletonVisible({ revealed, blocking, pending, expired });
  useEffect(() => {
    if (!visible && !revealed) setRevealed(true);
  }, [visible, revealed]);
  return visible;
}
