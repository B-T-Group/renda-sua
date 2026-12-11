import SavedAccountService from '../services/savedAccount/SavedAccountService';
import SecureStorageService from '../services/storage/SecureStorageService';
import type { RootStore } from '../stores/RootStore';

/**
 * Remove a saved account from this device. Removing the signed-in account signs out
 * (and forgets it); any other account just loses its stored refresh token and row.
 */
export async function removeSavedAccountFromDevice(
  store: Pick<RootStore, 'auth' | 'savedAccounts'>,
  accountId: string
): Promise<void> {
  const { auth, savedAccounts } = store;
  if (auth.isAuthenticated && auth.activeSavedAccountId === accountId) {
    await auth.logout('remove');
    return;
  }
  const account = await SavedAccountService.findById(accountId);
  if (account) {
    await SecureStorageService.deleteRefreshToken(account.secureStoreKey);
    await SavedAccountService.remove(accountId);
  }
  await savedAccounts.hydrate();
}

export async function renameSavedAccount(
  store: Pick<RootStore, 'savedAccounts'>,
  accountId: string,
  label: string
): Promise<void> {
  await SavedAccountService.setLabel(accountId, label || undefined);
  await store.savedAccounts.hydrate();
}
