import { makeAutoObservable, runInAction } from 'mobx';
import i18n from '../i18n';
import { agentApi } from '../services/agentApi';
import {
  startOrderAlertSound,
  stopOrderAlertSound,
} from '../services/orderAlertSound';
import {
  navigateToAgentOpenOrders,
  navigateToOrderFromPush,
} from '../navigation/rootNavigationRef';
import type { OrderOfferDetails } from '../types/orderOffer';
import type { DedicatedDeclineReason } from '../utils/dedicatedRelease';
import type { RootStore } from './RootStore';

/**
 * Cap the offer fetch: the loading screen has no close button, so a stalled
 * request would otherwise pin the agent on a spinner.
 */
const OFFER_LOAD_TIMEOUT_MS = 15_000;

function withLoadTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('ORDER_OFFER_LOAD_TIMEOUT')),
      OFFER_LOAD_TIMEOUT_MS
    );
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export type OrderOfferUiState =
  | 'loading'
  | 'active'
  | 'accepting'
  | 'unavailable'
  | 'insufficientFunds'
  | 'error';

/**
 * Drives the cross-persona full-screen delivery offer. Lives in the root store
 * so it survives the navigator remount that happens when switching persona.
 * Never trusts the client to reserve the order: accept always calls the backend
 * atomic claim and reacts to its result.
 */
export class OrderOfferStore {
  visible = false;
  orderId: string | null = null;
  uiState: OrderOfferUiState = 'loading';
  details: OrderOfferDetails | null = null;
  message: string | null = null;

  private root: RootStore;
  private pendingOrderId: string | null = null;
  private pendingCheck = false;
  /** Suppresses re-showing an offer the user closed/declined this session. */
  private lastClosedOrderId: string | null = null;
  /** Ignore "already taken" pushes for an order this user just accepted. */
  private lastAcceptedOrderId: string | null = null;
  /**
   * Invalidates in-flight offer loads. Bumped whenever the screen changes
   * (new present, close, decline, taken push) so a late response can't
   * overwrite or revive a newer state.
   */
  private presentEpoch = 0;

