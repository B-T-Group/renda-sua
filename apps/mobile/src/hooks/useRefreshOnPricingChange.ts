import { useCallback, useContext, useEffect, useRef } from 'react';
import { NavigationContext } from '@react-navigation/native';
import {
  getLocationPricingRevision,
  onLocationPricingChanged,
} from '../utils/locationsListCache';

/**
 * Reload mounted catalog data after a pricing model change, only when the screen is visible.
 * Hidden screens wait until they are focused again.
 * The returned function records that a normal fetch already loaded the current pricing.
 */
export function useRefreshOnPricingChange(
  refresh: () => void | Promise<unknown>,
  enabled = true
) {
  const navigation = useContext(NavigationContext);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const seen = useRef(getLocationPricingRevision());

  useEffect(() => {
    const check = () => {
      const revision = getLocationPricingRevision();
      if (seen.current === revision) return;
      if (!enabled) {
        seen.current = revision;
        return;
      }
      if (navigation && !navigation.isFocused()) return;
      seen.current = revision;
      void refreshRef.current();
    };
    check();
    const offChange = onLocationPricingChanged(check);
    const offFocus = navigation?.addListener('focus', check);
    return () => {
      offChange();
      offFocus?.();
    };
  }, [navigation, enabled]);

  return useCallback(() => {
    seen.current = getLocationPricingRevision();
  }, []);
}
