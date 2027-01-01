import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useProfileMe } from '../../hooks/useProfileMe';
import { useBusinessVerificationStatus } from '../../hooks/useBusinessVerificationStatus';
import { MenuModeRow } from '../../components/menu/MenuModeRow';
import { MenuLanguageRow } from '../../components/menu/MenuLanguageRow';
import { MenuQuickTiles } from '../../components/menu/MenuQuickTiles';
import { MenuFooter } from '../../components/menu/MenuFooter';
import { useManualAppUpdateCheck } from '../../hooks/useManualAppUpdateCheck';
import { TabAwareSnackbar } from '../../components/feedback/TabAwareSnackbar';
import { UserMenuRow } from '../../components/common/UserMenuRow';
import { UserMenuSection } from '../../components/common/UserMenuSection';
import { UserProfileHeaderCard } from '../../components/common/UserProfileHeaderCard';
import { MyRatingMenuRow } from '../../components/rating/MyRatingMenuRow';
import { TipsRemindersToggleRow } from '../../components/business/TipsRemindersToggleRow';
import { LogoutAccountSheet } from '../../components/auth/LogoutAccountSheet';

import { useLogoutAccountSheet } from '../../hooks/useLogoutAccountSheet';
import { normalizeBusinessFocus } from '../../types/businessFocus';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import type { BusinessAppNavScreen } from '../../navigation/types';
import { LocationPickerModal } from '../../components/business/locations/BusinessLocationSelector';
import { loadCachedBusinessLocations } from '../../utils/cachedBusinessLocations';
import type { BusinessLocation } from '../../types/business/locations';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { agentDisplayName, agentInitial } from '../../utils/agentProfileDisplay';

