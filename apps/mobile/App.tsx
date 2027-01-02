import './src/services/heycatch';
import './src/i18n';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { ApolloProvider } from '@apollo/client';
import { SystemBars } from 'react-native-edge-to-edge';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PaperProvider } from 'react-native-paper';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { observer } from 'mobx-react-lite';
import { StripeAppProvider } from './src/components/payments/StripeAppProvider';
import { ThemeProvider, useTheme } from './src/contexts/ThemeContext';
import { useBrandFonts } from './src/theme/useBrandFonts';
import { LaunchSplashOverlay } from './src/components/common/LaunchSplashOverlay';
import { LAUNCH_SPLASH_WATCHDOG_MS } from './src/utils/launchSplashTiming';
import { loadFirstLaunchWelcome } from './src/utils/firstLaunchWelcome';
import { useReducedMotion } from './src/theme/motionHooks';
import { ClientFlagsProvider } from './src/contexts/ClientFlagsContext';
import { RootStore, RootStoreProvider } from './src/stores/RootStore';
import { client } from './src/services/apolloClient';
import { useExpoUpdatesOnStartup } from './src/hooks/useExpoUpdatesOnStartup';
import { useStoreUpdateGate } from './src/hooks/useStoreUpdateGate';
import { AgentActiveDeliveryProvider } from './src/contexts/AgentActiveDeliveryContext';
import { AgentLocationProvider, useAgentLocation } from './src/contexts/AgentLocationContext';
import { AgentBackgroundLocationDisclosureDialog } from './src/components/agent/AgentBackgroundLocationDisclosureDialog';
import { PhoneNumberRequiredModal } from './src/components/auth/PhoneNumberRequiredModal';
import { PendingBusinessDraftModal } from './src/components/auth/PendingBusinessDraftModal';
import { useNotificationOpenedOrderNavigation } from './src/hooks/useNotificationOpenedOrderNavigation';
import { useNotificationOpenedThreadNavigation } from './src/hooks/useNotificationOpenedThreadNavigation';
import { useNotificationOpenedItemConversationNavigation } from './src/hooks/useNotificationOpenedItemConversationNavigation';
import { useNotificationOpenedRentalNavigation } from './src/hooks/useNotificationOpenedRentalNavigation';
import { useNotificationOpenedLocationTransferNavigation } from './src/hooks/useNotificationOpenedLocationTransferNavigation';
import { useNotificationOpenedAiImageCleanupNavigation } from './src/hooks/useNotificationOpenedAiImageCleanupNavigation';
import { useNotificationOpenedMerchantEngagementNavigation } from './src/hooks/useNotificationOpenedMerchantEngagementNavigation';
import { useNotificationOpenedBoostNavigation } from './src/hooks/useNotificationOpenedBoostNavigation';
import { useNotificationOpenedAiProposalNavigation } from './src/hooks/useNotificationOpenedAiProposalNavigation';
import { useNotificationOpenedIdDocumentNavigation } from './src/hooks/useNotificationOpenedIdDocumentNavigation';
import { useNotificationOpenedStockAvailabilityResultNavigation } from './src/hooks/useNotificationOpenedStockAvailabilityResultNavigation';
import { useNotificationOpenedAdminOrderNavigation } from './src/hooks/useNotificationOpenedAdminOrderNavigation';
import { useNotificationOpenedAdminExportOrderNavigation } from './src/hooks/useNotificationOpenedAdminExportOrderNavigation';
import { useNotificationOpenedWhatsAppInboxNavigation } from './src/hooks/useNotificationOpenedWhatsAppInboxNavigation';
import { useNotificationOpenedRestockAlertNavigation } from './src/hooks/useNotificationOpenedRestockAlertNavigation';
import { useNotificationOpenedRatingReceivedNavigation } from './src/hooks/useNotificationOpenedRatingReceivedNavigation';
import { useNotificationInterrupts } from './src/hooks/useNotificationInterrupts';
import { useAdminBroadcastNotifications } from './src/hooks/useAdminBroadcastNotifications';
import { useReferralRejectionNotifications } from './src/hooks/useReferralRejectionNotifications';
import { usePickupReminderNotifications } from './src/hooks/usePickupReminderNotifications';
import { useStorePickupReminderNotifications } from './src/hooks/useStorePickupReminderNotifications';
import { useAppDeepLinkNavigation } from './src/hooks/useAppDeepLinkNavigation';
import { useAuthForegroundRefresh } from './src/hooks/useAuthForegroundRefresh';
import usePushTokenRegistration from './src/hooks/usePushTokenRegistration';
import AppNavigator from './src/navigation/AppNavigator';
import { SocialSigningInOverlay } from './src/components/auth/SocialSigningInOverlay';
import MaintenanceScreen from './src/screens/shared/MaintenanceScreen';
import { MAINTENANCE_MODE } from './src/config/maintenance';
import { OrderOfferOverlay } from './src/components/orderOffer/OrderOfferOverlay';
import { PersonaSwitchOverlay } from './src/components/deliveryConfirm/PersonaSwitchOverlay';
import { useNotificationOpenedDeliveryConfirm } from './src/hooks/useNotificationOpenedDeliveryConfirm';
import { StockAvailabilityOverlay } from './src/components/stockAvailability/StockAvailabilityOverlay';
import { OrderReadyReminderOverlay } from './src/components/business/OrderReadyReminderOverlay';
import { AdminBroadcastOverlay } from './src/components/admin/AdminBroadcastOverlay';
import { StoreUpdateModal } from './src/components/common/StoreUpdateModal';
import { ReferralRejectionOverlay } from './src/components/agent/ReferralRejectionOverlay';
import { PickupReminderOverlay } from './src/components/agent/PickupReminderOverlay';
import { StorePickupReminderOverlay } from './src/components/client/StorePickupReminderOverlay';
import { rootNavigationRef } from './src/navigation/rootNavigationRef';
import { initializeFacebookSdk } from './src/utils/safeFacebookSdk';
import { usePostHogIdentity } from './src/hooks/usePostHogIdentity';
import { capturePostHogScreen } from './src/services/posthog';
import { HeyCatchProvider } from '@heycatch/sdk';
import {
  captureHeyCatchScreen,
  isHeyCatchEnabled,
} from './src/services/heycatch';

