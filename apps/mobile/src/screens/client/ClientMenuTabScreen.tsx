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
import type { ClientAppNavScreen } from '../../navigation/ClientRootNavigator';
import { agentDisplayName, agentInitial } from '../../utils/agentProfileDisplay';

const ROOT_STACK_SCREENS: ClientAppNavScreen[] = [
  'ClientAccounts',
  'UserPurchaseCredits',
  'UserPaymentPrograms',
  'Profile',
  'MyRatings',
  'ManageRecipients',
  'NotificationPreferences',
  'SavedAccounts',
  'AccountManagement',
  'Documents',
  'Terms',
  'Privacy',
  'FAQ',
  'AssistantChat',
  'Messages',
  'SupportTickets',
];

function ClientMenuTabScreenBase() {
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
    navigate: (name: ClientAppNavScreen) => void;
    getParent: () => { navigate: (name: ClientAppNavScreen) => void } | undefined;
  }>();
  const rootNav = navigation.getParent();

  const logoutSheet = useLogoutAccountSheet();

  const goTo = useCallback(
    (screen: ClientAppNavScreen) => {
      if (ROOT_STACK_SCREENS.includes(screen) && rootNav) {
        rootNav.navigate(screen);
      } else {
        navigation.navigate(screen);
      }
    },
    [navigation, rootNav]
  );

  const handleLogout = useCallback(() => {
    logoutSheet.open();
  }, [logoutSheet]);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.pageBackground }]}
      edges={['top']}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: tabScrollBottomPad, paddingHorizontal: spacing.md, paddingTop: spacing.md },
        ]}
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
              onPress: () => goTo('ClientAccounts'),
            },
            {
              key: 'favorites',
              icon: 'heart-outline',
              label: t('menuTab.tiles.favorites', 'Favorites'),
              onPress: () => goTo('UserLikes'),
            },
            {
              key: 'following',
              icon: 'store-outline',
              label: t('menuTab.tiles.following', 'Following'),
              onPress: () => goTo('FollowingStores'),
            },
            {
              key: 'messages',
              icon: 'message-text-outline',
              label: t('nav.messages', 'Messages'),
              onPress: () => goTo('Messages'),
            },
          ]}
        />

        <MenuModeRow />

        <UserMenuSection title={t('menuTab.sections.purchases', 'My purchases')}>
          <UserMenuRow
            icon="account-multiple-outline"
            label={t('nav.manageRecipients', 'Saved recipients')}
            subtitle={t('menuTab.recipientsSubtitle', 'Manage diaspora order recipients')}
            onPress={() => goTo('ManageRecipients')}
          />
          <UserMenuRow
            icon="hand-wave-outline"
            label={t('productInterest.clientTitle', 'My interest requests')}
            subtitle={t(
              'productInterest.clientMenuSubtitle',
              'Items you asked sellers about'
            )}
            onPress={() => goTo('ClientProductInterest')}
          />
          <UserMenuRow
            icon="package-variant-closed"
            label={t('exportOrders.myOrders', 'My export orders')}
            subtitle={t(
              'exportOrders.myOrdersHint',
              'Track your purchase order, proforma approval, and delivery.'
            )}
            onPress={() => goTo('ClientExportOrders')}
          />
          <MyRatingMenuRow persona="client" onPress={() => goTo('MyRatings')} />
        </UserMenuSection>

        <UserMenuSection title={t('menuTab.walletSection', 'Wallet')}>
          <UserMenuRow
            icon="wallet-outline"
            label={t('menuTab.accountsTitle', 'My wallet')}
            subtitle={t(
              'menuTab.walletHubSubtitle',
              'Balance, store credits and cash advance'
            )}
            onPress={() => goTo('ClientAccounts')}
          />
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
          productName="Rendasua"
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

export default observer(ClientMenuTabScreenBase);

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {},
});
