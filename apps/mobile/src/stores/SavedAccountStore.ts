import { makeAutoObservable, runInAction } from 'mobx';
import { getEffectiveEnv } from '../config/envSwitch';
import SavedAccountService from '../services/savedAccount/SavedAccountService';
import type { SavedAccount } from '../types/savedAccount';

export class SavedAccountStore {
  accounts: SavedAccount[] = [];
  isLoading = false;
  hydrated = false;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get hasSavedAccounts(): boolean {
    return this.accounts.length > 0;
  }

  get shouldShowContinueAs(): boolean {
    return this.hydrated && this.hasSavedAccounts;
  }

  get sortedAccounts(): SavedAccount[] {
    return [...this.accounts].sort((a, b) => b.lastUsedAt - a.lastUsedAt);
  }

  /**
   * Reload the saved accounts for the current environment. The current list stays on
   * screen while it refreshes (no wipe, no spinner flash on focus); the spinner only
   * shows on the very first load. A failed read keeps what was already shown.
   */
  async hydrate(): Promise<void> {
    const firstLoad = !this.hydrated;
    if (firstLoad) {
      runInAction(() => {
        this.isLoading = true;
      });
    }
    try {
      const accounts = await SavedAccountService.listForEnv(getEffectiveEnv());
      runInAction(() => {
        this.accounts = accounts;
        this.hydrated = true;
        this.isLoading = false;
      });
    } catch {
      runInAction(() => {
        this.hydrated = true;
        this.isLoading = false;
      });
    }
  }

  reset(): void {
    this.accounts = [];
    this.isLoading = false;
    this.hydrated = false;
  }
}