function BusinessMenuTabScreenBase() {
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
  const { isStripeRail } = useIsStripeRail();
  const { me } = useProfileMe();
  const { status: verificationStatus, refetch: refetchVerification } =
    useBusinessVerificationStatus();
  useFocusEffect(
    useCallback(() => {
      void refetchVerification();
    }, [refetchVerification])
  );
  const agreementSigned =
    verificationStatus?.contract?.complete === true ||
    verificationStatus?.steps?.agreement?.complete === true;
  const navigation = useNavigation<{
    getParent: () => { navigate: (name: BusinessAppNavScreen) => void } | undefined;
  }>();
  const rootNav = navigation.getParent();

  // Locations are loaded only when the merchant asks to choose one.
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [locationPickerLoading, setLocationPickerLoading] = useState(false);
  const [pickerLocations, setPickerLocations] = useState<BusinessLocation[]>(
    []
  );
  const settingsNav = navigation.getParent() as unknown as
    | {
        navigate: (
          name: 'BusinessLocationSettings',
          params: BusinessRootStackParamList['BusinessLocationSettings']
        ) => void;
      }
    | undefined;
  const openLocationSettings = async () => {
    if (locationPickerLoading) return;
    setLocationPickerLoading(true);
    try {
      const rows = await loadCachedBusinessLocations();
      if (rows.length > 1) {
        setPickerLocations(rows);
        setLocationPickerOpen(true);
      } else {
        settingsNav?.navigate(
          'BusinessLocationSettings',
          rows[0] ? { locationId: rows[0].id } : undefined
        );
      }
    } catch {
      settingsNav?.navigate('BusinessLocationSettings', undefined);
    } finally {
      setLocationPickerLoading(false);
    }
  };

  const { flags } = useClientFlags();
  const focus = normalizeBusinessFocus(me?.business?.main_interest);

  const logoutSheet = useLogoutAccountSheet();

  const goTo = useCallback(
    (screen: BusinessAppNavScreen) => {
      rootNav?.navigate(screen);
    },
    [rootNav]
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.pageBackground }]}
      edges={['top']}
    >
      <ScrollView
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
              onPress: () => goTo('BusinessAccounts'),
            },
            focus === 'rent_items'
              ? {
                  key: 'catalog',
                  icon: 'calendar-clock',
                  label: t('business.dashboard.rentalsTitle', 'Rentals'),
                  onPress: () => goTo('BusinessRentalsStudio'),
                }
              : {
                  key: 'catalog',
                  icon: 'package-variant',
                  label: t('menuTab.tiles.catalog', 'Catalog'),
                  onPress: () => goTo('BusinessItemsList'),
                },
            {
              key: 'todo',
              icon: 'clipboard-check-outline',
              label: t('business.todo.title', 'To-do'),
              onPress: () => goTo('BusinessTodo'),
            },
            {
              key: 'messages',
              icon: 'message-outline',
              label: t('menuTab.messages', 'Messages'),
              onPress: () => goTo('Messages'),
            },
          ]}
        />

        <MenuModeRow />

        {/* Rent focus has no Orders tab; Both has everything in its tabs. */}
        {focus !== 'both' ? (
          <UserMenuSection title={t('menuTab.sections.catalog', 'Catalog')}>
            {focus === 'rent_items' ? (
              <>
                <UserMenuRow
                  icon="clipboard-text-outline"
                  label={t('business.orders.title', 'Orders')}
                  subtitle={t('business.menu.ordersSubtitle', 'View and fulfill customer orders')}
                  onPress={() => goTo('BusinessOrdersList')}
                />
                <UserMenuRow
                  icon="package-variant"
                  label={t('business.dashboard.itemsTitle', 'Items')}
                  subtitle={t(
                    'business.menu.saleItemsSubtitle',
                    'Add and manage products for sale'
                  )}
                  onPress={() => goTo('BusinessItemsList')}
                />
              </>
            ) : (
              <UserMenuRow
                icon="calendar-clock"
                label={t('business.dashboard.rentalsTitle', 'Rentals')}
                subtitle={t(
                  'business.menu.rentalsSubtitle',
                  'Add and manage rental items and listings'
                )}
                onPress={() => goTo('BusinessRentalsStudio')}
              />
            )}
          </UserMenuSection>
        ) : null}

        <UserMenuSection title={t('business.menu.myStore', 'My store')}>
          <UserMenuRow
            icon="clipboard-check-outline"
            label={t('business.todo.title', 'To-do')}
            subtitle={t('business.menu.todoSubtitle', 'Setup, store readiness, and what needs you')}
            onPress={() => goTo('BusinessTodo')}
          />
          <UserMenuRow
            icon="map-marker-outline"
            label={t('business.menu.locations', 'Locations')}
            subtitle={t('business.menu.locationsSubtitle', 'Addresses, hours, and pickup')}
            onPress={() => goTo('BusinessLocationsList')}
          />
          <View testID="menu-location-settings">
            <UserMenuRow
              icon="store-cog-outline"
              label={t('locationPicker.settingsTitle', 'Location settings')}
              subtitle={t(
                'locationPicker.settingsSubtitle',
                'Hours, pricing, and details for each location'
              )}
              onPress={() => void openLocationSettings()}
            />
          </View>
          <UserMenuRow
            icon="airplane"
            label={t('exportOrders.manage.sellerTitle', 'Export orders')}
            subtitle={t('exportOrders.manage.menuSubtitle', 'Orders on your export products')}
            onPress={() => goTo('BusinessExportOrders')}
          />
          <UserMenuRow
            icon="account-multiple-outline"
            label={t('delegation.team.title', 'Team')}
            subtitle={t(
              'delegation.team.menuSubtitle',
              'Invite people to manage orders at a location'
            )}
            onPress={() => goTo('BusinessTeam')}
          />
          <UserMenuRow
            icon="hand-wave-outline"
            label={t('productInterest.businessTitle', 'Product interest')}
            subtitle={t(
              'productInterest.businessMenuSubtitle',
              'Leads from shoppers'
            )}
            onPress={() => goTo('BusinessProductInterest')}
          />
        </UserMenuSection>

        <UserMenuSection title={t('business.menu.grow', 'Grow')}>
          <UserMenuRow
            icon="chart-line"
            label={t('business.menu.insights', 'Insights')}
            subtitle={t('business.menu.insightsSubtitle', 'Views, visitors, and store reach')}
            onPress={() => goTo('BusinessInsights')}
          />
          <UserMenuRow
            icon="account-heart-outline"
            label={t('myReferrals.title', 'My referrals')}
            subtitle={t('myReferrals.menuSubtitle', 'Your code, referrals and bonuses')}
            onPress={() => goTo('BusinessReferredBusinesses')}
          />
          {flags.reels_enabled ? (
            <UserMenuRow
              icon="play-box-multiple-outline"
              label={t('business.tabs.reels', 'Reels')}
              subtitle={t('business.menu.reelsSubtitle', 'Watch the reels feed')}
              onPress={() => goTo('BusinessReelsFeed')}
            />
          ) : null}
          <UserMenuRow
            icon="playlist-play"
            label={t('business.reels.myReels', 'My reels')}
            subtitle={t('business.menu.myReelsSubtitle', 'Your reels and how they perform')}
            onPress={() => goTo('BusinessMyReels')}
          />
        </UserMenuSection>

        <UserMenuSection title={t('menuTab.walletSection', 'Wallet')}>
          <UserMenuRow
            icon="wallet-outline"
            label={t('menuTab.accountsTitle', 'My wallet')}
            subtitle={t(
              'menuTab.walletHubSubtitle',
              'Balance, store credits and cash advance'
            )}
            onPress={() => goTo('BusinessAccounts')}
          />
          <UserMenuRow
            icon="auto-fix"
            label={t('business.tokens.menuTitle', 'AI tokens')}
            subtitle={t('business.tokens.menuSubtitle', 'Buy credits for image cleanup')}
            onPress={() => goTo('BusinessAiTokens')}
          />
          {isStripeRail ? (
            <UserMenuRow
              icon="credit-card-outline"
              label={t('payments.menuTitle', 'Payments')}
              subtitle={t('payments.menuSubtitle', 'Configure Stripe payouts')}
              onPress={() => goTo('BusinessConfigurePayments')}
            />
          ) : (
            <UserMenuRow
              icon="cellphone-check"
              label={t('mobilePaymentPhone.menuTitle', 'Mobile money numbers')}
              subtitle={t(
                'mobilePaymentPhone.menuSubtitle',
                'Add, verify, and delete payout numbers'
              )}
              onPress={() => goTo('BusinessMobilePaymentPhones')}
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
          <TipsRemindersToggleRow />
          <UserMenuRow
            icon="file-document-outline"
            label={t('menuTab.documents', 'Documents')}
            onPress={() => goTo('Documents')}
          />
          <UserMenuRow
            icon="file-sign"
            label={t('business.setup.menuAgreement', 'Merchant agreement')}
            subtitle={
              agreementSigned
                ? t(
                    'business.setup.menuAgreementViewSubtitle',
                    'View your signed partnership agreement'
                  )
                : t(
                    'business.setup.menuAgreementSubtitle',
                    'View or sign your partnership agreement'
                  )
            }
            onPress={() => goTo('BusinessMerchantAgreement')}
          />
          <MyRatingMenuRow persona="business" onPress={() => goTo('MyRatings')} />
        </UserMenuSection>

        <UserMenuSection title={t('menuTab.sections.help', 'Help')}>
          <UserMenuRow
            icon="robot-outline"
            label={t('assistant.title', 'RendaSua Assistant')}
            subtitle={t(
              'assistant.businessMenuSubtitle',
              'Ask about your store — orders, catalog, and rentals.'
            )}
            onPress={() => goTo('AssistantChat')}
          />
          <UserMenuRow
            icon="ticket-outline"
            label={t('menuTab.support', 'Support')}
            onPress={() => goTo('SupportTickets')}
          />
          <UserMenuRow
            icon="help-circle-outline"
            label={t('menuTab.faq', 'FAQ')}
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
          onLogout={() => logoutSheet.open()}
        />
      </ScrollView>

      <TabAwareSnackbar visible={!!updateSnack} onDismiss={dismissUpdateSnack} duration={5000}>
        {updateSnack}
      </TabAwareSnackbar>

      <LocationPickerModal
        open={locationPickerOpen}
        locations={pickerLocations}
        onClose={() => setLocationPickerOpen(false)}
        onSelect={(id) => {
          setLocationPickerOpen(false);
          if (id)
            settingsNav?.navigate('BusinessLocationSettings', {
              locationId: id,
            });
        }}
      />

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

export default observer(BusinessMenuTabScreenBase);

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {},
});
