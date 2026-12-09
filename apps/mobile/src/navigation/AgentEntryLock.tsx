import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { observer } from 'mobx-react-lite';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { useStore } from '../stores/RootStore';
import { PersonaQuickSwitch } from '../components/persona/PersonaQuickSwitch';
import AgentAgreementScreen from '../screens/agent/AgentAgreementScreen';
import ProfileScreen from '../screens/shared/ProfileScreen';

const LockStack = createNativeStackNavigator();

/** Header-right "Log out" on the contract screen, so an agent is never stuck behind the lock. */
export const LockLogoutButton = observer(function LockLogoutButton() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { auth } = useStore();
  return (
    <Button
      mode="text"
      compact
      onPress={() => void auth.logout()}
      textColor={colors.primary.main}
      labelStyle={styles.logoutLabel}
      accessibilityLabel={t('persona.logout', 'Log out')}
      testID="agent-lock-logout"
    >
      {t('persona.logout', 'Log out')}
    </Button>
  );
});

export const AgentEntryLock = observer(function AgentEntryLock({
  phase,
  onEntered,
}: {
  phase: 'loading' | 'locked';
  onEntered: () => void;
}) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  if (phase === 'loading') {
    return (
      <View style={[styles.flex, styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator color={colors.primary.main} />
      </View>
    );
  }
  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <LockStack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.pageBackground },
          headerTintColor: colors.text.primary,
          headerTitleStyle: typography.h6,
          headerShadowVisible: false,
        }}
      >
        <LockStack.Screen
          name="AgentAgreement"
          options={{
            title: t('agentContract.title', 'Sign your agent agreement'),
            headerRight: () => <LockLogoutButton />,
          }}
        >
          {() => <AgentAgreementScreen onEntered={onEntered} />}
        </LockStack.Screen>
        <LockStack.Screen name="Profile" component={ProfileScreen} options={{ title: t('nav.profile', 'Profile') }} />
      </LockStack.Navigator>
      <LockPersonaFooter />
    </View>
  );
});

function LockPersonaFooter() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.switchFooter,
        {
          backgroundColor: colors.pageBackground,
          borderTopColor: colors.divider,
          paddingBottom: insets.bottom + 8,
        },
      ]}
    >
      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
        {t('agentContract.switchHint', 'Shop or run your business while you sign.')}
      </Text>
      <PersonaQuickSwitch switchesOnly />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  switchFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  logoutLabel: { fontSize: 15, fontWeight: '600' },
});
