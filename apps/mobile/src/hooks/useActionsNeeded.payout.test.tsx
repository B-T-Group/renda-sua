import Module from 'node:module';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionItemDto } from '../types/actions';

const m = vi.hoisted(() => ({
  getActions: vi.fn(),
  businessActions: vi.fn(),
  connectStatus: vi.fn(),
  connectAccountLink: vi.fn(),
  openAuthSession: vi.fn(),
  readDismissed: vi.fn(),
  navigation: { navigate: vi.fn() },
  reachability: { canAcceptOrders: false, hasPush: true, whatsappReady: true },
  profile: { me: null },
  t: (key: string, fallback?: unknown) =>
    typeof fallback === 'string' ? fallback : key,
}));

vi.mock('@react-navigation/native', async () => {
  const react = await import('react');
  return {
    useNavigation: () => m.navigation,
    useFocusEffect: (effect: () => void | (() => void)) => {
      react.useEffect(effect, [effect]);
    },
  };
});
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: m.t }),
}));
vi.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'rendasua://connect/return',
}));
vi.mock('expo-web-browser', () => ({
  openAuthSessionAsync: (...args: unknown[]) => m.openAuthSession(...args),
  openBrowserAsync: vi.fn(),
}));
vi.mock('../services/agentApi', () => ({
  agentApi: {
    dashboard: { getActions: (...args: unknown[]) => m.getActions(...args) },
    stripe: {
      connectStatus: (...args: unknown[]) => m.connectStatus(...args),
      connectAccountLink: (...args: unknown[]) => m.connectAccountLink(...args),
    },
  },
}));
vi.mock('../services/businessApi', () => ({
  businessApi: {
    dashboard: { getActions: (...args: unknown[]) => m.businessActions(...args) },
  },
}));
vi.mock('../services/clientApi', () => ({ clientApi: {} }));
vi.mock('../utils/actionsNeededDismissStorage', () => ({
  dismissAllActions: vi.fn(),
  filterDismissedActions: (actions: unknown[]) => actions,
  readDismissedActions: (...args: unknown[]) => m.readDismissed(...args),
}));
vi.mock('../utils/orderAlertsTodoStorage', () => ({
  isOrderAlertsTodoCompleted: async () => true,
}));
vi.mock('../utils/navigateBusinessTabs', () => ({
  navigateBusinessOrdersTab: vi.fn(),
  navigateBusinessRentals: vi.fn(),
  navigateBusinessSaleItems: vi.fn(),
}));
vi.mock('./useBusinessReachability', () => ({
  useBusinessReachability: () => m.reachability,
}));
vi.mock('./useProfileMe', () => ({
  useProfileMe: () => m.profile,
}));
vi.mock('./useIsStripeRail', () => ({
  useIsStripeRail: () => ({ status: { paymentRail: 'stripe' } }),
}));

import { useActionsNeeded } from './useActionsNeeded';
import { useStripeConnect } from './useStripeConnect';

type Renderer = { unmount: () => void };
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const payout: ActionItemDto = {
  id: 'setup_payouts',
  kind: 'setup_payouts',
  priority: 'critical',
  count: 1,
};
const plan: ActionItemDto = {
  id: 'payment_plan_pending',
  kind: 'payment_plan_pending',
  priority: 'high',
  count: 1,
};

function status(ready: boolean) {
  return {
    success: true,
    data: {
      connected: true,
      chargesEnabled: ready,
      payoutsEnabled: ready,
      detailsSubmitted: ready,
      status: ready ? 'active' : 'pending',
      paymentRail: 'stripe',
    },
  };
}