  constructor(root: RootStore) {
    this.root = root;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  private t(key: string, fallback: string): string {
    return i18n.t(key, fallback);
  }

  private get canPresent(): boolean {
    return (
      this.root.auth.isAuthenticated && this.root.persona.loadState === 'ready'
    );
  }

  /**
   * Entry point from a push tap / foreground push. Shows the offer regardless
   * of the active persona (the persona switch happens only on accept).
   */
  async handleOfferPush(orderId: string): Promise<void> {
    if (!orderId) return;
    if (this.isShowingOffer(orderId)) return;
    if (!this.canPresent) {
      this.pendingOrderId = orderId;
      return;
    }
    await this.present(orderId);
  }

  /**
   * Entry point from an explicit notification tap. Always shows the offer
   * even if previously dismissed by the user.
   */
  async handleOfferTap(orderId: string): Promise<void> {
    if (!orderId) return;
    this.lastClosedOrderId = null;
    if (this.isShowingOffer(orderId)) return;
    if (!this.canPresent) {
      this.pendingOrderId = orderId;
      return;
    }
    await this.present(orderId);
  }

  /**
   * App-open / foreground entry point. Silently checks for a pending offer for
   * the current user and shows it if one is active, regardless of persona.
   */
  async checkPendingOffer(): Promise<void> {
    if (!this.canPresent) {
      this.pendingCheck = true;
      return;
    }
    if (this.visible) return;
    const epoch = this.presentEpoch;
    try {
      const res = await agentApi.orders.getPendingOffer();
      // A push presented (or the user closed) an offer while this check ran.
      if (epoch !== this.presentEpoch || this.visible) return;
      if (!res.active || !res.offer) return;
      if (res.offer.orderId === this.lastClosedOrderId) return;
      runInAction(() => {
        this.visible = true;
        this.orderId = res.offer!.orderId;
        this.details = res.offer;
        this.uiState = 'active';
        this.message = null;
      });
      startOrderAlertSound('orderOffer');
    } catch {
      // Silent: app-open check never surfaces an error UI.
    }
  }

  /** Re-run any offer that arrived before the session was ready. */
  flushPending(): void {
    if (!this.canPresent) return;
    const pending = this.pendingOrderId;
    if (pending) {
      this.pendingOrderId = null;
      // Prefer tap path so a queued offer always clears lastClosedOrderId.
      void this.handleOfferTap(pending);
      return;
    }
    if (this.pendingCheck) {
      this.pendingCheck = false;
      void this.checkPendingOffer();
    }
  }

  /** Same offer already loading or on screen: don't flash back to loading. */
  private isShowingOffer(orderId: string): boolean {
    return (
      this.visible &&
      this.orderId === orderId &&
      (this.uiState === 'loading' ||
        this.uiState === 'active' ||
        this.uiState === 'accepting')
    );
  }

  private async present(orderId: string): Promise<void> {
    const epoch = ++this.presentEpoch;
    runInAction(() => {
      this.visible = true;
      this.orderId = orderId;
      this.uiState = 'loading';
      this.details = null;
      this.message = null;
    });
    startOrderAlertSound('orderOffer');

    try {
      const res = await withLoadTimeout(agentApi.orders.getOffer(orderId));
      // Closed, declined, taken or replaced while loading: drop the stale result.
      if (epoch !== this.presentEpoch || !this.visible) return;
      runInAction(() => this.showFromResponse(res));
    } catch (error) {
      if (epoch !== this.presentEpoch || !this.visible) return;
      stopOrderAlertSound('orderOffer');
      runInAction(() => {
        this.uiState = 'error';
        this.message =
          error instanceof Error &&
          error.message &&
          error.message !== 'ORDER_OFFER_LOAD_TIMEOUT'
            ? error.message
            : this.t('agent.orderOffer.loadError', 'Could not load the offer.');
      });
    }
  }

  /** Apply a fetched offer response to the (already visible) overlay. */
  private showFromResponse(res: {
    active: boolean;
    offer: OrderOfferDetails | null;
  }): void {
    if (!res.active || !res.offer) {
      stopOrderAlertSound('orderOffer');
      this.uiState = 'unavailable';
      this.message = this.t(
        'agent.orderOffer.unavailable',
        'This delivery is no longer available.'
      );
      return;
    }
    this.orderId = res.offer.orderId;
    this.details = res.offer;
    this.uiState = 'active';
    this.message = null;
  }

  /**
   * Accept the offer via the backend atomic claim. Switches to the agent
   * persona first when needed, since the claim runs persona-scoped logic.
   */
  async accept(): Promise<void> {
    const orderId = this.orderId;
    if (!orderId || this.uiState === 'accepting') return;
    runInAction(() => {
      this.uiState = 'accepting';
      this.message = null;
    });

    const { persona } = this.root;
    if (persona.activePersona !== 'agent' && persona.personas.includes('agent')) {
      try {
        await persona.selectPersona('agent');
      } catch {
        stopOrderAlertSound('orderOffer');
        runInAction(() => {
          this.uiState = 'error';
          this.message = this.t(
            'agent.orderOffer.personaSwitchFailed',
            'Could not switch to delivery mode. Please try again.'
          );
        });
        return;
      }
    }

    try {
      const res = await agentApi.orders.acceptOffer(orderId);
      if (!res.success) {
        throw new Error(res.message ?? 'ACCEPT_FAILED');
      }
      this.root.ordersSignal.notifyStatusChanged();
      this.lastAcceptedOrderId = orderId;
      this.dismiss();
      navigateToOrderFromPush(orderId, 'agent');
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      runInAction(() => {
        stopOrderAlertSound('orderOffer');
        if (/insufficient|balance/i.test(msg)) {
          this.uiState = 'insufficientFunds';
          this.message =
            msg ||
            this.t(
              'agent.orderOffer.insufficientFunds',
              'Insufficient balance to claim this delivery.'
            );
        } else {
          this.uiState = 'unavailable';
          this.message =
            msg ||
            this.t(
              'agent.orderOffer.taken',
              'Another courier accepted this delivery first.'
            );
        }
      });
    }
  }

  /**
   * Decline (or auto-decline on timeout). Optimistically dismisses. `reason` is the optional
   * "Can't take this" reason (#664); the server records it on dedicated offers only.
   */
  async decline(reason?: DedicatedDeclineReason): Promise<void> {
    const orderId = this.orderId;
    this.dismiss();
    if (!orderId) return;
    try {
      if (reason) await agentApi.orders.declineOffer(orderId, reason);
      else await agentApi.orders.declineOffer(orderId);
    } catch {
      // Best-effort: the offer expires server-side regardless.
    }
  }

  /** Called when a cancellation push arrives (another courier won). */
  cancelIfMatches(orderId: string): void {
    if (this.lastAcceptedOrderId === orderId) return;
    if (this.visible && this.orderId === orderId) {
      this.presentEpoch += 1;
      stopOrderAlertSound('orderOffer');
      runInAction(() => {
        this.uiState = 'unavailable';
        this.message = this.t(
          'agent.orderOffer.taken',
          'Another courier accepted this delivery first.'
        );
        this.details = null;
      });
    }
  }

  /** Navigate to the open-orders list (top-up fallback lives there). */
  goToAvailableOrders(): void {
    this.dismiss();
    navigateToAgentOpenOrders();
  }

  dismiss(): void {
    this.presentEpoch += 1;
    stopOrderAlertSound('orderOffer');
    // Remember the closed offer so app-open/foreground checks don't re-pop it.
    if (this.orderId) {
      this.lastClosedOrderId = this.orderId;
    }
    this.visible = false;
    this.orderId = null;
    this.details = null;
    this.uiState = 'loading';
    this.message = null;
  }
}
