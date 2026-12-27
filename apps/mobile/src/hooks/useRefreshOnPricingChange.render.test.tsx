import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { useRefreshOnPricingChange } from './useRefreshOnPricingChange';
import {
  invalidateLocationsCache,
  publishLocationPricingChange,
} from '../utils/locationsListCache';

describe('refresh after pricing model changes', () => {
  afterEach(() => invalidateLocationsCache());

  it('waits until a hidden screen is focused and refreshes only once', async () => {
    let focused = false;
    const listeners = new Set<() => void>();
    const navigation = {
      isFocused: () => focused,
      addListener: (_event: string, listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const refresh = jest.fn();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <NavigationContext.Provider value={navigation as never}>{children}</NavigationContext.Provider>
    );
    const { unmount } = await renderHook(() => useRefreshOnPricingChange(refresh), { wrapper });

    await act(async () => {
      publishLocationPricingChange({ locationId: 'one', mode: 'included_in_price' }, []);
    });
    expect(refresh).not.toHaveBeenCalled();

    await act(async () => {
      focused = true;
      listeners.forEach((listener) => listener());
      listeners.forEach((listener) => listener());
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    await act(async () => {
      publishLocationPricingChange({ locationId: 'one', mode: 'added_to_price' }, []);
    });
    expect(refresh).toHaveBeenCalledTimes(2);

    await unmount();
    expect(listeners.size).toBe(0);
  });
});
