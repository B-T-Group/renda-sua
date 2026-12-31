import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from 'react-native-paper';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useProfileMe } from '../../hooks/useProfileMe';
import { useBusinessVerificationStatus } from '../../hooks/useBusinessVerificationStatus';
import Logo from '../../components/Logo';
import { PersonaQuickSwitch } from '../../components/persona/PersonaQuickSwitch';
import { MenuLanguageSwitcher } from '../../components/menu/MenuLanguageSwitcher';
import { UserMenuRow } from '../../components/common/UserMenuRow';
import { UserMenuSection } from '../../components/common/UserMenuSection';
import { UserProfileHeaderCard } from '../../components/common/UserProfileHeaderCard';
import { MyRatingMenuRow } from '../../components/rating/MyRatingMenuRow';
import { AccountSettingsSection } from '../../components/auth/AccountSettingsSection';
import { TipsRemindersToggleRow } from '../../components/business/TipsRemindersToggleRow';
import { LogoutAccountSheet } from '../../components/auth/LogoutAccountSheet';

import { useLogoutAccountSheet } from '../../hooks/useLogoutAccountSheet';
import { PERSONA_ACCENT } from '../../constants/personaTheme';
import { normalizeBusinessFocus } from '../../types/businessFocus';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import type { BusinessAppNavScreen } from '../../navigation/types';
import { MenuConnectedServer } from '../../components/common/MenuConnectedServer';
import { formatAppFooterLabel } from '../../utils/appVersion';
import { LocationPickerModal } from '../../components/business/locations/BusinessLocationSelector';
import { loadCachedBusinessLocations } from '../../utils/cachedBusinessLocations';
import type { BusinessLocation } from '../../types/business/locations';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { agentDisplayName, agentInitial } from '../../utils/agentProfileDisplay';

function BusinessMenuTabScreenBase() {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const { auth } = useStore();
  const tabScrollBottomPad = useMainTabContentBottomPadding(40);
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
        {/* Persona identity header */}
        <View style={styles.header}>
          <Logo />
          <Text
            style={[styles.personaLabel, { color: PERSONA_ACCENT.business ?? colors.primary.main }]}
          >
            {t('persona.businessTitle', 'Business')}
          </Text>
        </View>

        {auth.user ? (
          <UserProfileHeaderCard
            displayName={agentDisplayName(auth.user)}
            initials={agentInitial(auth.user)}
            photoUri={auth.displayProfilePhotoUri}
            contactText={auth.user.email || auth.user.phoneNumber}
            onPress={() => goTo('Profile')}
          />
        ) : null}

        <PersonaQuickSwitch />

        <UserMenuSection>
          <MenuLanguageSwitcher />
        </UserMenuSection>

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

        <UserMenuSection title={t('menuTab.sections.settings', 'Settings')}>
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
        </UserMenuSection>

        <UserMenuSection title={t('menuTab.sections.account', 'Account')}>
          <UserMenuRow
            icon="account-outline"
            label={t('menuTab.profile', 'Profile')}
            subtitle={t('menuTab.profileSubtitle', 'Personal info and addresses')}
            onPress={() => goTo('Profile')}
          />
          <MyRatingMenuRow persona="business" onPress={() => goTo('MyRatings')} />
          <UserMenuRow
            icon="robot-outline"
            label={t('assistant.title', 'RendaSua Assistant')}
            subtitle={t(
              'assistant.businessMenuSubtitle',
              'Ask about your store — orders, catalog, and rentals.'
            )}
            onPress={() => goTo('AssistantChat')}
          />
          <AccountSettingsSection />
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
          <UserMenuRow
            icon="file-document-outline"
            label={t('menuTab.documents', 'Documents')}
            onPress={() => goTo('Documents')}
          />
        </UserMenuSection>

        <UserMenuSection title={t('menuTab.walletSection', 'Wallet')}>
          <UserMenuRow
            icon="wallet-outline"
            label={t('menuTab.accountsTitle', 'My wallet')}
            subtitle={t('menuTab.accountsSubtitle', 'Top up and withdraw')}
            onPress={() => goTo('BusinessAccounts')}
          />
          <UserMenuRow
            icon="ticket-percent-outline"
            label={t('accounts.purchaseCredits.title', 'Store credits')}
            subtitle={t(
              'accounts.purchaseCredits.menuSubtitle',
              'Credits that apply at checkout'
            )}
            onPress={() => goTo('UserPurchaseCredits')}
          />
          <UserMenuRow
            icon="cash-fast"
            label={t('accounts.cashAdvance.title', 'Cash advance')}
            subtitle={t(
              'accounts.cashAdvance.menuSubtitle',
              'View limit and draw to wallet'
            )}
            onPress={() => goTo('UserPaymentPrograms')}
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

        <UserMenuSection title={t('menuTab.sections.support', 'Support')}>
          <UserMenuRow
            icon="message-outline"
            label={t('menuTab.messages', 'Messages')}
            onPress={() => goTo('Messages')}
          />
          <UserMenuRow
            icon="ticket-outline"
            label={t('menuTab.support', 'Support')}
            onPress={() => goTo('SupportTickets')}
          />
          <UserMenuRow
            icon="shield-lock-outline"
            label={t('nav.privacy', 'Privacy Policy')}
            onPress={() => goTo('Privacy')}
          />
          <UserMenuRow
            icon="help-circle-outline"
            label={t('menuTab.faq', 'FAQ')}
            onPress={() => goTo('FAQ')}
          />
        </UserMenuSection>

        {/* Logout */}
        <Pressable
          onPress={() => logoutSheet.open()}
          style={({ pressed }) => [
            styles.logoutBtn,
            {
              backgroundColor: colors.error.main + '0e',
              borderColor: colors.error.main + '40',
              ...swiftRadius.card,
              marginBottom: spacing.xl,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <MaterialCommunityIcons name="logout" size={20} color={colors.error.main} />
          <Text variant="bodyMedium" style={[styles.logoutLabel, { color: colors.error.main }]}>
            {t('auth.logout', 'Log out')}
          </Text>
        </Pressable>

        <Text
          style={[styles.footer, { color: colors.text.disabled }]}
        >
          {formatAppFooterLabel('Rendasua')}
        </Text>
        <MenuConnectedServer color={colors.text.disabled} />
      </ScrollView>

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
  header: { alignItems: 'center', marginBottom: 20 },
  personaLabel: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderWidth: 1,
    justifyContent: 'center',
  },
  logoutLabel: { fontWeight: '700' },
  footer: {
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 8,
    fontSize: 11,
    letterSpacing: 0.3,
  },
});
