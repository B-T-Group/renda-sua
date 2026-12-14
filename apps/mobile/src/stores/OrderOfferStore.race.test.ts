import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getOffer, getPendingOffer, acceptOffer, declineOffer } = vi.hoisted(
  () => ({
    getOffer: vi.fn(),
    getPendingOffer: vi.fn(),
    acceptOffer: vi.fn(),
    declineOffer: vi.fn(),
  })
);

vi.mock('../services/orderAlertSound', () => ({
  startOrderAlertSound: vi.fn(),
  stopOrderAlertSound: vi.fn(),
}));
vi.mock('../i18n', () => ({
  default: { t: (_key: string, fallback: string) => fallback },
}));
vi.mock('../services/agentApi', () => ({
  agentApi: { orders: { getOffer, getPendingOffer, acceptOffer, declineOffer } },
}));
vi.mock('../navigation/rootNavigationRef', () => ({
  navigateToAgentOpenOrders: vi.fn(),
  navigateToOrderFromPush: vi.fn(),
}));

import type { OrderOfferDetails } from '../types/orderOffer';
import type { RootStore } from './RootStore';
import { OrderOfferStore } from './OrderOfferStore';

const mk = (orderId: string): OrderOfferDetails => ({
  orderId,
  orderNumber: orderId,
  expiresAt: '2026-10-03T12:00:00.000Z',
  distanceKm: 2,
  estimatedEarnings: 500,
  currency: 'XAF',
  estimatedDeliveryMinutes: 20,
  pickup: { businessName: 'Shop', city: 'Douala', state: 'LT' },
  dropoff: { city: 'Douala', state: 'LT' },
});

function makeRoot(): RootStore {
  return {
    auth: { isAuthenticated: true },
    persona: {
      loadState: 'ready',
      activePersona: 'agent',
      personas: ['agent'],
      selectPersona: vi.fn(async () => undefined),
    },
    ordersSignal: { notifyStatusChanged: vi.fn() },
  } as unknown as RootStore;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('OrderOfferStore stale loads and repeats', () => {
  beforeEach(() => vi.clearAllMocks());

  it('taken push while loading is not undone by the late load', async () => {
    const d = deferred<{ success: boolean; active: boolean; offer: OrderOfferDetails }>();
    getOffer.mockReturnValue(d.promise);
    const store = new OrderOfferStore(makeRoot());
    const p = store.handleOfferPush('ord-1');
    store.cancelIfMatches('ord-1');
    d.resolve({ success: true, active: true, offer: mk('ord-1') });
    await p;
    expect(store.uiState).toBe('unavailable');
    expect(store.details).toBeNull();
  });

  it('close while loading stays closed', async () => {
    const d = deferred<{ success: boolean; active: boolean; offer: OrderOfferDetails }>();
    getOffer.mockReturnValue(d.promise);
    const store = new OrderOfferStore(makeRoot());
    const p = store.handleOfferPush('ord-1');
    store.dismiss();
    d.resolve({ success: true, active: true, offer: mk('ord-1') });
    await p;
    expect(store.visible).toBe(false);
    expect(store.details).toBeNull();
  });

  it('two offers: late first response must not replace the second', async () => {
    const d1 = deferred<{ success: boolean; active: boolean; offer: OrderOfferDetails }>();
    getOffer.mockReturnValueOnce(d1.promise);
    getOffer.mockResolvedValueOnce({ success: true, active: true, offer: mk('ord-2') });
    const store = new OrderOfferStore(makeRoot());
    const p1 = store.handleOfferPush('ord-1');
    await store.handleOfferPush('ord-2');
    d1.resolve({ success: true, active: true, offer: mk('ord-1') });
    await p1;
    expect(store.orderId).toBe('ord-2');
    expect(store.details?.orderId).toBe('ord-2');
  });

  it('app-open check racing a push', async () => {
    const d = deferred<{ success: boolean; active: boolean; offer: OrderOfferDetails }>();
    getPendingOffer.mockReturnValue(d.promise);
    getOffer.mockResolvedValue({ success: true, active: true, offer: mk('ord-2') });
    const store = new OrderOfferStore(makeRoot());
    const c = store.checkPendingOffer();
    await store.handleOfferPush('ord-2');
    d.resolve({ success: true, active: true, offer: mk('ord-1') });
    await c;
    expect(store.orderId).toBe('ord-2');
    expect(store.details?.orderId).toBe('ord-2');
  });

  it('same offer push again keeps it active, and a closed offer can still come back', async () => {
    getOffer.mockResolvedValue({ success: true, active: true, offer: mk('ord-1') });
    const store = new OrderOfferStore(makeRoot());
    await store.handleOfferPush('ord-1');
    const d = deferred<never>();
    getOffer.mockReturnValue(d.promise);
    void store.handleOfferPush('ord-1');
    expect(store.uiState).toBe('active');
    d.resolve(undefined as never);

    getPendingOffer.mockResolvedValue({ success: true, active: false, offer: null });
    getOffer.mockResolvedValue({ success: true, active: true, offer: mk('ord-1') });
    await store.handleOfferPush('ord-1');
    expect(store.visible).toBe(true);
    expect(store.uiState).toBe('active');
  });

  it('second offer arrives while first is active', async () => {
    getOffer.mockResolvedValueOnce({ success: true, active: true, offer: mk('ord-1') });
    getOffer.mockResolvedValueOnce({ success: true, active: true, offer: mk('ord-2') });
    const store = new OrderOfferStore(makeRoot());
    await store.handleOfferPush('ord-1');
    await store.handleOfferPush('ord-2');
    expect(store.orderId).toBe('ord-2');
  });
});

describe('OrderOfferStore load timeout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  it('shows the error state with Close when the offer never loads', async () => {
    getOffer.mockReturnValue(new Promise(() => undefined));
    const store = new OrderOfferStore(makeRoot());
    void store.handleOfferPush('ord-1');
    await vi.advanceTimersByTimeAsync(14_000);
    expect(store.uiState).toBe('loading');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(store.uiState).toBe('error');
    expect(store.message).toBe('Could not load the offer.');
    vi.useRealTimers();
  });
});
