import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/orderAlertSound', () => ({
  pulseOrderAlertSound: vi.fn(),
}));

vi.mock('react-native', () => ({
  Vibration: { vibrate: vi.fn() },
}));

import { Vibration } from 'react-native';
import { pulseOrderAlertSound } from '../services/orderAlertSound';
import { IncomingOrderStore } from './IncomingOrderStore';

describe('IncomingOrderStore business new-order alert', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('alerts with vibration and the short chime, and refreshes order lists', () => {
    const store = new IncomingOrderStore();
    store.notifyForegroundIncomingOrder();

    expect(Vibration.vibrate).toHaveBeenCalledWith([0, 600, 200, 600]);
    expect(pulseOrderAlertSound).toHaveBeenCalledTimes(1);
    expect(store.ordersRefreshEpoch).toBe(1);
  });

  it('never shows a takeover screen', () => {
    const store = new IncomingOrderStore();
    store.notifyForegroundIncomingOrder();
    store.notifyForegroundIncomingOrder();

    expect(store.visible).toBe(false);
    expect(store.orderId).toBeNull();
    expect(store.ordersRefreshEpoch).toBe(2);
  });

  it('keeps the live revision signal used by business order screens', () => {
    const store = new IncomingOrderStore();
    store.bumpLiveRevision();
    expect(store.liveRevision).toBe(1);
    expect(() => store.dismiss()).not.toThrow();
  });
});