function actions(...list: ActionItemDto[]) {
  return { success: true, data: { actions: list, totalCount: list.length } };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

let renderer: Renderer | null = null;
let home: ReturnType<typeof useActionsNeeded>;
let badge: ReturnType<typeof useActionsNeeded>;
let business: ReturnType<typeof useActionsNeeded>;
let stripe: ReturnType<typeof useStripeConnect>;

function Home() {
  home = useActionsNeeded('agent');
  stripe = useStripeConnect();
  return null;
}
function Badge() {
  badge = useActionsNeeded('agent');
  return null;
}
function Business() {
  business = useActionsNeeded('business');
  return null;
}

async function mount() {
  await tr.act(async () => {
    renderer = tr.create(
      <>
        <Home />
        <Badge />
        <Business />
      </>
    );
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  m.getActions.mockReset().mockResolvedValue(actions(payout, plan));
  m.businessActions.mockReset().mockResolvedValue(actions(payout));
  m.connectStatus.mockReset().mockResolvedValue(status(false));
  m.connectAccountLink
    .mockReset()
    .mockResolvedValue({ success: true, data: { url: 'https://connect.stripe.com/setup' } });
  m.openAuthSession.mockReset().mockResolvedValue({ type: 'success' });
  m.readDismissed.mockReset().mockResolvedValue({});
});

afterEach(async () => {
  if (renderer) {
    await tr.act(async () => renderer?.unmount());
    renderer = null;
  }
});

describe('agent payout action after Stripe onboarding', () => {
  it('clears Home and the tab badge without another actions request', async () => {
    await mount();
    expect(home.items.map((i) => i.kind)).toContain('setup_payouts');
    const homeBefore = home.totalCount;
    const badgeBefore = badge.totalCount;
    const callsBefore = m.getActions.mock.calls.length;

    m.connectStatus.mockResolvedValue(status(true));
    await tr.act(async () => {
      await stripe.startOnboarding({ inlineErrors: true });
    });

    expect(home.items.map((i) => i.kind)).not.toContain('setup_payouts');
    expect(badge.items.map((i) => i.kind)).not.toContain('setup_payouts');
    expect(home.totalCount).toBe(homeBefore - 1);
    expect(badge.totalCount).toBe(badgeBefore - 1);
    expect(m.getActions).toHaveBeenCalledTimes(callsBefore);
    expect(business.items.map((i) => i.kind)).toContain('setup_payouts');
  });

  it('keeps the payout action when the user returns before Stripe is ready', async () => {
    await mount();
    m.openAuthSession.mockResolvedValue({ type: 'cancel' });
    await tr.act(async () => {
      await stripe.startOnboarding();
    });
    expect(home.items.map((i) => i.kind)).toContain('setup_payouts');
    expect(badge.items.map((i) => i.kind)).toContain('setup_payouts');
  });

  it('keeps the payout action when the status check fails', async () => {
    await mount();
    m.connectStatus.mockRejectedValue(new Error('offline'));
    await tr.act(async () => {
      await stripe.startOnboarding();
    });
    expect(home.items.map((i) => i.kind)).toContain('setup_payouts');
    expect(badge.items.map((i) => i.kind)).toContain('setup_payouts');
  });

  it('does not restore the payout action from an older in-flight response', async () => {
    await mount();
    const pending = deferred<ReturnType<typeof actions>>();
    m.getActions.mockReturnValueOnce(pending.promise);
    let refresh!: Promise<void>;
    await tr.act(async () => {
      refresh = home.refresh();
    });

    m.connectStatus.mockResolvedValue(status(true));
    await tr.act(async () => {
      await stripe.startOnboarding();
    });
    await tr.act(async () => {
      pending.resolve(actions(payout, plan));
      await refresh;
    });

    expect(home.items.map((i) => i.kind)).not.toContain('setup_payouts');
  });

  it('does not restore the payout action while dismissed actions are being read', async () => {
    await mount();
    const pending = deferred<Record<string, number>>();
    m.readDismissed.mockReturnValueOnce(pending.promise);
    let refresh!: Promise<void>;
    await tr.act(async () => {
      refresh = home.refresh();
    });

    m.connectStatus.mockResolvedValue(status(true));
    await tr.act(async () => {
      await stripe.startOnboarding();
    });
    await tr.act(async () => {
      pending.resolve({});
      await refresh;
    });

    expect(home.items.map((i) => i.kind)).not.toContain('setup_payouts');
  });

  it('shows the payout action again if a later server response requires it', async () => {
    await mount();
    m.connectStatus.mockResolvedValue(status(true));
    await tr.act(async () => {
      await stripe.startOnboarding();
    });
    expect(home.items.map((i) => i.kind)).not.toContain('setup_payouts');

    await tr.act(async () => {
      await home.refresh();
    });
    expect(home.items.map((i) => i.kind)).toContain('setup_payouts');
  });
});
