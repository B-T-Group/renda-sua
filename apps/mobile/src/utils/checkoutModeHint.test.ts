import { describe, expect, it } from 'vitest';
import { checkoutPrefillFromHint } from './checkoutModeHint';

const line = (businessLocationId: string) => ({ businessLocationId });

describe('checkoutPrefillFromHint', () => {
  it('maps the restaurant page modes to checkout', () => {
    expect(checkoutPrefillFromHint({ locationId: 'loc-1', mode: 'delivery' }, [line('loc-1')])).toEqual({ fulfillment: 'delivery', eatIn: false });
    expect(checkoutPrefillFromHint({ locationId: 'loc-1', mode: 'pickup' }, [line('loc-1')])).toEqual({ fulfillment: 'pickup', eatIn: false });
    expect(checkoutPrefillFromHint({ locationId: 'loc-1', mode: 'eat_in' }, [line('loc-1'), line('loc-1')])).toEqual({ fulfillment: 'pickup', eatIn: true });
  });

  it('keeps the checkout default for a mixed cart, an empty cart or no hint', () => {
    expect(checkoutPrefillFromHint({ locationId: 'loc-1', mode: 'delivery' }, [line('loc-1'), line('loc-2')])).toBeNull();
    expect(checkoutPrefillFromHint({ locationId: 'loc-1', mode: 'delivery' }, [])).toBeNull();
    expect(checkoutPrefillFromHint(null, [line('loc-1')])).toBeNull();
  });

  it('lets a reorder method from the route win', () => {
    expect(checkoutPrefillFromHint({ locationId: 'loc-1', mode: 'delivery' }, [line('loc-1')], 'pickup')).toBeNull();
  });
});
