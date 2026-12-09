import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getById, selectPersona, confirm, markBusy, getPendingAcceptance } =
  vi.hoisted(() => ({
    getById: vi.fn(),
    selectPersona: vi.fn(async () => undefined),
    confirm: vi.fn(),
    markBusy: vi.fn(),
    getPendingAcceptance: vi.fn(),
  }));

vi.mock('../services/orderAlertSound', () => ({
  startOrderAlertSound: vi.fn(),
  stopOrderAlertSound: vi.fn(),
  pulseOrderAlertSound: vi.fn(),
}));

vi.mock('../i18n', () => ({
  default: { t: (_key: string, fallback: string) => fallback },
}));

vi.mock('../services/businessApi', () => ({
  businessApi: {
    orders: {
      getById,
      getPendingAcceptance,
      confirm,
      markBusy,
      cancel: vi.fn(),
    },
  },
}));

import {
  pulseOrderAlertSound,
  startOrderAlertSound,
  stopOrderAlertSound,
} from '../services/orderAlertSound';
import { IncomingOrderStore } from './IncomingOrderStore';
import type { RootStore } from './RootStore';
import { BUSINESS_PERSONA_HEADERS } from '../notifications/personaHeaders';
import type { IncomingOrderDetails } from '../types/incomingOrder';
import { BUSY_SNOOZE_MS } from '../constants/incomingOrder';

function makeRoot(overrides?: {
  activePersona?: 'agent' | 'business';
  isDelegationContext?: boolean;
}): RootStore {
  return {
    auth: { isAuthenticated: true },
    persona: {
      loadState: 'ready',
      activePersona: overrides?.activePersona ?? 'agent',
      isDelegationContext: overrides?.isDelegationContext ?? false,
      showMainApp: true,
      personas: ['agent', 'business'],
      pickingPersona: null,
      selectPersona,
    },
  } as unknown as RootStore;
}

