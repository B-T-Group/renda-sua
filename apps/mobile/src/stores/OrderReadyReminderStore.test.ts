import { beforeEach, describe, expect, it, vi } from 'vitest';

const { ownerGetById, ownerComplete, delegateGetById, delegateComplete, navigate } =
  vi.hoisted(() => ({
    ownerGetById: vi.fn(),
    ownerComplete: vi.fn(),
    delegateGetById: vi.fn(),
    delegateComplete: vi.fn(),
    navigate: vi.fn(() => true),
  }));

vi.mock('../i18n', () => ({
  default: {
    t: (_key: string, opts?: { defaultValue?: string } | string) =>
      typeof opts === 'string' ? opts : opts?.defaultValue ?? _key,
  },
}));
vi.mock('../services/businessApi', () => ({
  businessApi: { orders: { getById: ownerGetById, completePreparation: ownerComplete } },
}));
vi.mock('../services/delegateApi', () => ({
  delegateApi: { orders: { getById: delegateGetById, completePreparation: delegateComplete } },
}));
vi.mock('../navigation/rootNavigationRef', () => ({
  navigateToOrderFromPush: navigate,
}));

import { BUSINESS_PERSONA_HEADERS } from '../notifications/personaHeaders';
import type { OrderReadyReminderPayload } from '../notifications/interruptRegistry';
import { OrderReadyReminderStore } from './OrderReadyReminderStore';
import type { RootStore } from './RootStore';

const payload = (over: Partial<OrderReadyReminderPayload> = {}): OrderReadyReminderPayload => ({
  orderId: 'o1',
  orderNumber: 'ORD-1',
  itemName: 'Jollof Rice',
  itemCount: 1,
  pickupAt: '2026-12-08T17:30:00.000Z',
  reminderKind: 30,
  delegate: false,
  ...over,
});

// Class instances, like the real RootStore: MobX leaves them as-is instead of cloning them.
class FakePersona {
  loadState: string;
  showMainApp = true;
  pickingPersona = null;
  personas = ['business'];
  constructor(
    ready: boolean,
    readonly isDelegationContext: boolean,
    readonly selectPersona: () => Promise<void>
  ) {
    this.loadState = ready ? 'ready' : 'loading';
  }
}
class FakeRoot {
  auth = { isAuthenticated: true };
  constructor(
    readonly incomingOrder: { bumpLiveRevision: () => void },
    readonly persona: FakePersona
  ) {}
}

function makeRoot(over: { delegation?: boolean; ready?: boolean } = {}) {
  const bump = vi.fn();
  const selectPersona = vi.fn(async (_slug?: string) => undefined) as unknown as () => Promise<void>;
  const root = new FakeRoot(
    { bumpLiveRevision: bump },
    new FakePersona(over.ready !== false, !!over.delegation, selectPersona)
  ) as unknown as RootStore;
  return { root, bump, selectPersona };
}

