import { describe, expect, it } from 'vitest';
import { splitBusinessActionBar } from './businessOrderActionBarLayout';
import { getBusinessOrderActions } from './businessOrderActions';

describe('splitBusinessActionBar', () => {
  it('puts the primary action first and cancel as secondary', () => {
    const { main, secondary } = splitBusinessActionBar([
      { id: 'completePreparation', primary: true },
      { id: 'cancel' },
    ]);
    expect(main?.id).toBe('completePreparation');
    expect(secondary.map((a) => a.id)).toEqual(['cancel']);
  });

  it('falls back to the first non-cancel action when none is primary', () => {
    const { main, secondary } = splitBusinessActionBar([
      { id: 'cancel' },
      { id: 'requestPickupPayment' },
    ]);
    expect(main?.id).toBe('requestPickupPayment');
    expect(secondary.map((a) => a.id)).toEqual(['cancel']);
  });

  it('renders a lone cancel as a secondary action', () => {
    const { main, secondary } = splitBusinessActionBar([{ id: 'cancel' }]);
    expect(main).toBeNull();
    expect(secondary.map((a) => a.id)).toEqual(['cancel']);
  });

  it('handles no actions', () => {
    expect(splitBusinessActionBar([])).toEqual({ main: null, secondary: [] });
  });
});

describe('print label hidden', () => {
  const order = (status: string) =>
    ({
      id: 'o1',
      current_status: status,
      fulfillment_method: 'delivery',
      payment_status: 'paid',
    }) as any;

  it.each(['confirmed', 'preparing', 'ready_for_pickup'])(
    'does not offer Print label for %s orders',
    (status) => {
      const actions = getBusinessOrderActions(order(status), { mode: 'owner' });
      expect(actions.find((a) => a.id === 'printLabel')).toBeUndefined();
    }
  );

  it('still offers Complete preparation and Cancel while preparing',
    () => {
      const ids = getBusinessOrderActions(order('preparing'), { mode: 'owner' }).map((a) => a.id);
      expect(ids).toEqual(['completePreparation', 'cancel']);
    }
  );
});
