import BusinessOnboardingPage from '../components/pages/BusinessOnboardingPage';
import RestaurantPromptHost from '../components/business/restaurant-prompt/RestaurantPromptHost';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { AssistantChatProvider } from '../contexts/AssistantChatContext';
import { Box, Container, useMediaQuery, useTheme } from '@mui/material';
import { Suspense, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import * as LazyPages from './lazy-routes';
import { isStorePosterRoute } from '../utils/storeQr';
import ProtectedRoute from '../components/auth/ProtectedRoute';
import ItemEditRedirect from '../components/routing/ItemEditRedirect';
import { AddPhoneBanner } from '../components/auth/AddPhoneBanner';
import { DeferredFloatingWhatsApp } from '../components/common/DeferredFloatingWhatsApp';
import { DeferredAssistantLauncher } from '../components/assistant/DeferredAssistantLauncher';
import { assistantScreenName } from '../components/assistant/assistantLauncherRoutes';
import { useAssistantEntryGate } from '../components/assistant/useAssistantEntryGate';
import { AgentContractProvider } from '../contexts/AgentContractContext';
import { AgentContractLock } from '../components/agent/AgentContractLock';
import AgentOnboardingModal from '../components/dialogs/AgentOnboardingModal';
import AgentLocationDisclosureModal from '../components/dialogs/AgentLocationDisclosureModal';
import AgentBottomNav from '../components/layout/AgentBottomNav';
import ClientBottomNav from '../components/layout/ClientBottomNav';
import Footer from '../components/layout/Footer';
import GuestBottomNav from '../components/layout/GuestBottomNav';
import Header from '../components/layout/Header';
import { useAgentEarnFlowCovering } from '../utils/agentEarnFlowChrome';
import AppRedirect from '../components/pages/AppRedirect';
import { SocialAuthResultPage } from '../components/pages/SocialAuthResultPage';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { useAgentOnboarding } from '../hooks/useAgentOnboarding';

import LoadingPage from '../components/common/LoadingPage';
import StickyDownloadBar from '../components/common/StickyDownloadBar';
import StorePickupReminderOverlay from '../components/orders/StorePickupReminderOverlay';
import OrderReadyReminderOverlay from '../components/orders/OrderReadyReminderOverlay';
import RoleIntroGate from '../components/roleIntro/RoleIntroGate';
import SmartBatchOrders from '../components/routing/SmartBatchOrders';
import SmartDashboard from '../components/routing/SmartDashboard';
import RememberBrowseLane from '../components/routing/RememberBrowseLane';
import SmartHome from '../components/routing/SmartHome';
import { getSiteHostRole } from '../utils/siteHosts';
import CrossHostRedirect from '../components/routing/CrossHostRedirect';
import SmartOrders from '../components/routing/SmartOrders';
import { useAgentLocationTracker } from '../hooks/useAgentLocationTracker';
import { useAgentLocationConsent } from '../hooks/useAgentLocationConsent';
import { useAuthFlow } from '../hooks/useAuthFlow';
import { useDetectedCountry } from '../hooks/useDetectedCountry';
import { useFlushPendingLike } from '../hooks/useFlushPendingLike';
import { BusinessOrdersLiveProvider } from '../hooks/useBusinessOrdersLive';
import { IncomingOrderInterruptProvider } from '../hooks/useIncomingOrderInterrupt';
import { StorePickupReminderProvider } from '../hooks/useStorePickupReminder';
import { OrderReadyReminderProvider } from '../hooks/useOrderReadyReminder';
import { useMetaPixelAdvancedMatching } from '../hooks/useMetaPixelAdvancedMatching';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { usePushSubscription } from '../hooks/usePushSubscription';
import { useMatchDelegationLocation } from '../hooks/useMatchDelegationLocation';
import { ADMIN_HOME_PATH } from '../utils/adminPaths';

function RouteSuspenseFallback() {
  const { t } = useTranslation();
  return (
    <LoadingPage
      message={t('common.loadingRoute', 'Loading')}
      subtitle={t('common.loadingRouteSubtitle', 'Please wait')}
      showProgress={true}
    />
  );
}

function App() {
  const { isLoading } = useSessionAuth();
  const { isAuthenticated, isCheckingProfile } = useAuthFlow();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    userType,
    profile,
    refetch,
    needsPersonaSelection,
    isProfileComplete,
    loading: profileLoading,
  } = useUserProfileContext();
  useMetaPixelAdvancedMatching();
  useFlushPendingLike();
  useMatchDelegationLocation();
  const { completeOnboarding, loading: onboardingLoading } = useAgentOnboarding();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  // “Swipe down to refresh” on touch devices (best-effort; especially useful in installed PWAs)
  usePullToRefresh({ enabled: isMobile, thresholdPx: 90 });

  // Check if agent needs to complete onboarding (global check)
  const agentNeedsOnboarding = useMemo((): boolean => {
    return Boolean(
      isAuthenticated &&
      userType === 'agent' &&
      profile?.agent &&
      profile.agent.onboarding_complete === false
    );
  }, [isAuthenticated, userType, profile]);

  // Handler for completing onboarding
  const handleOnboardingComplete = useCallback(async () => {
    const success = await completeOnboarding();
    if (success) {
      // Refetch profile to update onboarding_complete status
      await refetch();
    }
  }, [completeOnboarding, refetch]);

  const hostRole = getSiteHostRole();
  // Marketing host: always the guest homepage chrome, the session is not read.
  const isHomePage =
    location.pathname === '/' && (hostRole === 'marketing' || !isAuthenticated);
  const isSignupPage = location.pathname === '/signup' || location.pathname === '/onboarding/business';
  // Standalone print page: no site chrome, so nothing covers the poster or its QR.
  const isStorePosterPage = isStorePosterRoute(location.pathname);

  // Determine which bottom nav should be visible (only one at a time)
  const earnFlowCovering = useAgentEarnFlowCovering();
  const showAgentBottomNav = hostRole !== 'marketing' && userType === 'agent' && isMobile && !earnFlowCovering && !isStorePosterPage;
  const showClientBottomNav = hostRole !== 'marketing' && userType === 'client' && isMobile && !isStorePosterPage;
  // Suppress guest bottom nav on homepage (it competes with the scroll story) and on /signup
  // (the chooser already has a log-in link; an 80px nav would push the four goals off a small phone).
  const showGuestBottomNav = (hostRole === 'marketing' || !isAuthenticated) && isMobile && !isHomePage && !isSignupPage && !isStorePosterPage;
  const hasMobileBottomNav =
    showAgentBottomNav || showClientBottomNav || showGuestBottomNav;
  const whatsappBottomOffset = hasMobileBottomNav ? 92 : 24;
  // GuestBottomNav also renders on the guest home page (unlike `showGuestBottomNav`), so the
  // launcher clears it there too; WhatsApp keeps its existing offset.
  const assistantLauncherBottomOffset =
    hasMobileBottomNav || (!isAuthenticated && isMobile) ? 92 : 24;
  const isItemDetailPage = /^\/items\/[^/]+\/?$/.test(location.pathname);
  const isPlaceOrderFlowPage = /^\/items\/[^/]+\/place_order(?:\/anon-address)?\/?$/.test(
    location.pathname
  );
  // The assistant chat has its own WhatsApp handoff, and the bubble would cover its send button.
  const isAssistantPage = location.pathname === '/assistant';
  // Assistant launcher (#451 PR-6, behind `assistant_launcher_v1`, client and guest only).
  // D2: for them the orb replaces the WhatsApp bubble on orb routes.
  const assistantEntry = useAssistantEntryGate({
    isAuthenticated,
    userType,
    personaLoading: profileLoading,
    pathname: location.pathname,
    isMobile,
  });
  const shouldHideWhatsappWidget =
    isStorePosterPage ||
    isAssistantPage ||
    isSignupPage ||
    (isMobile && (isItemDetailPage || isPlaceOrderFlowPage)) ||
    assistantEntry.whatsappYieldsToOrb;
  const isBusinessItemsCatalog = location.pathname.startsWith('/business/items');

  const {
    consent: webLocationConsent,
    showDisclosure: showLocationDisclosure,
    setConsent: setWebLocationConsent,
    saving: webLocationConsentSaving,
  } = useAgentLocationConsent();

  useAgentLocationTracker({
    enabled: userType === 'agent' && webLocationConsent === 'accepted',
  });

  // Sync push subscription to backend once when user is logged in (prompts for permission once if needed)
  const { syncWhenGranted } = usePushSubscription();
  useEffect(() => {
    if (!isAuthenticated) return;
    const t = setTimeout(() => syncWhenGranted(), 800);
    return () => clearTimeout(t);
  }, [isAuthenticated, syncWhenGranted]);

  // Detect and store country for anonymous users (for inventory-items country_code)
  useDetectedCountry();

  useEffect(() => {
    if (!isAuthenticated || profileLoading || isLoading) return;
    if (!isProfileComplete || !needsPersonaSelection) return;
    const path = location.pathname;
    if (path === '/select-persona' || path.startsWith('/select-persona/')) {
      return;
    }
    if (path === '/complete-profile' || path.startsWith('/complete-profile/')) {
      return;
    }
    if (path.startsWith('/invite/') || path.startsWith('/delegate/')) {
      return;
    }
    if (path.startsWith('/auth/')) {
      return;
    }
    if (hostRole === 'marketing') {
      return;
    }
    navigate('/select-persona', { replace: true });
  }, [
    isAuthenticated,
    profileLoading,
    isLoading,
    isProfileComplete,
    needsPersonaSelection,
    location.pathname,
    location.search,
    navigate,
  ]);

  // Only show loading for auth flow when on /app route
  const shouldShowLoading = useMemo(() => {
    if (location.pathname === '/app') {
      return isLoading || isCheckingProfile;
    }
    return isLoading;
  }, [isLoading, isCheckingProfile, location.pathname]);

  // Show loading page while Auth0 is loading or checking profile
  if (shouldShowLoading) {
    return (
      <LoadingPage
        message={isCheckingProfile ? 'Checking Profile' : 'Loading Rendasua'}
        subtitle={
          isCheckingProfile
            ? 'Verifying your account information'
            : 'Please wait while we authenticate your session'
        }
        showProgress={true}
      />
    );
  }

  return (
    <AssistantChatProvider>
    <BusinessOrdersLiveProvider>
    <IncomingOrderInterruptProvider>
      <StorePickupReminderProvider>
      <OrderReadyReminderProvider>
      <AgentContractProvider>
      <RestaurantPromptHost />
      <Box
        sx={{
          minHeight: '100vh',
          bgcolor: 'background.default',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {earnFlowCovering || isStorePosterPage ? null : <Header assistantEntry={assistantEntry.headerEntry} />}
        {isStorePosterPage ? null : <AddPhoneBanner />}

        <Box
          sx={{
            flex: 1,
            py: isHomePage || isAssistantPage || isSignupPage || isStorePosterPage ? 0 : (isBusinessItemsCatalog ? { xs: 1, sm: 1.5 } : 4),
            // The assistant is a full-height column that reserves the bottom nav itself.
            paddingBottom: isAssistantPage
              ? 0
              : showAgentBottomNav || showClientBottomNav || showGuestBottomNav
                ? { xs: '80px', md: isBusinessItemsCatalog ? 1.5 : 4 }
                : isHomePage || isSignupPage || isStorePosterPage
                  ? 0
                  : isBusinessItemsCatalog
                    ? { xs: 1, sm: 1.5 }
                    : 4,
          }}
        >
          <Container
            maxWidth={isHomePage ? false : 'xl'}
            disableGutters={isHomePage}
            sx={{
              px: isHomePage
                ? 0
                : location.pathname === '/items' ||
                  location.pathname.startsWith('/items/') ||
                  isBusinessItemsCatalog
                  ? { xs: 0.5, sm: 1 }
                  : { xs: 1.5, sm: 2, md: 3 },
            }}
          >
            <Suspense fallback={<RouteSuspenseFallback />}>
              <AgentContractLock>
              <RememberBrowseLane />
              <CrossHostRedirect />
              <Routes>
            <Route path="/" element={<SmartHome />} />
            {/* Legacy marketing page — redirect to homepage */}
            <Route path="/who-we-are" element={<Navigate to="/" replace />} />
            <Route path="/for-business" element={<LazyPages.ForBusinessPage />} />
            <Route path="/pricing" element={<LazyPages.PricingPage />} />
            <Route path="/vs/facebook-marketplace" element={<LazyPages.ComparisonPage variant="facebook-marketplace" />} />
            <Route path="/vs/coinafrique" element={<LazyPages.ComparisonPage variant="coinafrique" />} />
            <Route path="/vs/rent-vs-buy" element={<LazyPages.ComparisonPage variant="rent-vs-buy" />} />
            <Route path="/become-a-delivery-agent" element={<LazyPages.AgentLandingPage />} />
            <Route
              path="/auth/login"
              element={<Navigate to="/" replace />}
            />
            <Route path="/auth/otp" element={<LazyPages.OtpAuthPage />} />
            <Route path="/auth/social-result" element={<SocialAuthResultPage />} />
            <Route path="/signup" element={<LazyPages.SignupPage />} />
            <Route
              path="/onboarding/business"
              element={
                <ProtectedRoute>
                  <BusinessOnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/invite/:token"
              element={<LazyPages.InviteAcceptPage />}
            />

            {/* Public routes */}
            <Route
              path="/rentals/requests"
              element={
                <ProtectedRoute>
                  <LazyPages.ClientRentalRequestsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/product-interest"
              element={
                <ProtectedRoute>
                  <LazyPages.ClientProductInterestPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/export-orders"
              element={
                <ProtectedRoute>
                  <LazyPages.ClientExportOrdersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/export-orders/:id"
              element={
                <ProtectedRoute>
                  <LazyPages.ClientExportOrderDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rentals/request-submitted"
              element={
                <ProtectedRoute>
                  <LazyPages.RentalRequestSubmittedPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rentals/bookings/:bookingId/reserved"
              element={
                <ProtectedRoute>
                  <LazyPages.RentalReservedPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rentals/bookings/:bookingId"
              element={
                <ProtectedRoute>
                  <LazyPages.RentalBookingDetailPage />
                </ProtectedRoute>
              }
            />
            <Route path="/rentals" element={<LazyPages.RentalsPage />} />
            <Route
              path="/rentals/:listingId"
              element={<LazyPages.RentalListingDetailPage />}
            />
            <Route path="/items" element={<LazyPages.ItemsPage />} />
            <Route path="/foods" element={<LazyPages.FoodsPage />} />
            <Route
              path="/likes"
              element={
                <ProtectedRoute>
                  <LazyPages.LikesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/following"
              element={
                <ProtectedRoute>
                  <LazyPages.FollowingPage />
                </ProtectedRoute>
              }
            />
            <Route path="/stores" element={<LazyPages.StoresIndexPage />} />
            <Route path="/store/:businessId" element={<LazyPages.StoreOrRestaurantPage />} />
            {/* Printable store QR poster; outside /store/* so app links never catch it. */}
            <Route path="/store-poster/:locationId" element={<LazyPages.StorePosterPage />} />
            <Route path="/categories" element={<LazyPages.CategoriesBrowsePage />} />
            <Route path="/collections" element={<LazyPages.CollectionsIndexPage />} />
            <Route path="/collections/:slug" element={<LazyPages.CollectionLandingPage />} />
            <Route path="/exports" element={<LazyPages.ExportsPage />} />
            <Route path="/exports/sellers" element={<LazyPages.ExportSellersPage />} />
            <Route path="/exports/sellers/:locationId" element={<LazyPages.ExportSellerPage />} />
            <Route
              path="/exports/:countryCode/sellers"
              element={<LazyPages.ExportSellersPage />}
            />
            <Route
              path="/exports/:countryCode/sellers/:locationId"
              element={<LazyPages.ExportSellerPage />}
            />
            <Route
              path="/exports/:countryCode"
              element={<LazyPages.ExportsFromCountryPage />}
            />
            <Route path="/deals" element={<LazyPages.DealsPage />} />
            <Route path="/assistant" element={<LazyPages.AssistantPage />} />
            <Route path="/support" element={<LazyPages.SupportPage />} />
            <Route path="/contact" element={<LazyPages.SupportPage />} />
            <Route path="/about" element={<LazyPages.AboutUsPage />} />
            <Route path="/blog" element={<LazyPages.BlogIndexPage />} />
            <Route path="/blog/:slug" element={<LazyPages.BlogArticlePage />} />
            <Route
              path="/privacy"
              element={<LazyPages.PrivacyPolicyPage />}
            />
            <Route
              path="/terms"
              element={<LazyPages.TermsOfServicePage />}
            />

            {/* Cart route */}
            <Route
              path="/cart"
              element={
                <ProtectedRoute>
                  <LazyPages.CartPage />
                </ProtectedRoute>
              }
            />

            {/* Checkout route */}
            <Route
              path="/checkout"
              element={
                <ProtectedRoute>
                  <LazyPages.CheckoutPage />
                </ProtectedRoute>
              }
            />

            {/* Stripe hosted-checkout return route */}
            <Route
              path="/payment/return"
              element={
                <ProtectedRoute>
                  <LazyPages.StripeReturnPage />
                </ProtectedRoute>
              }
            />

            {/* Stripe hosted-checkout success route */}
            <Route
              path="/payment/success"
              element={
                <ProtectedRoute>
                  <LazyPages.StripePaymentSuccessPage />
                </ProtectedRoute>
              }
            />

            {/* Stripe Connect onboarding return/refresh (public: also used by the
                mobile in-app browser, which deep-links back via ?app=mobile) */}
            <Route
              path="/connect/onboarding/return"
              element={<LazyPages.ConnectOnboardingReturnPage />}
            />
            <Route
              path="/connect/onboarding/refresh"
              element={<LazyPages.ConnectOnboardingReturnPage variant="refresh" />}
            />

            {/* Place Order route */}
            <Route
              path="/items/:id/place_order"
              element={
                <ProtectedRoute>
                  <LazyPages.PlaceOrderPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/items/:id/place_order/anon-address"
              element={
                <ProtectedRoute>
                  <LazyPages.AnonAddressPage />
                </ProtectedRoute>
              }
            />

            {/* Share / OG landing path on web origin (proxy to API in production) */}
            <Route
              path="/items/:id/seo"
              element={<LazyPages.ItemSeoShareRedirectPage />}
            />

            {/* Item detail (public) */}
            <Route path="/items/:id" element={<LazyPages.ItemDetailPage />} />

            {/* Order Confirmation route */}
            <Route
              path="/orders/confirmation"
              element={
                <ProtectedRoute>
                  <LazyPages.OrderConfirmationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders/awaiting-payment"
              element={
                <ProtectedRoute>
                  <LazyPages.MobileMoneyAwaitingPaymentPage />
                </ProtectedRoute>
              }
            />

            {/* App route - redirects to appropriate dashboard based on auth flow */}
            <Route
              path="/app"
              element={
                <ProtectedRoute>
                  <AppRedirect />
                </ProtectedRoute>
              }
            />
            {/* Universal / deep-link landing (public) */}
            <Route
              path="/app/*"
              element={<LazyPages.AppDeepLinkPage />}
            />
            <Route
              path="/settings/notifications"
              element={
                <ProtectedRoute>
                  <LazyPages.NotificationPreferencesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/kitchen"
              element={
                <ProtectedRoute>
                  <LazyPages.KitchenModePage />
                </ProtectedRoute>
              }
            />

            {/* Legacy business dashboard links from earlier signups and referrals */}
            <Route
              path="/business/dashboard"
              element={
                <ProtectedRoute>
                  <Navigate to="/app" replace />
                </ProtectedRoute>
              }
            />

            {/* Smart dashboard route */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <SmartDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              element={
                <ProtectedRoute>
                  <LazyPages.AdminToolsLayout />
                </ProtectedRoute>
              }
            >
              <Route
                path="/business/dashboard/admin"
                element={<LazyPages.BusinessDashboardAdminPage />}
              />
              <Route
                path="/admin/agents"
                element={<LazyPages.AdminManageAgents />}
              />
              <Route
                path="/admin/clients"
                element={<LazyPages.AdminManageClients />}
              />
              <Route
                path="/admin/businesses"
                element={<LazyPages.AdminManageBusinesses />}
              />
              <Route
                path="/admin/country-admins"
                element={<LazyPages.AdminCountryAdminsPage />}
              />
              <Route
                path="/admin/business-reliability"
                element={<LazyPages.AdminBusinessReliabilityPage />}
              />
              <Route
                path="/admin/boosts"
                element={<LazyPages.AdminBoostsReviewPage />}
              />
              <Route
                path="/admin/pickup-ops"
                element={<LazyPages.AdminPickupOpsPage />}
              />
              <Route
                path="/admin/orders"
                element={<LazyPages.AdminOrdersPage />}
              />
              <Route
                path="/admin/orders/:orderId"
                element={<LazyPages.AdminOrderDetailPage />}
              />
              <Route
                path="/admin/export-orders"
                element={<LazyPages.AdminExportOrdersPage />}
              />
              <Route
                path="/admin/export-orders/:id"
                element={<LazyPages.AdminExportOrderDetailPage />}
              />
              <Route
                path="/admin/location-transfers"
                element={<LazyPages.AdminLocationTransfersPage />}
              />
              <Route
                path="/admin/rental-listings/moderation"
                element={<LazyPages.AdminRentalListingsModerationPage />}
              />
              <Route
                path="/admin/rental-listings/ai-reviews"
                element={<LazyPages.AdminRentalAiReviewsPage />}
              />
              <Route
                path="/admin/items/moderation"
                element={<LazyPages.AdminItemsModerationPage />}
              />
              <Route
                path="/admin/content-reports"
                element={<LazyPages.AdminContentReportsPage />}
              />
              <Route
                path="/admin/reels/moderation"
                element={<LazyPages.AdminReelsModerationPage />}
              />
              <Route
                path="/admin/reels/ai-reviews"
                element={<LazyPages.AdminReelAiReviewsPage />}
              />
              <Route
                path="/admin/items/ai-reviews"
                element={<LazyPages.AdminItemAiReviewsPage />}
              />
              <Route
                path="/admin/item-appeals"
                element={<LazyPages.AdminItemAppealsPage />}
              />
              <Route
                path="/admin/item-appeals/:appealId"
                element={<LazyPages.AdminItemAppealDetailPage />}
              />
              <Route
                path="/admin/rental-inspections"
                element={<LazyPages.AdminInspectionDisputesPage />}
              />
              <Route
                path="/admin/rentals/declines"
                element={<LazyPages.AdminConditionDeclinesPage />}
              />
              <Route
                path="/admin/rental-inspections/:bookingId"
                element={<LazyPages.AdminInspectionCasePage />}
              />
              <Route
                path="/admin/configurations"
                element={<LazyPages.AdminConfigurationPage />}
              />
              <Route
                path="/admin/application-setup"
                element={<LazyPages.ApplicationSetupPage />}
              />
              <Route
                path="/admin/country-onboarding"
                element={<LazyPages.CountryOnboardingPage />}
              />
              <Route
                path="/admin/commission-accounts"
                element={<LazyPages.AdminCommissionAccounts />}
              />
              <Route
                path="/admin/pending-mobile-payments"
                element={<LazyPages.AdminPendingMobilePaymentsPage />}
              />
              <Route
                path="/admin/account-recharge"
                element={<LazyPages.AdminAccountRechargePage />}
              />
              <Route
                path="/admin/payment-programs/:section?"
                element={<LazyPages.AdminPaymentProgramsPage />}
              />
              <Route
                path="/admin/delivery-disputes"
                element={<LazyPages.AdminDeliveryDisputesPage />}
              />
              <Route
                path="/admin/cash-delivery"
                element={<LazyPages.AdminCashDeliveryPage />}
              />
              <Route
                path="/admin/withdrawal-requests"
                element={<LazyPages.AdminWithdrawalRequestsPage />}
              />
              <Route
                path="/admin/cash-reimbursements"
                element={<LazyPages.AdminCashReimbursementsPage />}
              />
              <Route
                path="/admin/refunds"
                element={<LazyPages.AdminRefundsPage />}
              />
              <Route
                path="/admin/site-events"
                element={<LazyPages.AdminSiteEventsPage />}
              />
              <Route
                path="/admin/broadcasts"
                element={<LazyPages.AdminBroadcastsPage />}
              />
              <Route
                path="/admin/performance"
                element={<LazyPages.AdminPerformancePage />}
              />
              <Route
                path="/admin/map"
                element={<LazyPages.AdminMapPage />}
              />
              <Route
                path="/admin/follow-ups"
                element={<LazyPages.AdminCreditsPage />}
              />
              <Route
                path="/admin/credits"
                element={<Navigate to="/admin/follow-ups" replace />}
              />
              <Route
                path="/content-management/brands"
                element={<LazyPages.BrandsManagementPage />}
              />
              <Route
                path="/content-management/categories"
                element={<LazyPages.CategoriesManagementPage />}
              />
              <Route
                path="/admin/:userType/:userId/documents"
                element={<LazyPages.AdminUserDocumentsPage />}
              />
              <Route
                path="/admin/:userType/:userId/messages"
                element={<LazyPages.AdminUserMessagesPage />}
              />
              {/* /admin, /admin/ and unknown /admin/* stay behind ProtectedRoute (signed-out
                  users get the admin sign-in path) instead of falling through to the public
                  catch-all; signed-in users land on the admin hub. */}
              <Route
                path="/admin"
                element={<Navigate to={ADMIN_HOME_PATH} replace />}
              />
              <Route
                path="/admin/*"
                element={<Navigate to={ADMIN_HOME_PATH} replace />}
              />
            </Route>
            <Route
              path="/accounts"
              element={
                <ProtectedRoute>
                  <LazyPages.WalletHubPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accounts/cash-advance"
              element={
                <ProtectedRoute>
                  <LazyPages.CashAdvancePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accounts/credits"
              element={
                <ProtectedRoute>
                  <LazyPages.PurchaseCreditsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accounts/schedules"
              element={
                <ProtectedRoute>
                  <LazyPages.PaymentSchedulesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/accounts/schedules/:assignmentId"
              element={
                <ProtectedRoute>
                  <LazyPages.PaymentScheduleDetailPage />
                </ProtectedRoute>
              }
            />

            {/* Profile management routes */}
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <LazyPages.Profile />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile/recipients"
              element={
                <ProtectedRoute>
                  <LazyPages.SavedRecipientsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile/delete-request"
              element={<LazyPages.ProfileDeleteRequestPage />}
            />
            <Route
              path="/complete-profile"
              element={
                <ProtectedRoute>
                  <LazyPages.CompleteProfile />
                </ProtectedRoute>
              }
            />
            <Route
              path="/select-persona"
              element={
                <ProtectedRoute>
                  <LazyPages.SelectPersonaPage />
                </ProtectedRoute>
              }
            />

            {/* FAQ route */}
            <Route path="/faq" element={<LazyPages.FAQ />} />

            {/* Support tickets - user's own tickets */}
            <Route
              path="/support/tickets"
              element={
                <ProtectedRoute>
                  <LazyPages.SupportTicketsPage />
                </ProtectedRoute>
              }
            />

            {/* Smart orders route */}
            <Route
              path="/orders"
              element={
                <ProtectedRoute>
                  <SmartOrders />
                </ProtectedRoute>
              }
            />

            {/* Batch orders route */}
            <Route
              path="/orders/batch"
              element={
                <ProtectedRoute>
                  <SmartBatchOrders />
                </ProtectedRoute>
              }
            />

            {/* Order Management route */}
            <Route
              path="/orders/:orderId"
              element={
                <ProtectedRoute>
                  <LazyPages.ManageOrderPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders/:orderId/confirm"
              element={
                <ProtectedRoute>
                  <LazyPages.DeliveryConfirmPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders/:orderId/messages"
              element={
                <ProtectedRoute>
                  <LazyPages.OrderMessagesPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/delegate/orders"
              element={
                <ProtectedRoute>
                  <LazyPages.DelegateOrdersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/delegate/orders/:orderId"
              element={
                <ProtectedRoute>
                  <LazyPages.DelegateManageOrderPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/delegate/orders/:orderId/messages"
              element={
                <ProtectedRoute>
                  <LazyPages.DelegateOrderMessagesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/delegate/failed-deliveries"
              element={
                <ProtectedRoute>
                  <LazyPages.DelegateFailedDeliveriesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/delegate/failed-pickups"
              element={
                <ProtectedRoute>
                  <LazyPages.DelegateFailedPickupsPage />
                </ProtectedRoute>
              }
            />

            {/* Open Orders route - for agents */}
            <Route
              path="/open-orders"
              element={
                <ProtectedRoute>
                  <LazyPages.AgentDashboard />
                </ProtectedRoute>
              }
            />

            {/* Business routes */}
            <Route
              path="/business/accounts"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessAccountsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/dashboard/more"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessDashboardMorePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/dashboard/todo"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessDashboardTodoPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/dashboard/catalog-menu"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessDashboardCatalogMenuPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/analytics"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessAnalyticsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/client-cities"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessClientCitiesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/refunds"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRefundRequestsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/location-settings"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessLocationMenuSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/locations"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessLocationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/locations/:locationId"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessLocationSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/locations/:locationId/:section"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessLocationSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/locations/:locationId/dedicated-agents"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessLocationSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/locations/:locationId/dedicated-agents/postings/:postingId"
              element={
                <ProtectedRoute>
                  <LazyPages.ApplicantsScreen />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/team"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessTeamPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/integrations"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessIntegrationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/agent/designated"
              element={
                <ProtectedRoute>
                  <LazyPages.AgentDesignatedPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/agent/dedicated-assignments"
              element={
                <ProtectedRoute>
                  <LazyPages.AgentDedicatedAssignmentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/agent/agreement"
              element={
                <ProtectedRoute>
                  <LazyPages.AgentAgreementPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/agent/export-orders"
              element={
                <ProtectedRoute>
                  <LazyPages.AgentExportOrdersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/merchant-agreement"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessMerchantAgreementPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/items"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessItemsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/items/add-from-image"
              element={
                <ProtectedRoute>
                  <LazyPages.AddSaleItemFromImagePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/items/add-from-url"
              element={
                <ProtectedRoute>
                  <LazyPages.UrlProductImportPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/review"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessReviewQueuePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/review/:itemId"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessReviewItemPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/items/ai-image-cleanup/:jobId"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessAiImageCleanupReviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/images"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessImagesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/boosts"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessBoostsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/boosts/new"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessBoostCreatePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/boosts/:boostId"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessBoostDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/ai-tokens"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessAiTokensPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/onboarding/first-sale-item"
              element={
                <ProtectedRoute>
                  <LazyPages.FirstSaleItemOnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/onboarding/add-rental-item"
              element={
                <ProtectedRoute>
                  <LazyPages.FirstRentalItemOnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/onboarding/first-rental-item"
              element={<Navigate to="/business/onboarding/add-rental-item" replace />}
            />
            <Route
              path="/business/rentals/catalog"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRentalsCatalogPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/rentals/requests"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRentalsRequestsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/product-interest"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessProductInterestPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/export-orders"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessExportOrdersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/export-orders/:id"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessExportOrderDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/rentals/schedule"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRentalsSchedulePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/rentals/items/:itemId"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRentalItemViewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/rentals/items/:itemId/activity"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRentalItemActivityPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/rentals/items/:itemId/edit"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRentalItemEditPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/rentals/listings/:listingId/ai-proposal"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRentalAiProposalPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/rentals"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessRentalsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/rental-images"
              element={
                <ProtectedRoute>
                  <LazyPages.RentalItemImagesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/failed-deliveries"
              element={
                <ProtectedRoute>
                  <LazyPages.FailedDeliveriesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/business/failed-pickups"
              element={
                <ProtectedRoute>
                  <LazyPages.FailedPickupsPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/business/reels/mine"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessReelsMinePage />
                </ProtectedRoute>
              }
            />

            {/* The old full item form is retired: adding starts from a photo, editing happens on the item page. */}
            <Route path="/business/items/add" element={<Navigate to="/business/items/add-from-image" replace />} />
            <Route path="/business/items/edit/:itemId" element={<ItemEditRedirect />} />

            <Route
              path="/business/items/:itemId/ai-proposal"
              element={
                <ProtectedRoute>
                  <LazyPages.BusinessItemAiProposalPage />
                </ProtectedRoute>
              }
            />

            {/* Item detail (after static /business/items/* paths) */}
            <Route
              path="/business/items/:itemId"
              element={
                <ProtectedRoute>
                  <LazyPages.ItemViewPage />
                </ProtectedRoute>
              }
            />

            {/* Document Management route */}
            <Route
              path="/documents"
              element={
                <ProtectedRoute>
                  <LazyPages.DocumentManagementPage />
                </ProtectedRoute>
              }
            />

            {/* Item availability conversation route */}
            <Route
              path="/item-conversations/:id"
              element={
                <ProtectedRoute>
                  <LazyPages.ItemConversationPage />
                </ProtectedRoute>
              }
            />

            {/* Messages Center route */}
            <Route
              path="/messages"
              element={
                <ProtectedRoute>
                  <LazyPages.MessagesCenterPage />
                </ProtectedRoute>
              }
            />

            {/* Unknown paths: same persona rules as home */}
            <Route path="*" element={<LazyPages.NotFoundPage />} />
              </Routes>
              </AgentContractLock>
            </Suspense>
          </Container>
        </Box>

        {/* The assistant chat fills the viewport, so a footer below it would only make the page scroll. */}
        {/* Signup is a focused first-run flow: the marketing footer would make the
            intro and chooser pages long, which is what left the chooser pre-scrolled. */}
        {!isAssistantPage && !isSignupPage && !isStorePosterPage && !earnFlowCovering && <Footer />}

        {/* Agent Bottom Navigation - Only visible for agents on mobile */}
        {!isStorePosterPage && <AgentBottomNav />}

        {/* Client Bottom Navigation - Only visible for clients on mobile */}
        {!isStorePosterPage && <ClientBottomNav />}

        {/* Guest Bottom Navigation - Only visible for unauthenticated users on mobile.
            Hidden on /signup: #1036 turned off the reserved padding, but the bar itself
            still rendered and covered the last chooser cards. */}
        {!isSignupPage && !isStorePosterPage && <GuestBottomNav />}

        {/* Hidden on /signup so the bubbles cannot cover Log in / the last chooser cards. */}
        <DeferredFloatingWhatsApp
          whatsappBottomOffset={whatsappBottomOffset}
          hidden={shouldHideWhatsappWidget || earnFlowCovering}
        />

        <DeferredAssistantLauncher
          hidden={!assistantEntry.showLauncher || isSignupPage || isStorePosterPage || earnFlowCovering}
          isMobile={isMobile}
          bottomOffset={assistantLauncherBottomOffset}
          screen={assistantScreenName(location.pathname)}
          isSignedIn={hostRole !== 'marketing' && isAuthenticated}
        />

        {/* Agent Onboarding - Forces onboarding for agents who haven't completed it */}
        <AgentOnboardingModal
          open={agentNeedsOnboarding && hostRole !== 'marketing'}
          onComplete={handleOnboardingComplete}
          loading={onboardingLoading}
        />

        <AgentLocationDisclosureModal
          open={showLocationDisclosure}
          saving={webLocationConsentSaving}
          onAccept={() => void setWebLocationConsent('accepted')}
          onDefer={() => void setWebLocationConsent('deferred')}
        />

        <StorePickupReminderOverlay />
        <OrderReadyReminderOverlay />
        <RoleIntroGate isAuthenticated={hostRole !== 'marketing' && isAuthenticated} />
        {/* Hidden on /signup: after the intro, leftover scroll made this "Open in App"
            bar appear and cover Rent / Agent on small phones. */}
        {!isSignupPage && !isStorePosterPage && <StickyDownloadBar />}
      </Box>
      </AgentContractProvider>
      </OrderReadyReminderProvider>
      </StorePickupReminderProvider>
    </IncomingOrderInterruptProvider>
    </BusinessOrdersLiveProvider>
    </AssistantChatProvider>
  );
}

export default App;

