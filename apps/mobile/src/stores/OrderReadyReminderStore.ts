import { makeAutoObservable, runInAction } from 'mobx';
import i18n from '../i18n';
import type { OrderReadyReminderPayload } from '../notifications/interruptRegistry';
import { BUSINESS_PERSONA_HEADERS } from '../notifications/personaHeaders';
import { navigateToOrderFromPush } from '../navigation/rootNavigationRef';
import { businessApi } from '../services/businessApi';
import { delegateApi } from '../services/delegateApi';
import {
  classifyReadyReminderStatus,
  readyReminderKey,
} from '../utils/orderReadyReminder';
import type { RootStore } from './RootStore';

export type OrderReadyReminderUiState =
  | 'checking'
  | 'ask'
  | 'submitting'
  | 'done'
  | 'already_ready'
  | 'closed'
  | 'not_ready_to_mark'
  | 'error';

function errorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/**
 * "Is order N ready?" dialog for scheduled orders (T-30 / T-15 reminder push).
 * Yes marks the order ready with the same endpoint the business uses; Not yet
 * just closes. One order status read when the dialog opens (to catch an order
 * that is already ready or cancelled), nothing before.
 */
export class OrderReadyReminderStore {
  visible = false;
  payload: OrderReadyReminderPayload | null = null;
  uiState: OrderReadyReminderUiState = 'checking';
  /** Order number from the server, used when an older push has none. */
  fetchedOrderNumber: string | null = null;
  error: string | null = null;

  private root: RootStore;
  /** FIFO of reminders that arrived while the session or another dialog was busy. */
  private pending: OrderReadyReminderPayload[] = [];
  /** Reminders the user already closed, so a foreground repeat does not reopen them. */
  private closedKeys = new Set<string>();