describe('IncomingOrderStore present-first', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getById.mockResolvedValue({
      order: {
        id: 'ord-1',
        current_status: 'pending',
        acceptance_state: 'awaiting_acceptance',
        delivery_time_windows: [],
      },
    });
  });

  it('switches persona, then presents, and header-scopes the fetch', async () => {
    const store = new IncomingOrderStore(makeRoot({ activePersona: 'agent' }));
    await store.handleIncomingPush('ord-1');

    expect(store.visible).toBe(true);
    expect(store.orderId).toBe('ord-1');
    expect(getById).toHaveBeenCalledWith('ord-1', BUSINESS_PERSONA_HEADERS);
    expect(selectPersona).toHaveBeenCalledWith('business');
    // The persona switch must complete before the modal is shown so the
    // navigator remount never races the fullScreen Modal presentation.
    expect(selectPersona.mock.invocationCallOrder[0]).toBeLessThan(
      getById.mock.invocationCallOrder[0]
    );
  });

  it('does not show the modal when dismissed during the settle window', async () => {
    const store = new IncomingOrderStore(
      makeRoot({ activePersona: 'business' })
    );
    const pending = store.handleIncomingPush('ord-1');
    store.dismiss();
    await pending;

    expect(store.visible).toBe(false);
    expect(getById).not.toHaveBeenCalled();
  });

  it('queues instead of presenting when the main app is not showing', async () => {
    const root = makeRoot({ activePersona: 'agent' });
    (root.persona as { showMainApp: boolean }).showMainApp = false;
    const store = new IncomingOrderStore(root);

    await store.handleIncomingPush('ord-1');

    expect(store.visible).toBe(false);
    expect(selectPersona).not.toHaveBeenCalled();
    expect(getById).not.toHaveBeenCalled();
  });

  it('does not eagerly switch persona before presenting when session is not ready', async () => {
    const root = makeRoot({ activePersona: 'agent' });
    (root.persona as { loadState: string }).loadState = 'loading';
    const store = new IncomingOrderStore(root);

    await store.handleIncomingPush('ord-1');

    expect(store.visible).toBe(false);
    expect(selectPersona).not.toHaveBeenCalled();
    expect(getById).not.toHaveBeenCalled();
  });

  it('skips the owner overlay in a delegation context', async () => {
    const store = new IncomingOrderStore(
      makeRoot({ isDelegationContext: true })
    );
    await store.handleIncomingPush('ord-1');

    expect(store.visible).toBe(false);
    expect(getById).not.toHaveBeenCalled();
    expect(selectPersona).not.toHaveBeenCalled();
  });

  it('does not re-present when the same order overlay is already open', async () => {
    const store = new IncomingOrderStore(
      makeRoot({ activePersona: 'business' })
    );
    await store.handleIncomingPush('ord-1');
    expect(store.visible).toBe(true);
    expect(getById).toHaveBeenCalledTimes(1);

    await store.handleIncomingPush('ord-1');

    expect(getById).toHaveBeenCalledTimes(1);
    expect(store.uiState).toBe('active');
  });

  it('retries present when the same order overlay is stuck in error', async () => {
    getById.mockRejectedValueOnce(new Error('network'));
    const store = new IncomingOrderStore(
      makeRoot({ activePersona: 'business' })
    );
    await store.handleIncomingPush('ord-1');
    expect(store.uiState).toBe('error');
    expect(getById).toHaveBeenCalledTimes(1);

    getById.mockResolvedValueOnce({
      order: {
        id: 'ord-1',
        current_status: 'pending',
        acceptance_state: 'awaiting_acceptance',
        delivery_time_windows: [],
      },
    });
    await store.handleIncomingPush('ord-1');

    expect(getById).toHaveBeenCalledTimes(2);
    expect(store.uiState).toBe('active');
  });

  it('does not replace an open order when another push arrives', async () => {
    const store = new IncomingOrderStore(
      makeRoot({ activePersona: 'business' })
    );
    await store.handleIncomingPush('ord-1');
    getPendingAcceptance.mockResolvedValue({
      active: true,
      order: { id: 'ord-1' },
      queue: [{ id: 'ord-1' }, { id: 'ord-2' }],
    });

    await store.handleIncomingPush('ord-2');

    expect(store.orderId).toBe('ord-1');
    expect(store.visible).toBe(true);
    expect(getById).toHaveBeenCalledTimes(1);
    expect(store.waitingCount).toBe(1);
  });

  it('opens the next queued order after review later', async () => {
    const store = new IncomingOrderStore(
      makeRoot({ activePersona: 'business' })
    );
    await store.handleIncomingPush('ord-1');
    getPendingAcceptance.mockResolvedValue({
      active: true,
      order: { id: 'ord-1' },
      queue: [{ id: 'ord-1' }, { id: 'ord-2' }],
    });
    getById.mockResolvedValue({
      order: {
        id: 'ord-2',
        current_status: 'pending',
        acceptance_state: 'awaiting_acceptance',
        delivery_time_windows: [],
      },
    });

    store.dismiss();

    await vi.waitFor(() => {
      expect(store.orderId).toBe('ord-2');
      expect(store.visible).toBe(true);
    });
    expect(getById).toHaveBeenCalledWith('ord-2', BUSINESS_PERSONA_HEADERS);
  });

  it('opens the next queued order after confirm', async () => {
    const store = new IncomingOrderStore(
      makeRoot({ activePersona: 'business' })
    );
    store.visible = true;
    store.orderId = 'ord-1';
    store.uiState = 'active';
    store.details = {
      id: 'ord-1',
      current_status: 'pending',
      delivery_time_windows: [],
    } as IncomingOrderDetails;
    confirm.mockResolvedValue({ success: true });
    getPendingAcceptance.mockResolvedValue({
      active: true,
      order: { id: 'ord-2' },
      queue: [{ id: 'ord-2' }],
    });
    getById.mockResolvedValue({
      order: {
        id: 'ord-2',
        current_status: 'pending',
        acceptance_state: 'awaiting_acceptance',
        delivery_time_windows: [],
      },
    });

    await store.confirm();

    await vi.waitFor(() => {
      expect(store.orderId).toBe('ord-2');
      expect(store.visible).toBe(true);
    });
  });

  describe('eat-in table at confirm', () => {
    function eatInStore() {
      const store = new IncomingOrderStore(makeRoot({ activePersona: 'business' }));
      store.visible = true;
      store.orderId = 'ord-1';
      store.uiState = 'active';
      store.details = {
        id: 'ord-1',
        current_status: 'pending',
        delivery_time_windows: [],
      } as IncomingOrderDetails;
      confirm.mockResolvedValue({ success: true });
      getPendingAcceptance.mockResolvedValue({ active: false, order: null, queue: [] });
      return store;
    }

    it('sends the picked table_id and label with the confirm', async () => {
      await eatInStore().confirm({ ready_in_minutes: 30, table_id: 't-4', table_label: '4' });
      expect(confirm).toHaveBeenLastCalledWith(
        { orderId: 'ord-1', ready_in_minutes: 30, table_id: 't-4', table_label: '4' },
        BUSINESS_PERSONA_HEADERS
      );
    });

    it('sends free-text table and the no-table answer', async () => {
      await eatInStore().confirm({ table_label: 'Patio 2' });
      expect(confirm).toHaveBeenLastCalledWith(
        { orderId: 'ord-1', table_label: 'Patio 2' },
        BUSINESS_PERSONA_HEADERS
      );
      await eatInStore().confirm({ eat_in_unavailable: true });
      expect(confirm).toHaveBeenLastCalledWith(
        { orderId: 'ord-1', eat_in_unavailable: true },
        BUSINESS_PERSONA_HEADERS
      );
    });

    it('adds nothing when no table was picked', async () => {
      await eatInStore().confirm({ ready_in_minutes: 15 });
      expect(confirm).toHaveBeenLastCalledWith(
        { orderId: 'ord-1', ready_in_minutes: 15 },
        BUSINESS_PERSONA_HEADERS
      );
    });
  });

  function readyToConfirm() {
    const store = new IncomingOrderStore(
      makeRoot({ activePersona: 'business' })
    );
    store.visible = true;
    store.orderId = 'ord-1';
    store.uiState = 'active';
    store.showConfirmDialog = true;
    store.details = {
      id: 'ord-1',
      current_status: 'pending',
      delivery_time_windows: [],
    } as IncomingOrderDetails;
    return store;
  }

  it('opens the payout-phone gate when confirm returns that code', async () => {
    const store = readyToConfirm();
    const error = new Error(
      'Confirm that your mobile money number can receive payments'
    ) as Error & { code?: string };
    error.code = 'MOBILE_MONEY_PHONE_UNCONFIRMED';
    confirm.mockRejectedValue(error);

    await expect(store.confirm()).rejects.toMatchObject({
      code: 'MOBILE_MONEY_PHONE_UNCONFIRMED',
    });

    expect(store.showMmPhoneGate).toBe(true);
    expect(store.showConfirmDialog).toBe(false);
    expect(store.uiState).toBe('active');
    expect(store.message).toMatch(/mobile money number/i);
    expect(store.orderId).toBe('ord-1');
  });

  it('opens the payout-phone gate when the code is only in the message', async () => {
    const store = readyToConfirm();
    confirm.mockRejectedValue(
      new Error('Failed: MOBILE_MONEY_PHONE_UNCONFIRMED')
    );

    await expect(store.confirm()).rejects.toThrow(
      'MOBILE_MONEY_PHONE_UNCONFIRMED'
    );

    expect(store.showMmPhoneGate).toBe(true);
  });

  it('keeps a generic confirm failure off the payout-phone gate', async () => {
    const store = readyToConfirm();
    confirm.mockRejectedValue(new Error('db down'));

    await expect(store.confirm()).rejects.toThrow('db down');

    expect(store.showMmPhoneGate).toBe(false);
    expect(store.message).toMatch(/Could not confirm the order/);
  });

  it('does not reopen a confirmed order after the review-later window', async () => {
    vi.useFakeTimers();
    const store = new IncomingOrderStore(
      makeRoot({ activePersona: 'business' })
    );
    store.visible = true;
    store.orderId = 'ord-1';
    store.uiState = 'active';
    store.details = {
      id: 'ord-1',
      current_status: 'pending',
      delivery_time_windows: [],
    } as IncomingOrderDetails;
    confirm.mockResolvedValue({ success: true });
    getPendingAcceptance.mockResolvedValue({
      active: false,
      order: null,
      queue: [],
    });

    try {
      await store.confirm();
      await vi.advanceTimersByTimeAsync(BUSY_SNOOZE_MS + 1000);
      expect(getById).not.toHaveBeenCalled();
      expect(store.visible).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

function orderWithWindows(
  windows: IncomingOrderDetails['delivery_time_windows']
): IncomingOrderDetails {
  return {
    id: 'ord-1',
    current_status: 'pending',
    delivery_time_windows: windows,
  } as IncomingOrderDetails;
}

function storeWithWindows(
  windows: IncomingOrderDetails['delivery_time_windows']
): IncomingOrderStore {
  const store = new IncomingOrderStore(makeRoot({ activePersona: 'business' }));
  store.orderId = 'ord-1';
  store.uiState = 'active';
  store.details = orderWithWindows(windows);
  return store;
}

const PAST_WINDOW = {
  id: 'w1',
  preferred_date: '2020-01-01',
  time_slot_start: '08:00',
  time_slot_end: '12:00',
};

function lastCall(fn: { mock: { invocationCallOrder: number[] } }): number {
  const orders = fn.mock.invocationCallOrder;
  return orders[orders.length - 1] ?? 0;
}

describe('IncomingOrderStore order chime', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getById.mockResolvedValue({
      order: {
        id: 'ord-1',
        current_status: 'pending',
        acceptance_state: 'awaiting_acceptance',
        delivery_time_windows: [],
      },
    });
  });

  it('leaves the chime looping for an order the merchant can confirm', async () => {
    const store = new IncomingOrderStore(makeRoot({ activePersona: 'business' }));
    await store.handleIncomingPush('ord-1');

    expect(store.uiState).toBe('active');
    expect(startOrderAlertSound).toHaveBeenCalledWith('incomingOrder');
    expect(lastCall(vi.mocked(startOrderAlertSound))).toBeGreaterThan(
      lastCall(vi.mocked(stopOrderAlertSound))
    );
  });

  it('stops the chime when the order cannot be loaded', async () => {
    getById.mockRejectedValue(new Error('network'));
    const store = new IncomingOrderStore(makeRoot({ activePersona: 'business' }));
    await store.handleIncomingPush('ord-1');

    expect(store.uiState).toBe('error');
    expect(lastCall(vi.mocked(stopOrderAlertSound))).toBeGreaterThan(
      lastCall(vi.mocked(startOrderAlertSound))
    );
  });

  it('stops the chime when the order is no longer waiting for the merchant', async () => {
    getById.mockResolvedValue({
      order: {
        id: 'ord-1',
        current_status: 'confirmed',
        acceptance_state: 'accepted',
        delivery_time_windows: [],
      },
    });
    const store = new IncomingOrderStore(makeRoot({ activePersona: 'business' }));
    await store.handleIncomingPush('ord-1');

    expect(store.uiState).toBe('resolved');
    expect(stopOrderAlertSound).toHaveBeenCalledWith('incomingOrder');
    expect(lastCall(vi.mocked(stopOrderAlertSound))).toBeGreaterThan(
      lastCall(vi.mocked(startOrderAlertSound))
    );
  });

  it('pulses for a delegate instead of looping the owner overlay', async () => {
    const store = new IncomingOrderStore(makeRoot({ isDelegationContext: true }));
    await store.handleIncomingPush('ord-1');

    expect(store.visible).toBe(false);
    expect(pulseOrderAlertSound).toHaveBeenCalled();
    expect(startOrderAlertSound).not.toHaveBeenCalled();
  });

  it('stops the chime when the merchant dismisses the order', async () => {
    const store = new IncomingOrderStore(makeRoot({ activePersona: 'business' }));
    await store.handleIncomingPush('ord-1');
    vi.mocked(stopOrderAlertSound).mockClear();
    store.dismiss();

    expect(store.visible).toBe(false);
    expect(stopOrderAlertSound).toHaveBeenCalledWith('incomingOrder');
  });
});