const rootStore = new RootStore();

function LoadingScreen() {
  const { colors } = useTheme();
  return (
    <View style={[styles.loading, { backgroundColor: colors.pageBackground }]}>
      <ActivityIndicator size="large" color={colors.primary.main} />
    </View>
  );
}

function currentPostHogScreen(): string | undefined {
  const route: unknown = rootNavigationRef.getCurrentRoute();
  if (route && typeof route === 'object' && 'name' in route && typeof route.name === 'string') {
    return route.name;
  }
  return undefined;
}

function AppContentBase({ onLaunchReady }: { onLaunchReady: () => void }) {
  const [hydrated, setHydrated] = useState(false);
  const [navReady, setNavReady] = useState(false);
  const { navigationTheme } = useTheme();
  const storeUpdate = useStoreUpdateGate();

  usePostHogIdentity(rootStore, hydrated);
  useExpoUpdatesOnStartup();
  useAuthForegroundRefresh();
  usePushTokenRegistration();
  useNotificationOpenedOrderNavigation(navReady);
  useNotificationOpenedRatingReceivedNavigation(navReady);
  useNotificationOpenedDeliveryConfirm(navReady);
  useNotificationOpenedRentalNavigation(navReady);
  useNotificationOpenedLocationTransferNavigation(navReady);
  useNotificationOpenedAiImageCleanupNavigation(navReady);
  useNotificationOpenedMerchantEngagementNavigation(navReady);
  useNotificationOpenedBoostNavigation(navReady);
  useNotificationOpenedAiProposalNavigation(navReady);
  useNotificationOpenedIdDocumentNavigation(navReady);
  useNotificationOpenedStockAvailabilityResultNavigation(navReady);
  useNotificationOpenedThreadNavigation(navReady);
  useNotificationOpenedItemConversationNavigation(navReady);
  useNotificationOpenedAdminOrderNavigation(navReady);
  useNotificationOpenedAdminExportOrderNavigation(navReady);
  useNotificationOpenedWhatsAppInboxNavigation(navReady);
  useNotificationOpenedRestockAlertNavigation(navReady);
  useNotificationInterrupts(navReady);
  useAdminBroadcastNotifications(navReady);
  useReferralRejectionNotifications(navReady);
  usePickupReminderNotifications(navReady);
  useStorePickupReminderNotifications(navReady);
  useAppDeepLinkNavigation(navReady);

  useEffect(() => {
    // Meta SDK (AEM). No-op when the native module is absent (older binaries, Expo Go, web).
    initializeFacebookSdk();
  }, []);

  useEffect(() => {
    if (MAINTENANCE_MODE) return;
    rootStore.hydrate().then(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (MAINTENANCE_MODE || navReady) onLaunchReady();
  }, [navReady, onLaunchReady]);

  if (MAINTENANCE_MODE) {
    return (
      <SafeAreaProvider>
        <MaintenanceScreen />
      </SafeAreaProvider>
    );
  }

  if (!hydrated) return <LoadingScreen />;

  // ClientFlags + Stripe must mount *after* env hydrate so DEVELOPMENT does not
  // briefly call prod.api (getEnv() defaults to prod until AsyncStorage loads).
  return (
    <ClientFlagsProvider>
      <StripeAppProvider>
        <AgentActiveDeliveryProvider>
          <AgentLocationProvider>
            <AgentLocationDialogs />
            <SafeAreaProvider>
              <NavigationContainer
                ref={rootNavigationRef}
                theme={navigationTheme}
                onReady={() => {
                  setNavReady(true);
                  capturePostHogScreen(currentPostHogScreen());
                  captureHeyCatchScreen(currentPostHogScreen());
                }}
                onStateChange={() => {
                  capturePostHogScreen(currentPostHogScreen());
                  captureHeyCatchScreen(currentPostHogScreen());
                }}
              >
                <AppNavigator />
              </NavigationContainer>
              <OrderOfferOverlay />
              <StockAvailabilityOverlay />
              <OrderReadyReminderOverlay />
              <AdminBroadcastOverlay />
              <StoreUpdateModal
                visible={storeUpdate.visible}
                mode={storeUpdate.mode}
                onDismiss={() => void storeUpdate.dismiss()}
              />
              <ReferralRejectionOverlay />
              <PickupReminderOverlay />
              <StorePickupReminderOverlay />
              <PersonaSwitchOverlay />
              <SocialSigningInOverlay root />
            </SafeAreaProvider>
          </AgentLocationProvider>
        </AgentActiveDeliveryProvider>
      </StripeAppProvider>
    </ClientFlagsProvider>
  );
}

function AgentLocationDialogs() {
  const {
    disclosureVisible,
    disclosurePermissionLoading,
    onDisclosureContinue,
  } = useAgentLocation();
  return (
    <>
                <PhoneNumberRequiredModal />
                <PendingBusinessDraftModal />
                <AgentBackgroundLocationDisclosureDialog
      visible={disclosureVisible}
      permissionLoading={disclosurePermissionLoading}
      onContinue={onDisclosureContinue}
    />
              </>
  );
}

const AppContent = observer(AppContentBase);

function ThemedProviders({ children }: { children: React.ReactNode }) {
  const { paperTheme, isDark } = useTheme();
  useReducedMotion();
  // Paper portals render beside PaperProvider's children. The sheet provider
  // has to wrap Paper so those portals still see BottomSheetModal context.
  return (
    <BottomSheetModalProvider>
      <PaperProvider theme={paperTheme}>
        {children}
        <SystemBars style={isDark ? 'light' : 'dark'} />
      </PaperProvider>
    </BottomSheetModalProvider>
  );
}

export default function App() {
  const fontsReady = useBrandFonts();
  const [launchReady, setLaunchReady] = useState(false);
  const [startupTimedOut, setStartupTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStartupTimedOut(true), LAUNCH_SPLASH_WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, []);
  const onLaunchReady = useCallback(() => setLaunchReady(true), []);
  useEffect(() => {
    void loadFirstLaunchWelcome();
  }, []);
  const content = (
      <RootStoreProvider store={rootStore}>
        <ThemeProvider>
          <ApolloProvider client={client}>
            <ThemedProviders>
              <AppContent onLaunchReady={onLaunchReady} />
            </ThemedProviders>
          </ApolloProvider>
        </ThemeProvider>
      </RootStoreProvider>
  );
  return (
    <GestureHandlerRootView style={styles.root}>
      {/* If fonts hang, start the app with system fonts when the watchdog expires. */}
      {!fontsReady && !startupTimedOut ? null : isHeyCatchEnabled() ? (
        // React Navigation reports screen changes above; capture taps only here.
        <HeyCatchProvider trackScreens={false}>{content}</HeyCatchProvider>
      ) : (
        content
      )}
      <LaunchSplashOverlay
        ready={fontsReady && launchReady}
        signedIn={launchReady && rootStore.auth.isAuthenticated}
      />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});


