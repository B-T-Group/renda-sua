import { makeAutoObservable } from 'mobx';
import { Vibration } from 'react-native';
import { pulseOrderAlertSound } from '../services/orderAlertSound';

/**
 * Business new-order alerts and the refresh signals for business order screens.
 *
 * Businesses no longer get a full-screen "confirm this order" takeover: a new
 * order arrives as a push notification and, while the app is open, a short
 * in-app alert chime plus vibration. The order itself shows on business Home
 * and the Orders tab, which refresh from `liveRevision` /
 * `ordersRefreshEpoch`. The delivery-agent offer takeover (OrderOfferStore) is
 * separate and unchanged.
 */
export class IncomingOrderStore {
  /** Always false: kept so the business Home guards stay inert without edits. */
  readonly visible = false;
  /** Always null: kept so the business Home guards stay inert without edits. */
  readonly orderId: string | null = null;
  /** Bumped on a foreground new-order push so open-order lists can refresh. */
  ordersRefreshEpoch = 0;
  /** Bumped when the business orders subscription sees a create or status change. */
  liveRevision = 0;
  /** Hasura orders subscription: connecting, live, or disconnected. */
  ordersLiveStatus: 'idle' | 'live' | 'disconnected' = 'idle';

  constructor(_root?: unknown) {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  bumpLiveRevision(): void {
    this.liveRevision += 1;
  }

  setOrdersLiveStatus(status: 'idle' | 'live' | 'disconnected'): void {
    this.ordersLiveStatus = status;
  }

  /**
   * Foreground new-order push for the business owner (or an owner acting in a
   * delegation context, or a delegate fan-out): vibrate, play the short alert
   * chime and refresh the business order lists. Never presents a screen and
   * never switches persona.
   */
  notifyForegroundIncomingOrder(): void {
    Vibration.vibrate([0, 600, 200, 600]);
    pulseOrderAlertSound();
    this.ordersRefreshEpoch += 1;
  }

  /** Kept for sign-out reset; nothing to clear now that no screen is shown. */
  dismiss(): void {
    // no-op
  }
}
