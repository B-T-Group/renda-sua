/**
 * Store racine Rendasua Agent – Auth uniquement (MobX).
 * Thème géré par ThemeContext, pas par un store.
 */

import { clearClientOrdersCache } from '../services/clientOrdersCache';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeAutoObservable } from 'mobx';
import React, { createContext, useContext } from 'react';
import { ENV_STORAGE_KEY, setRuntimeEnv } from '../config/envSwitch';
import { hydrateFirstOrderDebug } from '../config/firstOrderDebug';
import SessionService from '../services/session/SessionService';
import { AuthStore } from './AuthStore';
import { CartStore } from './CartStore';
import { MarketStore } from './MarketStore';
import { NudgeStore } from './NudgeStore';
import { FtueStore } from './FtueStore';
import { IncomingOrderStore } from './IncomingOrderStore';
import { OrderOfferStore } from './OrderOfferStore';
import type { OrdersFeed } from './OrdersFeed';
import { createActiveOrdersFeed, createCashOrdersFeed } from './ordersFeeds';
import { businessApi } from '../services/businessApi';
import { OrdersSignalStore } from './OrdersSignalStore';
import { PersonaStore } from './PersonaStore';
import { SavedAccountStore } from './SavedAccountStore';
import { StockAvailabilityStore } from './StockAvailabilityStore';
import { OrderReadyReminderStore } from './OrderReadyReminderStore';
import { AdminBroadcastStore } from './AdminBroadcastStore';
import { ReferralRejectionStore } from './ReferralRejectionStore';
import { PickupReminderStore } from './PickupReminderStore';
import { StorePickupReminderStore } from './StorePickupReminderStore';
import { AssistantStore } from './AssistantStore';
import { AssistantCharacterStore } from './AssistantCharacterStore';
import { resetStockAvailabilityPending } from '../hooks/useStockAvailabilityChecks';
import { hydrateFirstOrderJourneyPins } from '../utils/firstOrderJourneyStorage';
import { hydrateHomeLaneMemory } from '../utils/homeLaneMemory';

export class RootStore {
  public auth: AuthStore;
  public savedAccounts: SavedAccountStore;
  public persona: PersonaStore;
  public cart: CartStore;
  public orderOffer: OrderOfferStore;
  public incomingOrder: IncomingOrderStore;
  public stockAvailability: StockAvailabilityStore;
  public orderReadyReminder: OrderReadyReminderStore;
  public adminBroadcast: AdminBroadcastStore;
  public referralRejection: ReferralRejectionStore;
  public pickupReminder: PickupReminderStore;
  public storePickupReminder: StorePickupReminderStore;
  public ordersSignal: OrdersSignalStore;
  /**
   * The business owner's active orders (+ counts for the Orders screen), shared
   * by the tab badge, Home and the Orders screen: one request per live event.
   */
  public activeOrders: OrdersFeed;
  /** Orders waiting on a cash reconciliation (Home rows, Orders > Issues). */
  public cashOrders: OrdersFeed;
  public nudge: NudgeStore;
  public ftue: FtueStore;
  public market: MarketStore;
  public assistant: AssistantStore;
  /** Renda character state for the chat hero + header avatar (#451 PR-5a). */
  public assistantCharacter: AssistantCharacterStore;

  constructor() {
    makeAutoObservable(this);
    this.auth = new AuthStore(this);
    this.savedAccounts = new SavedAccountStore();
    this.persona = new PersonaStore(this);
    this.cart = new CartStore();
    this.orderOffer = new OrderOfferStore(this);
    this.incomingOrder = new IncomingOrderStore(this);
    const ownerOrdersApi = {
      list: (filters?: Parameters<typeof businessApi.orders.list>[0]) =>
        businessApi.orders.list(filters),
      summary: async (filters?: Parameters<typeof businessApi.orders.summary>[0]) =>
        (await businessApi.orders.summary(filters)).summary,
    };
    this.activeOrders = createActiveOrdersFeed(ownerOrdersApi);
    this.cashOrders = createCashOrdersFeed(ownerOrdersApi);
    this.activeOrders.attach(this.incomingOrder);
    this.cashOrders.attach(this.incomingOrder);
    this.stockAvailability = new StockAvailabilityStore(this);
    this.orderReadyReminder = new OrderReadyReminderStore(this);
    this.adminBroadcast = new AdminBroadcastStore();
    this.referralRejection = new ReferralRejectionStore();
    this.pickupReminder = new PickupReminderStore();
    this.storePickupReminder = new StorePickupReminderStore();
    this.ordersSignal = new OrdersSignalStore();
    this.nudge = new NudgeStore();
    this.ftue = new FtueStore();
    this.market = new MarketStore();
    this.assistant = new AssistantStore();
    this.assistantCharacter = new AssistantCharacterStore(this.assistant);
    SessionService.bind(this);
  }

  reset(): void {
    this.orderOffer.dismiss();
    this.incomingOrder.dismiss();
    this.activeOrders.reset();
    this.cashOrders.reset();
    this.stockAvailability.reset();
    this.orderReadyReminder.reset();
    this.adminBroadcast.reset();
    this.referralRejection.reset();
    this.pickupReminder.reset();
    this.storePickupReminder.reset();
    resetStockAvailabilityPending();
    this.persona.reset();
    this.auth.reset();
    this.cart.clear();
    clearClientOrdersCache();
    // Rotate assistant thread on sign-out (auth state change)
    this.assistant.rotateThread();
  }

  async hydrate(): Promise<void> {
    try {
      const envOverride = await AsyncStorage.getItem(ENV_STORAGE_KEY);
      if (envOverride === 'dev' || envOverride === 'prod' || envOverride === 'local') {
        setRuntimeEnv(envOverride);
      }
      await hydrateFirstOrderDebug();
      await hydrateFirstOrderJourneyPins();
      await this.savedAccounts.hydrate();
      await this.auth.hydrate();
      await this.cart.hydrateFromStorage();
      await this.nudge.hydrate();
      await this.ftue.hydrate();
      await this.market.hydrate();
      await hydrateHomeLaneMemory();
      if (this.auth.isAuthenticated) {
        await this.ftue.markCompletedIfNeeded();
        const { AppEventsService } = await import(
          '../services/analytics/AppEventsService'
        );
        const { FtueLifecycleService } = await import(
          '../services/ftue/FtueLifecycleService'
        );
        await FtueLifecycleService.syncFtueStateToServer(AppEventsService.track, {
          onboarding_version: this.ftue.completedVersion ?? 0,
          persona_intent: this.ftue.personaIntent,
          completed_at: this.ftue.completedAt,
        });
      }
    } catch (e) {
      console.error('Erreur lors de l\u2019hydratation:', e);
    }
  }
}

const RootStoreContext = createContext<RootStore | null>(null);

export const RootStoreProvider: React.FC<{
  store: RootStore;
  children: React.ReactNode;
}> = ({ store, children }) => (
  <RootStoreContext.Provider value={store}>{children}</RootStoreContext.Provider>
);

export function useStore(): RootStore {
  const store = useContext(RootStoreContext);
  if (!store) throw new Error('useStore must be used within RootStoreProvider');
  return store;
}