describe('OrderReadyReminderStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ownerGetById.mockResolvedValue({
      success: true,
      order: { current_status: 'confirmed', order_number: 'ORD-1' },
    });
    ownerComplete.mockResolvedValue({ success: true });
    delegateGetById.mockResolvedValue({
      success: true,
      order: { current_status: 'preparing', order_number: 'ORD-1' },
    });
    delegateComplete.mockResolvedValue({ success: true });
  });

  it('opens on a push, checks the order once, and asks', async () => {
    const { root } = makeRoot();
    const store = new OrderReadyReminderStore(root);
    await store.handlePush(payload());
    expect(store.visible).toBe(true);
    expect(store.uiState).toBe('ask');
    expect(ownerGetById).toHaveBeenCalledTimes(1);
    expect(ownerGetById).toHaveBeenCalledWith('o1', BUSINESS_PERSONA_HEADERS);
  });

  it('Yes marks the order ready with the business endpoint and refreshes lists', async () => {
    const { root, bump } = makeRoot();
    const store = new OrderReadyReminderStore(root);
    await store.handleTap(payload());
    await store.confirmReady();
    expect(ownerComplete).toHaveBeenCalledWith({ orderId: 'o1' }, BUSINESS_PERSONA_HEADERS);
    expect(delegateComplete).not.toHaveBeenCalled();
    expect(store.uiState).toBe('done');
    expect(bump).toHaveBeenCalledTimes(1);
  });

  it('Yes uses the delegate API for a delegate reminder', async () => {
    const { root } = makeRoot({ delegation: true });
    const store = new OrderReadyReminderStore(root);
    await store.handleTap(payload({ delegate: true }));
    await store.confirmReady();
    expect(delegateGetById).toHaveBeenCalledWith('o1');
    expect(delegateComplete).toHaveBeenCalledWith({ orderId: 'o1' });
    expect(ownerComplete).not.toHaveBeenCalled();
    expect(store.uiState).toBe('done');
  });

  it('Not yet just closes: no order is marked ready or changed', async () => {
    const { root, bump } = makeRoot();
    const store = new OrderReadyReminderStore(root);
    await store.handleTap(payload());
    store.dismiss();
    expect(store.visible).toBe(false);
    expect(store.payload).toBeNull();
    expect(ownerComplete).not.toHaveBeenCalled();
    expect(bump).not.toHaveBeenCalled();
  });

  it('shows "already ready" and does not mark anything', async () => {
    ownerGetById.mockResolvedValue({ success: true, order: { current_status: 'ready_for_pickup' } });
    const store = new OrderReadyReminderStore(makeRoot().root);
    await store.handleTap(payload());
    expect(store.uiState).toBe('already_ready');
    expect(ownerComplete).not.toHaveBeenCalled();
  });

  it.each([
    ['cancelled', 'closed'],
    ['pending', 'not_ready_to_mark'],
  ])('maps a %s order to %s', async (status, expected) => {
    ownerGetById.mockResolvedValue({ success: true, order: { current_status: status } });
    const store = new OrderReadyReminderStore(makeRoot().root);
    await store.handleTap(payload());
    expect(store.uiState).toBe(expected);
  });

  it('still asks when the order read fails, and surfaces a failed Yes', async () => {
    ownerGetById.mockRejectedValue(new Error('offline'));
    ownerComplete.mockRejectedValue(new Error('Order is not in a state that can be marked ready'));
    const store = new OrderReadyReminderStore(makeRoot().root);
    await store.handleTap(payload());
    expect(store.uiState).toBe('ask');
    await store.confirmReady();
    expect(store.uiState).toBe('ask');
    expect(store.error).toBe('Order is not in a state that can be marked ready');
  });

  it('uses the server order number when an older push has none', async () => {
    const store = new OrderReadyReminderStore(makeRoot().root);
    await store.handleTap(payload({ orderNumber: '' }));
    expect(store.fetchedOrderNumber).toBe('ORD-1');
  });

  it('does not reopen a closed reminder on a foreground repeat, but a tap does', async () => {
    const store = new OrderReadyReminderStore(makeRoot().root);
    await store.handlePush(payload());
    store.dismiss();
    await store.handlePush(payload());
    expect(store.visible).toBe(false);
    await store.handleTap(payload());
    expect(store.visible).toBe(true);
  });

  it('queues a second order behind the open one, then shows it after the first closes', async () => {
    const store = new OrderReadyReminderStore(makeRoot().root);
    await store.handleTap(payload());
    await store.handlePush(payload({ orderId: 'o2', orderNumber: 'ORD-2' }));
    expect(store.payload?.orderId).toBe('o1');
    store.dismiss();
    await vi.waitFor(() => expect(store.payload?.orderId).toBe('o2'));
  });

  it('a later reminder for the same order replaces the earlier one', async () => {
    const store = new OrderReadyReminderStore(makeRoot().root);
    await store.handleTap(payload({ reminderKind: 30 }));
    await store.handlePush(payload({ reminderKind: 15 }));
    expect(store.payload?.reminderKind).toBe(15);
  });

  it('holds the reminder until the session is ready, then flushes it', async () => {
    const { root } = makeRoot({ ready: false });
    const store = new OrderReadyReminderStore(root);
    await store.handlePush(payload());
    expect(store.visible).toBe(false);
    (root.persona as { loadState: string }).loadState = 'ready';
    store.flushPending();
    await vi.waitFor(() => expect(store.visible).toBe(true));
  });

  it('holds a delegate reminder outside the delegation context', async () => {
    const store = new OrderReadyReminderStore(makeRoot({ delegation: false }).root);
    await store.handlePush(payload({ delegate: true }));
    expect(store.visible).toBe(false);
    expect(delegateGetById).not.toHaveBeenCalled();
  });

  it('View order closes the dialog and opens the order for that persona', async () => {
    const store = new OrderReadyReminderStore(makeRoot().root);
    await store.handleTap(payload());
    store.viewOrder();
    expect(store.visible).toBe(false);
    expect(navigate).toHaveBeenCalledWith('o1', 'business');
  });

  it('View order switches to the business persona when its shell is not mounted', async () => {
    navigate.mockReturnValueOnce(false);
    const { root, selectPersona } = makeRoot();
    const store = new OrderReadyReminderStore(root);
    await store.handleTap(payload());
    store.viewOrder();
    expect(selectPersona).toHaveBeenCalledWith('business');
  });

  it('reset clears the dialog and anything queued', async () => {
    const { root } = makeRoot({ ready: false });
    const store = new OrderReadyReminderStore(root);
    await store.handlePush(payload());
    store.reset();
    (root.persona as { loadState: string }).loadState = 'ready';
    store.flushPending();
    expect(store.visible).toBe(false);
  });
});
