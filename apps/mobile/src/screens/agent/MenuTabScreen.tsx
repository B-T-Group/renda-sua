import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { ActivityIndicator, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { useManualAppUpdateCheck } from '../../hooks/useManualAppUpdateCheck';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { MenuModeRow } from '../../components/menu/MenuModeRow';
import { MenuLanguageRow } from '../../components/menu/MenuLanguageRow';
import { MenuQuickTiles } from '../../components/menu/MenuQuickTiles';
import { MenuFooter } from '../../components/menu/MenuFooter';
import { TabAwareSnackbar } from '../../components/feedback/TabAwareSnackbar';
import { UserMenuRow } from '../../components/common/UserMenuRow';
import { UserMenuSection } from '../../components/common/UserMenuSection';
import { MyRatingMenuRow } from '../../components/rating/MyRatingMenuRow';
import { UserProfileHeaderCard } from '../../components/common/UserProfileHeaderCard';
import { LogoutAccountSheet } from '../../components/auth/LogoutAccountSheet';
import { useLogoutAccountSheet } from '../../hooks/useLogoutAccountSheet';
import type { AppNavScreen } from '../../navigation/AppNavigator';
import { agentDisplayName, agentInitial } from '../../utils/agentProfileDisplay';
import { useAgentLocationOptional } from '../../contexts/AgentLocationContext';
import { useAgentFocus } from '../../hooks/useAgentFocus';

const ROOT_STACK_SCREENS: AppNavScreen[] = [
  'Earnings',
  'AgentAccounts',
  'UserPurchaseCredits',
  'UserPaymentPrograms',
  'AgentBusinessReferral',
  'AgentBusinessesHub',
  'MyReferrals',
  'Profile',
  'MyRatings',
  'NotificationPreferences',
  'AgentAvailability',
  'SavedAccounts',
  'AccountManagement',
  'ConfigurePayments',
  'MobilePaymentPhones',
  'Documents',
  'Terms',
  'Privacy',
  'FAQ',
  'AssistantChat',
  'Messages',
  'SupportTickets',
  'AgentLocationTracking',
  'DedicatedHub',
];

function MenuTabScreen() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { auth } = useStore();
  const tabScrollBottomPad = useMainTabContentBottomPadding(40);
  const {
    checking: checkingUpdate,
    runCheck: handleCheckUpdate,
    snack: updateSnack,
    dismissSnack: dismissUpdateSnack,
  } = useManualAppUpdateCheck();
  const navigation = useNavigation<{
    navigate: (name: AppNavScreen, params?: { segment?: 'commissions' | 'deliveries' | 'objectives' | 'wallet' }) => void;
    getParent: () => {
      navigate: (
        name: AppNavScreen,
        params?: { segment?: 'opportunities' | 'stores'; tab?: 'dedicated' | 'referred' }
      ) => void;
    } | undefined;
  }>();
  const rootNav = navigation.getParent();
  const locationCtx = useAgentLocationOptional();
  const { isStripeRail } = useIsStripeRail();
  const { showCommercial, showDelivery } = useAgentFocus(true);

  const logoutSheet = useLogoutAccountSheet();

  const goTo = useCallback(
    (screen: AppNavScreen, params?: { tab?: 'dedicated' | 'referred' }) => {
      if (ROOT_STACK_SCREENS.includes(screen) && rootNav) {
        rootNav.navigate(screen, params);
      } else {
        navigation.navigate(screen);
      }
    },
    [navigation, rootNav]
  );

  const handleLogout = useCallback(() => {
    logoutSheet.open();
  }, [logoutSheet]);

  const locationSubtitle = () => {
    const consent = locationCtx?.consent;
    if (consent === 'accepted')
      return t('agent.locationTracking.menuSubtitleEnabled', 'Location consent accepted');
    return t('agent.locationTracking.menuSubtitleOff', 'Set up in settings');
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.pageBackground }]}
      edges={[]}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabScrollBottomPad, paddingHorizontal: spacing.md, paddingTop: spacing.md }]}
        showsVerticalScrollIndicator={false}
      >
        {auth.user ? (
          <UserProfileHeaderCard
            displayName={agentDisplayName(auth.user)}
            initials={agentInitial(auth.user)}
            photoUri={auth.displayProfilePhotoUri}
            contactText={auth.user.email || auth.user.phoneNumber}
            onPress={() => goTo('Profile')}
          />
        ) : null}

        <MenuQuickTiles
          tiles={[
            {
              key: 'wallet',
              icon: 'wallet-outline',
              label: t('menuTab.walletSection', 'Wallet'),
              onPress: () => navigation.navigate('Pay', { segment: 'wallet' }),
            },
            {
              key: 'earnings',
              icon: 'cash-multiple',
              label: t('nav.earnings', 'Earnings'),
              onPress: () => goTo('Earnings'),
            },
            ...(showCommercial || showDelivery
              ? [
                  {
                    key: 'businesses',
                    icon: 'storefront-outline' as const,
                    label: t('agent.myBusinesses.navTitle', 'Businesses'),
                    onPress: () =>
                      goTo(
                        'AgentBusinessesHub',
                        showCommercial && !showDelivery
                          ? { tab: 'referred' }
                          : { tab: 'dedicated' }
                      ),
                  },
                ]
              : []),
            {
              key: 'messages',
              icon: 'message-text-outline',
              label: t('nav.messages', 'Messages'),
              onPress: () => goTo('Messages'),
            },
          ]}
        />

        <MenuModeRow />

        <UserMenuSection title={t('menuTab.sections.work', 'Work')}>
          {showDelivery ? (
            <UserMenuRow
              icon="briefcase-search-outline"
              label={t('menuTab.opportunitiesTitle', 'Opportunities')}
              subtitle={t('menuTab.opportunitiesSubtitle', 'Dedicated store spots near you')}
              onPress={() => rootNav?.navigate('DedicatedHub', { segment: 'opportunities' })}
            />
          ) : null}
          {showCommercial || showDelivery ? (
            <UserMenuRow
              icon="storefront-outline"
              label={t('agent.myBusinesses.navTitle', 'Businesses')}
              subtitle={t(
                'agent.myBusinesses.menuSubtitle',
                'Dedicated stores and businesses you refer'
              )}
              onPress={() =>
                goTo(
                  'AgentBusinessesHub',
                  showCommercial && !showDelivery ? { tab: 'referred' } : { tab: 'dedicated' }
                )
              }
            />
          ) : null}
          {/* Commercial agents reach this from their referred businesses. */}
          {!showCommercial ? (
            <UserMenuRow
              icon="account-heart-outline"
              label={t('myReferrals.title', 'My referrals')}
              subtitle={t('myReferrals.menuSubtitle', 'Your code, referrals and bonuses')}
              onPress={() => goTo('MyReferrals')}
            />
          ) : null}
          <UserMenuRow
            icon="crosshairs-gps"
            label={t('agent.locationTracking.menuTitle', 'Delivery tracking')}
            subtitle={locationSubtitle()}
            onPress={() => goTo('AgentLocationTracking')}
          />
          <UserMenuRow
            icon="clock-outline"
            label={t('slotPrefs.navTitle', 'Availability')}
            subtitle={t('slotPrefs.title', 'Preferred delivery times')}
            onPress={() => goTo('AgentAvailability')}
          />
        </UserMenuSection>

        <UserMenuSection title={t('menuTab.walletSection', 'Wallet')}>
          <UserMenuRow
            icon="cash-multiple"
            label={t('nav.earnings', 'Earnings')}
            subtitle={t('menuTab.earningsSubtitle', 'Earnings and withdrawals')}
            onPress={() => goTo('Earnings')}
          />
          <UserMenuRow
            icon="wallet-outline"
            label={t('menuTab.accountsTitle', 'My wallet')}
            subtitle={t(
              'menuTab.walletHubSubtitle',
              'Balance, store credits and cash advance'
            )}
            onPress={() => navigation.navigate('Pay', { segment: 'wallet' })}
          />
          {isStripeRail ? (
            <UserMenuRow
              icon="credit-card-outline"
              label={t('payments.menuTitle', 'Payments')}
              subtitle={t('payments.menuSubtitle', 'Configure Stripe payouts')}
              onPress={() => goTo('ConfigurePayments')}
            />
          ) : (
            <UserMenuRow
              icon="cellphone-check"
              label={t('mobilePaymentPhone.menuTitle', 'Mobile money numbers')}
              subtitle={t(
                'mobilePaymentPhone.menuSubtitle',
                'Add, verify, and delete payout numbers'
              )}
              onPress={() => goTo('MobilePaymentPhones')}
            />
          )}
        </UserMenuSection>

        <UserMenuSection title={t('menuTab.sections.settings', 'Settings')}>
          <MenuLanguageRow />
          <UserMenuRow
            icon="bell-outline"
            label={t('notifications.preferences.title', 'Notification preferences')}
            subtitle={t(
              'notifications.preferences.menuSubtitle',
              'Push, WhatsApp, email, and categories'
            )}
            onPress={() => goTo('NotificationPreferences')}
          />
          <UserMenuRow
            icon="file-document-multiple-outline"
            label={t('nav.documents', 'Documents')}
            subtitle={t('menuTab.documentsSubtitle', 'ID verification documents')}
            onPress={() => goTo('Documents')}
          />
          <MyRatingMenuRow persona="agent" onPress={() => goTo('MyRatings')} />
        </UserMenuSection>

        <UserMenuSection title={t('menuTab.sections.help', 'Help')}>
          <UserMenuRow
            icon="ticket-outline"
            label={t('nav.supportTickets', 'Support tickets')}
            subtitle={t('menuTab.supportTicketsSubtitle', 'Support and complaints')}
            onPress={() => goTo('SupportTickets')}
          />
          <UserMenuRow
            icon="help-circle-outline"
            label={t('nav.faq', 'FAQ')}
            onPress={() => goTo('FAQ')}
          />
          <UserMenuRow
            icon="cellphone-arrow-down"
            label={t('menuTab.checkUpdates', 'Check for updates')}
            onPress={handleCheckUpdate}
            disabled={checkingUpdate}
            trailingElement={
              checkingUpdate ? (
                <ActivityIndicator size="small" color={colors.primary.main} />
              ) : (
                <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text.disabled} />
              )
            }
          />
        </UserMenuSection>

        <MenuFooter
          productName="Rendasua Agent"
          onTerms={() => goTo('Terms')}
          onPrivacy={() => goTo('Privacy')}
          onLogout={handleLogout}
        />
      </ScrollView>

      <TabAwareSnackbar visible={!!updateSnack} onDismiss={dismissUpdateSnack} duration={5000}>
        {updateSnack}
      </TabAwareSnackbar>

      <LogoutAccountSheet
        visible={logoutSheet.visible}
        displayName={logoutSheet.displayName}
        loading={logoutSheet.busy}
        onKeepOnDevice={() => void logoutSheet.keep()}
        onRemoveCompletely={() => void logoutSheet.remove()}
        onDismiss={logoutSheet.dismiss}
      />
    </SafeAreaView>
  );
}

export default observer(MenuTabScreen);

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: {},
});