describe('IncomingOrderStore slot-past guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    confirm.mockResolvedValue({ success: true });
    markBusy.mockResolvedValue({ success: true });
  });

  it('confirm is a no-op when the delivery slot is past', async () => {
    const store = storeWithWindows([PAST_WINDOW]);
    await store.confirm();
    expect(confirm).not.toHaveBeenCalled();
    expect(store.uiState).toBe('active');
  });

  it('markBusy is a no-op when the delivery slot is past', async () => {
    const store = storeWithWindows([PAST_WINDOW]);
    await store.markBusy();
    expect(markBusy).not.toHaveBeenCalled();
    expect(store.uiState).toBe('active');
  });

  it('clears previous details when presenting a different order', async () => {
    const store = storeWithWindows([PAST_WINDOW]);
    store.details = { ...orderWithWindows([PAST_WINDOW]), id: 'ord-old' };
    store.visible = true;
    getById.mockResolvedValue({
      order: { id: 'ord-2', current_status: 'pending', delivery_time_windows: [] },
    });
    const pending = store.present('ord-2');
    expect(store.details).toBeNull();
    expect(store.uiState).toBe('loading');
    await pending;
  });
});

describe('IncomingOrderStore busy snooze', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getById.mockResolvedValue({
      order: {
        id: 'ord-2',
        current_status: 'pending',
        acceptance_state: 'awaiting_acceptance',
        delivery_time_windows: [],
      },
    });
    markBusy.mockResolvedValue({
      success: true,
      snoozeUntil: new Date(Date.now() + BUSY_SNOOZE_MS).toISOString(),
    });
    getPendingAcceptance.mockResolvedValue({
      active: true,
      order: { id: 'ord-1' },
    });
  });

  it('hides the overlay and ignores the same order until snooze ends', async () => {
    const store = storeWithWindows([]);
    store.visible = true;
    await store.markBusy();

    expect(store.visible).toBe(false);
    await store.checkPendingIncoming();
    await store.handleIncomingPush('ord-1');
    expect(getById).not.toHaveBeenCalled();
  });

  it('still presents a different incoming order while one is snoozed', async () => {
    const store = storeWithWindows([]);
    await store.markBusy();
    await store.handleIncomingPush('ord-2');
    expect(getById).toHaveBeenCalledWith('ord-2', BUSINESS_PERSONA_HEADERS);
    expect(store.visible).toBe(true);
  });
});