  constructor(root: RootStore) {
    this.root = root;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  private t(key: string, fallback: string): string {
    return i18n.t(key, { defaultValue: fallback });
  }

  private canPresentFor(payload: OrderReadyReminderPayload): boolean {
    const p = this.root.persona;
    if (
      !this.root.auth.isAuthenticated ||
      p.loadState !== 'ready' ||
      !p.showMainApp ||
      p.pickingPersona
    ) {
      return false;
    }
    // Delegates act through the delegate API, which needs the delegation context.
    return payload.delegate ? p.isDelegationContext : !p.isDelegationContext;
  }

  private get isBusy(): boolean {
    return (
      this.visible &&
      (this.uiState === 'checking' ||
        this.uiState === 'ask' ||
        this.uiState === 'submitting')
    );
  }

  private enqueue(payload: OrderReadyReminderPayload): void {
    const key = readyReminderKey(payload.orderId, payload.reminderKind);
    const same = (p: OrderReadyReminderPayload) =>
      readyReminderKey(p.orderId, p.reminderKind) === key;
    if (this.payload && same(this.payload)) return;
    if (this.pending.some(same)) return;
    this.pending.push(payload);
  }

  /** Foreground push: open unless the user already closed this reminder. */
  async handlePush(payload: OrderReadyReminderPayload): Promise<void> {
    if (this.closedKeys.has(readyReminderKey(payload.orderId, payload.reminderKind))) {
      return;
    }
    await this.enqueueOrPresent(payload);
  }

  /** Tap on the notification: always open, even if it was closed before. */
  async handleTap(payload: OrderReadyReminderPayload): Promise<void> {
    this.closedKeys.delete(readyReminderKey(payload.orderId, payload.reminderKind));
    await this.enqueueOrPresent(payload);
  }

  flushPending(): void {
    if (this.isBusy) return;
    const index = this.pending.findIndex((p) => this.canPresentFor(p));
    if (index < 0) return;
    const [next] = this.pending.splice(index, 1);
    void this.handleTap(next);
  }

  private async enqueueOrPresent(payload: OrderReadyReminderPayload): Promise<void> {
    if (!this.canPresentFor(payload)) {
      this.enqueue(payload);
      return;
    }
    if (this.isBusy && this.payload) {
      if (this.payload.orderId !== payload.orderId) {
        this.enqueue(payload);
        return;
      }
      // A later reminder for the order on screen replaces the earlier one,
      // unless the answer is already on its way.
      if (this.uiState === 'submitting') return;
    }
    await this.present(payload);
  }

  private async present(payload: OrderReadyReminderPayload): Promise<void> {
    const key = readyReminderKey(payload.orderId, payload.reminderKind);
    runInAction(() => {
      this.visible = true;
      this.payload = payload;
      this.uiState = 'checking';
      this.fetchedOrderNumber = null;
      this.error = null;
    });
    try {
      const res = payload.delegate
        ? await delegateApi.orders.getById(payload.orderId)
        : await businessApi.orders.getById(payload.orderId, BUSINESS_PERSONA_HEADERS);
      this.applyIfShowing(key, () => {
        const order = res.order as { current_status?: string; order_number?: string };
        this.fetchedOrderNumber = order.order_number?.trim() || null;
        const state = classifyReadyReminderStatus(order.current_status);
        this.uiState = state === 'actionable' ? 'ask' : state;
      });
    } catch {
      // Could not read the order: still let the business answer; the server decides.
      this.applyIfShowing(key, () => {
        this.uiState = 'ask';
      });
    }
  }

  /** "Yes, it's ready": same endpoint as the order screen's Ready action. */
  async confirmReady(): Promise<void> {
    const payload = this.payload;
    if (!payload || this.uiState === 'submitting') return;
    const key = readyReminderKey(payload.orderId, payload.reminderKind);
    runInAction(() => {
      this.uiState = 'submitting';
      this.error = null;
    });
    try {
      if (payload.delegate) {
        await delegateApi.orders.completePreparation({ orderId: payload.orderId });
      } else {
        await businessApi.orders.completePreparation(
          { orderId: payload.orderId },
          BUSINESS_PERSONA_HEADERS
        );
      }
      this.root.incomingOrder.bumpLiveRevision();
      this.applyIfShowing(key, () => {
        this.uiState = 'done';
      });
    } catch (e: unknown) {
      this.applyIfShowing(key, () => {
        this.uiState = 'ask';
        this.error = errorMessage(
          e,
          this.t('orders.readyReminder.error', 'Could not mark the order ready. Please try again.')
        );
      });
    }
  }

  /** "Not yet" and the close button: just close. */
  dismiss(): void {
    if (this.payload) {
      this.closedKeys.add(readyReminderKey(this.payload.orderId, this.payload.reminderKind));
    }
    this.clear();
    if (this.pending.length > 0) queueMicrotask(() => this.flushPending());
  }

  /** Close and open the order screen for the persona that received the reminder. */
  viewOrder(): void {
    const payload = this.payload;
    this.dismiss();
    if (!payload) return;
    const persona = payload.delegate ? 'delegate' : 'business';
    if (navigateToOrderFromPush(payload.orderId, persona)) return;
    const p = this.root.persona;
    if (!payload.delegate && p.personas.includes('business') && !p.pickingPersona) {
      // The business shell is not mounted yet: switch, then retry once it is.
      void p.selectPersona('business').then(() => {
        setTimeout(() => navigateToOrderFromPush(payload.orderId, 'business'), 350);
      });
    }
  }

  /** Full clear on logout / session reset. */
  reset(): void {
    this.clear();
    this.pending = [];
    this.closedKeys.clear();
  }

  private clear(): void {
    this.visible = false;
    this.payload = null;
    this.uiState = 'checking';
    this.fetchedOrderNumber = null;
    this.error = null;
  }

  private applyIfShowing(key: string, apply: () => void): void {
    runInAction(() => {
      const p = this.payload;
      if (!this.visible || !p || readyReminderKey(p.orderId, p.reminderKind) !== key) return;
      apply();
    });
  }
}
