import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Appbar, Button, Switch, Text } from 'react-native-paper';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { SavedAccountCard } from '../../components/auth/SavedAccountCard';
import SessionService from '../../services/session/SessionService';
import { SavedAccountActionsSheet } from '../../components/auth/SavedAccountActionsSheet';
import { NoticeBanner } from '../../components/common/NoticeBanner';
import type { SavedAccount } from '../../types/savedAccount';
import { removeSavedAccountFromDevice, renameSavedAccount } from '../../utils/removeSavedAccount';
import BiometricService from '../../services/biometric/BiometricService';
import type { AccountManagementScreenProps } from '../../navigation/types';

function AccountManagementScreenBase() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { auth, savedAccounts } = useStore();
  const navigation = useNavigation<AccountManagementScreenProps['navigation']>();
  const store = useStore();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ account: SavedAccount; step: 'rename' | 'confirmRemove' } | null>(
    null
  );

  useFocusEffect(
    useCallback(() => {
      void savedAccounts.hydrate();
    }, [savedAccounts])
  );

  const handleSwitch = useCallback(
    async (accountId: string) => {
      if (switchingId) return;
      setSwitchError(null);
      setSwitchingId(accountId);
      const ok = await SessionService.switchAccount(accountId);
      setSwitchingId(null);
      if (!ok) {
        const key = auth.error;
        setSwitchError(
          key?.startsWith('savedAccounts.')
            ? t(key, 'Unable to sign in. Try again or use another account.')
            : t('savedAccounts.errors.generic', 'Unable to sign in. Try again or use another account.')
        );
      }
    },
    [auth, switchingId, t]
  );

  const toggleBiometrics = useCallback(
    async (accountId: string, enabled: boolean) => {
      setBusyId(accountId);
      if (enabled) {
        if (auth.activeSavedAccountId !== accountId) {
          setBusyId(null);
          return;
        }
        const bio = await BiometricService.authenticate(
          t('savedAccounts.management.enableBioPrompt', 'Confirm to enable biometrics')
        );
        if (!bio.ok) {
          setBusyId(null);
          return;
        }
        await SessionService.enableBiometricsForActiveAccount({
          skipAuthentication: true,
        });
      } else {
        await SessionService.disableBiometricsForAccount(accountId);
      }
      setBusyId(null);
    },
    [auth.activeSavedAccountId, t]
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.pageBackground }]} edges={['top']}>
      <Appbar.Header style={{ backgroundColor: colors.surface }} statusBarHeight={0}>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title={t('savedAccounts.management.title', 'Saved accounts')} />
      </Appbar.Header>
      <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xl }}>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginBottom: spacing.md }}>
          {t(
            'savedAccounts.management.subtitle',
            'Accounts you’ve used on this phone. Tap one to switch to it.'
          )}
        </Text>

        {switchError ? (
          <NoticeBanner tone="error" message={switchError} style={{ marginBottom: spacing.md }} />
        ) : null}

        {savedAccounts.sortedAccounts.map((account) => {
          const isActive = auth.activeSavedAccountId === account.id;
          const name = account.label?.trim() || account.displayName;
          return (
            <View key={account.id} style={{ marginBottom: spacing.lg }}>
              <SavedAccountCard
                account={account}
                disabled={busyId === account.id || (!!switchingId && switchingId !== account.id)}
                busy={switchingId === account.id}
                onPress={() => {
                  if (isActive) return;
                  void handleSwitch(account.id);
                }}
              />

              {isActive ? (
                <Text variant="labelMedium" style={{ color: colors.primary.main, marginTop: 4 }}>
                  {t('savedAccounts.management.active', 'Active account')}
                </Text>
              ) : null}

              <View style={[styles.row, { marginTop: spacing.sm }]}>
                <Text variant="bodyMedium" style={{ color: colors.text.primary, flex: 1 }}>
                  {t('savedAccounts.management.biometrics', 'Biometrics')}
                </Text>
                <Switch
                  value={account.biometricEnabled}
                  onValueChange={(v) => void toggleBiometrics(account.id, v)}
                  disabled={
                    busyId === account.id ||
                    (!account.biometricEnabled && auth.activeSavedAccountId !== account.id)
                  }
                />
              </View>

              {account.lastLoginAt ? (
                <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 4 }}>
                  {t('savedAccounts.management.lastLogin', 'Last login: {{date}}', {
                    date: new Date(account.lastLoginAt).toLocaleString(),
                  })}
                </Text>
              ) : null}

              <View style={[styles.actionsRow, { gap: spacing.sm, marginTop: spacing.sm }]}>
                <Button
                  mode="outlined"
                  icon="pencil-outline"
                  compact
                  onPress={() => setSheet({ account, step: 'rename' })}
                  disabled={!!switchingId}
                  contentStyle={styles.actionBtn}
                  style={styles.actionBtnWrap}
                  accessibilityLabel={t('savedAccounts.management.renameA11y', 'Rename {{name}}', { name })}
                >
                  {t('savedAccounts.management.rename', 'Rename')}
                </Button>
                <Button
                  mode="outlined"
                  icon="trash-can-outline"
                  compact
                  textColor={colors.error.main}
                  onPress={() => setSheet({ account, step: 'confirmRemove' })}
                  disabled={!!switchingId}
                  contentStyle={styles.actionBtn}
                  style={[styles.actionBtnWrap, { borderColor: colors.error.main }]}
                  accessibilityLabel={t('savedAccounts.management.removeA11y', 'Remove {{name}} from this device', { name })}
                >
                  {t('savedAccounts.management.remove', 'Remove')}
                </Button>
              </View>
            </View>
          );
        })}
      </ScrollView>
      <SavedAccountActionsSheet
        account={sheet?.account ?? null}
        initialStep={sheet?.step}
        isActive={
          !!sheet && auth.isAuthenticated && auth.activeSavedAccountId === sheet.account.id
        }
        onRename={(account, label) => renameSavedAccount(store, account.id, label)}
        onRemove={(account) => removeSavedAccountFromDevice(store, account.id)}
        onDismiss={() => setSheet(null)}
      />
    </SafeAreaView>
  );
}

export default observer(AccountManagementScreenBase);

const styles = StyleSheet.create({
  container: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap' },
  actionBtn: { minHeight: 44, paddingHorizontal: 6 },
  actionBtnWrap: { minWidth: 110 },
});
