import React, { useLayoutEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { HeaderSettingsButton } from '../components/common/HeaderSettingsButton';
import { useTheme } from '../contexts/ThemeContext';
import { useStore } from '../stores/RootStore';

import BusinessDashboardScreen from '../screens/business/BusinessDashboardScreen';
import BusinessMenuTabScreen from '../screens/business/BusinessMenuTabScreen';
import BusinessOrdersListScreen from '../screens/business/BusinessOrdersListScreen';
import BusinessCatalogTabScreen from '../screens/business/BusinessCatalogTabScreen';
import BusinessOrderDetailScreen from '../screens/business/BusinessOrderDetailScreen';
import BusinessPickupPaymentAwaitingScreen from '../screens/business/BusinessPickupPaymentAwaitingScreen';
import UserOrderMessagesScreen from '../screens/shared/UserOrderMessagesScreen';
import BusinessFailedDeliveriesListScreen from '../screens/business/BusinessFailedDeliveriesListScreen';
import BusinessFailedPickupsListScreen from '../screens/business/BusinessFailedPickupsListScreen';
import BusinessRefundsListScreen from '../screens/business/BusinessRefundsListScreen';
import BusinessLocationsListScreen from '../screens/business/BusinessLocationsListScreen';
import BusinessLocationsTabScreen from '../screens/business/BusinessLocationsTabScreen';
import BusinessLocationDetailScreen from '../screens/business/BusinessLocationDetailScreen';
import BusinessLocationSettingsScreen from '../screens/business/BusinessLocationSettingsScreen';
import BusinessTeamScreen from '../screens/business/BusinessTeamScreen';
import BusinessLocationFormScreen from '../screens/business/BusinessLocationFormScreen';
import BusinessLocationSectionScreen from '../screens/business/BusinessLocationSectionScreen';
import BusinessLocationHoursScreen from '../screens/business/BusinessLocationHoursScreen';
import BusinessLocationTablesScreen from '../screens/business/BusinessLocationTablesScreen';
import BusinessLocationDedicatedAgentsScreen from '../screens/business/BusinessLocationDedicatedAgentsScreen';
import DedicatedPostingFormScreen from '../screens/business/DedicatedPostingFormScreen';
import DedicatedApplicantsScreen from '../screens/business/DedicatedApplicantsScreen';
import BusinessItemsListScreen from '../screens/business/BusinessItemsListScreen';
import BusinessAddItemFromImageScreen from '../screens/business/BusinessAddItemFromImageScreen';
import BusinessImportFromUrlScreen from '../screens/business/BusinessImportFromUrlScreen';
import BusinessMerchantAgreementScreen from '../screens/business/BusinessMerchantAgreementScreen';
import BusinessSetupStepSuccessScreen from '../screens/business/BusinessSetupStepSuccessScreen';
import ConfigurePaymentsScreen from '../screens/shared/ConfigurePaymentsScreen';
import UserMobilePaymentPhonesScreen from '../screens/shared/UserMobilePaymentPhonesScreen';
import BusinessItemDetailScreen from '../screens/business/BusinessItemDetailScreen';
import BusinessItemEditorScreen from '../screens/business/BusinessItemEditorScreen';
import BusinessRentalsStudioScreen from '../screens/business/BusinessRentalsStudioScreen';
import BusinessProductInterestScreen from '../screens/business/BusinessProductInterestScreen';
import BusinessExportOrdersScreen from '../screens/business/BusinessExportOrdersScreen';
import BusinessExportOrderDetailScreen from '../screens/business/BusinessExportOrderDetailScreen';
import BusinessAddRentalFromImageScreen from '../screens/business/BusinessAddRentalFromImageScreen';
import BusinessRentalItemDetailScreen from '../screens/business/BusinessRentalItemDetailScreen';
import BusinessRentalItemActivityScreen from '../screens/business/BusinessRentalItemActivityScreen';
import BusinessRentalItemEditScreen from '../screens/business/BusinessRentalItemEditScreen';
import BusinessRentalAddListingScreen from '../screens/business/BusinessRentalAddListingScreen';
import BusinessRentalBookingDetailScreen from '../screens/business/BusinessRentalBookingDetailScreen';
import BusinessRentalRequestDetailScreen from '../screens/business/BusinessRentalRequestDetailScreen';
import BusinessInspectionScreen from '../screens/business/BusinessInspectionScreen';
import AdminRentalListingsModerationScreen from '../screens/business/AdminRentalListingsModerationScreen';
import AdminRentalAiReviewsScreen from '../screens/business/AdminRentalAiReviewsScreen';
import BusinessRentalAiProposalScreen from '../screens/business/BusinessRentalAiProposalScreen';
import AdminItemModerationScreen from '../screens/business/AdminItemModerationScreen';
import AdminContentReportsScreen from '../screens/business/AdminContentReportsScreen';
import AdminReelModerationScreen from '../screens/business/AdminReelModerationScreen';
import AdminReelAiReviewsScreen from '../screens/business/AdminReelAiReviewsScreen';
import AdminItemAiReviewsScreen from '../screens/business/AdminItemAiReviewsScreen';
import AdminItemsBrowserScreen from '../screens/business/AdminItemsBrowserScreen';
import AdminItemDetailScreen from '../screens/business/AdminItemDetailScreen';
import AdminBusinessesListScreen from '../screens/business/AdminBusinessesListScreen';
import AdminBoostBusinessPickerScreen from '../screens/business/AdminBoostBusinessPickerScreen';
import AdminBusinessVerificationScreen from '../screens/business/AdminBusinessVerificationScreen';
import AdminPerformanceScreen from '../screens/business/AdminPerformanceScreen';
import BusinessReferralReviewScreen from '../screens/business/BusinessReferralReviewScreen';
import ReferralBonusScreen from '../screens/shared/ReferralBonusScreen';
import MyReferralsScreen from '../screens/shared/MyReferralsScreen';
import AdminUsersScreen from '../screens/business/AdminUsersScreen';
import AdminBroadcastsScreen from '../screens/business/AdminBroadcastsScreen';
import AdminDedicatedAgentsScreen from '../screens/business/AdminDedicatedAgentsScreen';
import AdminWhatsAppInboxScreen from '../screens/business/AdminWhatsAppInboxScreen';
import AdminWhatsAppConversationScreen from '../screens/business/AdminWhatsAppConversationScreen';
import AdminOrdersScreen from '../screens/business/AdminOrdersScreen';
import AdminOrderDetailScreen from '../screens/business/AdminOrderDetailScreen';
import AdminCreditsScreen from '../screens/business/AdminCreditsScreen';
import AccountRechargeScreen from '../screens/business/AccountRechargeScreen';
import BusinessItemAiProposalScreen from '../screens/business/BusinessItemAiProposalScreen';
import BusinessAiImageCleanupReviewScreen from '../screens/business/BusinessAiImageCleanupReviewScreen';
import BusinessReviewQueueScreen from '../screens/business/BusinessReviewQueueScreen';
import BusinessReviewItemScreen from '../screens/business/BusinessReviewItemScreen';
import BusinessStockAvailabilityConfirmScreen from '../screens/business/BusinessStockAvailabilityConfirmScreen';
import BusinessStorePosterScreen from '../screens/business/BusinessStorePosterScreen';
import BusinessClientCitiesScreen from '../screens/business/BusinessClientCitiesScreen';
import BusinessInsightsScreen from '../screens/business/BusinessInsightsScreen';
import BusinessAiTokensScreen from '../screens/business/BusinessAiTokensScreen';
import BusinessGiftAiTokensScreen from '../screens/business/BusinessGiftAiTokensScreen';
import BusinessReelAiTokensScreen from '../screens/business/BusinessReelAiTokensScreen';
import BusinessBoostsScreen from '../screens/business/BusinessBoostsScreen';
import BusinessBoostCreateScreen from '../screens/business/BusinessBoostCreateScreen';
import BusinessBoostDetailScreen from '../screens/business/BusinessBoostDetailScreen';
import BusinessAddReelScreen from '../screens/business/BusinessAddReelScreen';
import BusinessMyReelsScreen from '../screens/business/BusinessMyReelsScreen';
import BusinessReelAiSubmittedScreen from '../screens/business/BusinessReelAiSubmittedScreen';
import BusinessReelUploadSubmittedScreen from '../screens/business/BusinessReelUploadSubmittedScreen';
import BusinessReelsScreen from '../screens/business/BusinessReelsScreen';
import BusinessTodoScreen from '../screens/business/BusinessTodoScreen';
import BusinessAdminHubScreen from '../screens/business/BusinessAdminHubScreen';
import { ordersNeedingAction } from '../components/business/home/BusinessHomeBlocks';
import { useBusinessFocus } from '../hooks/business/useBusinessFocus';
import { businessTabsFor } from '../utils/businessHomeMode';
import { useBusinessRentalRequestCount } from '../utils/businessRentalRequestCount';
import UserAccountsScreen from '../screens/shared/UserAccountsScreen';
import UserPaymentProgramsScreen from '../screens/shared/UserPaymentProgramsScreen';
import UserPurchaseCreditsScreen from '../screens/shared/UserPurchaseCreditsScreen';
import CashAdvanceDrawSuccessScreen from '../screens/shared/CashAdvanceDrawSuccessScreen';
import StoresListScreen from '../screens/shared/StoresListScreen';
import StoreDetailScreen from '../screens/shared/StoreDetailScreen';
import RestaurantMenuScreen from '../screens/shared/RestaurantMenuScreen';
import ProfileScreen from '../screens/shared/ProfileScreen';
import MyRatingsScreen from '../screens/shared/MyRatingsScreen';
import NotificationPreferencesScreen from '../screens/shared/NotificationPreferencesScreen';
import SavedAccountsScreen from '../screens/shared/SavedAccountsScreen';
import AccountManagementScreen from '../screens/shared/AccountManagementScreen';
import DocumentsScreen from '../screens/shared/DocumentsScreen';
import TermsScreen from '../screens/shared/TermsScreen';
import PrivacyPolicyScreen from '../screens/shared/PrivacyPolicyScreen';
import FAQScreen from '../screens/shared/FAQScreen';
import AssistantChatScreen from '../screens/shared/AssistantChatScreen';
import {
  AssistantHeaderTitle,
  AssistantHeaderRight,
} from '../components/assistant/AssistantHeaderComponents';
import MessagesScreen from '../screens/shared/MessagesScreen';
import ThreadDetailScreen from '../screens/shared/ThreadDetailScreen';
import ItemConversationScreen from '../screens/shared/ItemConversationScreen';
import SupportTicketsScreen from '../screens/shared/SupportTicketsScreen';
import NotificationsScreen from '../screens/shared/NotificationsScreen';
import NotificationPermissionScreen from '../screens/shared/NotificationPermissionScreen';
import { EnrollPersonaExplainScreen } from '../screens/shared/enroll/EnrollPersonaExplainScreen';
import { EnrollPersonaSetupScreen } from '../screens/shared/enroll/EnrollPersonaSetupScreen';
import { EnrollPersonaSuccessScreen } from '../screens/shared/enroll/EnrollPersonaSuccessScreen';
import { EnrollPersonaRoleIntroScreen } from '../screens/shared/enroll/EnrollPersonaRoleIntroScreen';

import type { BusinessMainTabParamList, BusinessRootStackParamList } from './types';
import { usePersonaAttentionBadge } from '../hooks/usePersonaAttentionBadge';
import { useAppIconBadge } from '../hooks/useAppIconBadge';
import useCheckNotificationPermissionOnStart from '../hooks/useCheckNotificationPermissionOnStart';
import { useBusinessActiveOrders } from '../hooks/business/useBusinessActiveOrders';
import { useBusinessOrdersLive } from '../hooks/business/useBusinessOrdersLive';
import { OwnerOrdersApiProvider } from '../contexts/OrdersApiContext';
import {
  TabBarIconContent,
  useFloatingTabBarSafeAreaInsets,
  useTabBarScreenOptions,
} from './tabBarGeometry';
import { renderFloatingAnimatedTabBar } from './floatingTabBarVisibility';
import { useClientFlags } from '../contexts/ClientFlagsContext';
import { navigateBusinessOrdersTab } from '../utils/navigateBusinessTabs';

const Tab = createBottomTabNavigator<BusinessMainTabParamList>();
const RootStack = createNativeStackNavigator<BusinessRootStackParamList>();

export type { BusinessAppNavScreen, BusinessMainTabParamList, BusinessRootStackParamList } from './types';

function BusinessMainTabsScreen() {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const { flags } = useClientFlags();
  const tabBarScreenOptions = useTabBarScreenOptions({
    showShadow: false,
    floatingHosted: flags.floating_nav_enabled,
  });
  const floatingSafeAreaInsets = useFloatingTabBarSafeAreaInsets();
  const { appIconBadgeCount } = usePersonaAttentionBadge('business');
  const { orders: activeOrders } = useBusinessActiveOrders();
  // Orders badge: only orders waiting on the business (accept, prepare, hand over).
  const needsActionCount = useMemo(() => ordersNeedingAction(activeOrders).length, [activeOrders]);
  const rentalRequestCount = useBusinessRentalRequestCount();
  const { focus: savedFocus } = useBusinessFocus();
  const focus = savedFocus ?? 'sell_items';
  const tabIds = businessTabsFor(focus).map((tab) => tab.id);
  const catalogLabel =
    focus === 'both'
      ? t('business.tabs.catalog', 'Catalog')
      : focus === 'rent_items'
        ? t('business.tabs.rentals', 'Rentals')
        : t('business.tabs.items', 'Items');
  useAppIconBadge(appIconBadgeCount);
  useCheckNotificationPermissionOnStart();

  return (
    <Tab.Navigator
      safeAreaInsets={floatingSafeAreaInsets}
      tabBar={flags.floating_nav_enabled ? renderFloatingAnimatedTabBar : undefined}
      screenOptions={tabBarScreenOptions}
    >
      <Tab.Screen
        name="BusinessDashboard"
        component={BusinessDashboardScreen}
        options={{
          title: t('business.tabs.dashboard', 'Home'),
          tabBarLabel: t('business.tabs.dashboard', 'Home'),
          tabBarAccessibilityLabel: t('business.tabs.dashboard', 'Home'),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={t('business.tabs.dashboard', 'Home')}>
              <MaterialCommunityIcons
                name={focused ? 'view-dashboard' : 'view-dashboard-outline'}
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
        }}
      />
      <Tab.Screen
        name="BusinessOrders"
        component={BusinessOrdersListScreen}
        options={{
          headerShown: true,
          title: t('business.orders.title', 'Orders'),
          headerTitleAlign: 'center',
          // Rent focus has no Orders tab button, but the Orders screen still
          // lives in the tabs so it keeps the docked bottom tab bar.
          tabBarItemStyle: tabIds.includes('orders') ? undefined : { display: 'none' },
          tabBarButton: tabIds.includes('orders') ? undefined : () => null,
          tabBarLabel: t('business.tabs.orders', 'Orders'),
          tabBarAccessibilityLabel: t('business.tabs.orders', 'Orders'),
          headerStyle: { backgroundColor: colors.primary.main },
          headerTintColor: colors.primary.contrast,
          headerTitleStyle: { ...typography.h6, color: colors.primary.contrast },
          headerShadowVisible: false,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={t('business.tabs.orders', 'Orders')}>
              <MaterialCommunityIcons
                name={focused ? 'clipboard-text' : 'clipboard-text-outline'}
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
          tabBarBadge: needsActionCount > 0 ? needsActionCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.error.main, fontSize: 10 },
        }}
      />
      {tabIds.includes('requests') ? (
        <Tab.Screen
          name="BusinessRequests"
          component={BusinessRentalsStudioScreen}
          initialParams={{ tab: 'requests' }}
          options={{
            headerShown: true,
            title: t('business.tabs.requests', 'Requests'),
            tabBarLabel: t('business.tabs.requests', 'Requests'),
            tabBarAccessibilityLabel: t('business.tabs.requests', 'Requests'),
            headerStyle: { backgroundColor: colors.pageBackground },
            headerTintColor: colors.text.primary,
            headerTitleStyle: typography.h6,
            headerShadowVisible: false,
            tabBarIcon: ({ color, focused }) => (
              <TabBarIconContent focused={focused} label={t('business.tabs.requests', 'Requests')}>
                <MaterialCommunityIcons
                  name={focused ? 'calendar-check' : 'calendar-check-outline'}
                  size={24}
                  color={color}
                />
              </TabBarIconContent>
            ),
            tabBarBadge: rentalRequestCount > 0 ? rentalRequestCount : undefined,
            tabBarBadgeStyle: { backgroundColor: colors.error.main, fontSize: 10 },
          }}
        />
      ) : null}
      <Tab.Screen
        name="BusinessCatalog"
        component={BusinessCatalogTabScreen}
        options={{
          headerShown: true,
          title: catalogLabel,
          tabBarLabel: catalogLabel,
          tabBarAccessibilityLabel: catalogLabel,
          headerStyle: { backgroundColor: colors.pageBackground },
          headerTintColor: colors.text.primary,
          headerTitleStyle: typography.h6,
          headerShadowVisible: false,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={catalogLabel}>
              <MaterialCommunityIcons
                name={
                  focus === 'both'
                    ? 'apps'
                    : focus === 'rent_items'
                      ? focused
                        ? 'calendar-clock'
                        : 'calendar-clock-outline'
                      : focused
                        ? 'package-variant'
                        : 'package-variant-closed'
                }
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
        }}
      />
      <Tab.Screen
        name="BusinessLocations"
        component={BusinessLocationsTabScreen}
        options={{
          headerShown: true,
          title: t('business.tabs.locations', 'Locations'),
          tabBarLabel: t('business.tabs.locations', 'Locations'),
          tabBarAccessibilityLabel: t('business.tabs.locations', 'Locations'),
          headerStyle: { backgroundColor: colors.pageBackground },
          headerTintColor: colors.text.primary,
          headerTitleStyle: typography.h6,
          headerShadowVisible: false,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={t('business.tabs.locations', 'Locations')}>
              <MaterialCommunityIcons
                name={focused ? 'map-marker' : 'map-marker-outline'}
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
        }}
      />
      <Tab.Screen
        name="BusinessMenu"
        component={BusinessMenuTabScreen}
        options={{
          title: t('business.tabs.menu', 'Menu'),
          tabBarLabel: t('business.tabs.menu', 'Menu'),
          tabBarAccessibilityLabel: t('business.tabs.menu', 'Menu'),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={t('business.tabs.menu', 'Menu')}>
              <MaterialCommunityIcons
                name={focused ? 'menu' : 'menu-open'}
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
        }}
      />
    </Tab.Navigator>
  );
}

/**
 * Legacy stack entry (Menu for rent focus, engagement pushes, pay-after confirm).
 * Hands off to the Orders tab so Business Orders always shows the bottom tab bar.
 */
function BusinessOrdersListRedirect({
  navigation,
  route,
}: NativeStackScreenProps<BusinessRootStackParamList, 'BusinessOrdersList'>) {
  useLayoutEffect(() => {
    const params = route.params ?? {};
    navigateBusinessOrdersTab(navigation, {
      cashReconciliation: params.cashReconciliation,
      queue: params.queue,
      initialPeriod: params.initialPeriod,
      initialView: params.initialView,
      salesNavAt: params.salesNavAt,
    });
  }, [navigation, route.params]);
  return null;
}

export function BusinessRootNavigator() {
  useBusinessOrdersLive();
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const store = useStore();

  return (
    <OwnerOrdersApiProvider>
    <View style={styles.wrapper}>
      <RootStack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.pageBackground },
          headerTintColor: colors.text.primary,
          headerTitleStyle: typography.h6,
        }}
      >
        <RootStack.Screen
          name="BusinessMainTabs"
          component={BusinessMainTabsScreen}
          options={{
            headerShown: false,
            // Used as the iOS back-button label on stack screens pushed from tabs.
            title: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessTodo"
          component={BusinessTodoScreen}
          options={{ title: t('business.todo.title', 'To-do') }}
        />
        <RootStack.Screen
          name="BusinessAdminHub"
          component={BusinessAdminHubScreen}
          options={{ title: t('business.adminHub.title', 'Admin') }}
        />
        <RootStack.Screen
          name="BusinessReelsFeed"
          component={BusinessReelsScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="BusinessOrdersList"
          component={BusinessOrdersListRedirect}
          options={{
            title: t('business.orders.title', 'Orders'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
            headerStyle: { backgroundColor: colors.primary.main },
            headerTintColor: colors.primary.contrast,
            headerTitleStyle: { ...typography.h6, color: colors.primary.contrast },
            headerShadowVisible: false,
          }}
        />
        <RootStack.Screen
          name="BusinessOrderDetail"
          component={BusinessOrderDetailScreen}
          options={{
            title: t('business.orders.detailTitle', 'Order'),
            headerBackTitle: t('business.orders.title', 'Orders'),
          }}
        />
        <RootStack.Screen
          name="OrderMessages"
          component={UserOrderMessagesScreen}
          options={{
            title: t('messages.orderMessages', 'Order messages'),
            headerBackTitle: t('business.orders.detailTitle', 'Order'),
          }}
        />
        <RootStack.Screen
          name="BusinessPickupPaymentAwaiting"
          component={BusinessPickupPaymentAwaitingScreen}
          options={{
            title: t('business.pickup.momoNavTitle', 'Waiting for payment'),
            headerBackTitle: t('business.orders.detailTitle', 'Order'),
            headerBackVisible: false,
            gestureEnabled: false,
          }}
        />
        <RootStack.Screen
          name="BusinessFailedDeliveriesList"
          component={BusinessFailedDeliveriesListScreen}
          options={{
            title: t('business.failedDeliveries.title', 'Failed deliveries'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessFailedPickupsList"
          component={BusinessFailedPickupsListScreen}
          options={{
            title: t('business.failedPickups.title', 'Failed pickups'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessRefundsList"
          component={BusinessRefundsListScreen}
          options={{
            title: t('orders.refunds.centerTitle', 'Refund Center'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessLocationsList"
          component={BusinessLocationsListScreen}
          options={{
            title: t('business.locations.title', 'Locations'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessLocationDetail"
          component={BusinessLocationDetailScreen}
          options={{
            title: t('business.tabs.locations', 'Locations'),
            headerBackTitle: t('business.tabs.locations', 'Locations'),
          }}
        />
        <RootStack.Screen
          name="BusinessLocationSettings"
          component={BusinessLocationSettingsScreen}
          options={{
            title: t('locationPicker.settingsTitle', 'Location settings'),
            headerBackTitle: t('business.tabs.locations', 'Locations'),
          }}
        />
        <RootStack.Screen
          name="BusinessTeam"
          component={BusinessTeamScreen}
          options={{
            title: t('delegation.team.title', 'Team'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessLocationForm"
          component={BusinessLocationFormScreen}
          options={({ route }) => ({
            title: route.params?.locationId
              ? t('business.locations.editTitle', 'Edit location')
              : t('business.locations.addTitle', 'Add location'),
            headerBackTitle: t('business.locations.title', 'Locations'),
          })}
        />
        <RootStack.Screen
          name="BusinessLocationSection"
          component={BusinessLocationSectionScreen}
          options={{
            title: t('business.locations.title', 'Locations'),
            headerBackTitle: t('business.tabs.locations', 'Locations'),
          }}
        />
        <RootStack.Screen
          name="BusinessLocationHours"
          component={BusinessLocationHoursScreen}
          options={{
            title: t('business.locations.operatingHours.title', 'Operating hours'),
            headerBackTitle: t('business.locations.title', 'Locations'),
          }}
        />
        <RootStack.Screen
          name="BusinessLocationTables"
          component={BusinessLocationTablesScreen}
          options={{
            title: t('business.tables.title', 'Tables'),
            headerBackTitle: t('business.tabs.locations', 'Locations'),
          }}
        />
        <RootStack.Screen
          name="BusinessLocationDedicatedAgents"
          component={BusinessLocationDedicatedAgentsScreen}
          options={{
            title: t('dedicatedAgents.section.title', 'Dedicated agents'),
            headerBackTitle: t('business.locations.title', 'Locations'),
          }}
        />
        <RootStack.Screen
          name="DedicatedPostingForm"
          component={DedicatedPostingFormScreen}
          options={{
            title: t('dedicatedAgents.post', 'Post a request'),
            headerBackTitle: t('dedicatedAgents.section.title', 'Dedicated agents'),
          }}
        />
        <RootStack.Screen
          name="DedicatedApplicants"
          component={DedicatedApplicantsScreen}
          options={{
            title: t('dedicatedAgents.applicant.accept', 'Applicants'),
            headerBackTitle: t('dedicatedAgents.section.title', 'Dedicated agents'),
          }}
        />
        <RootStack.Screen
          name="BusinessItemsList"
          component={BusinessItemsListScreen}
          options={{
            title: t('business.items.title', 'Items'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessAddItemFromImage"
          component={BusinessAddItemFromImageScreen}
          options={{
            headerShown: false,
            title: t('business.items.addFromImage', 'Add from image'),
          }}
        />
        <RootStack.Screen
          name="BusinessImportFromUrl"
          component={BusinessImportFromUrlScreen}
          options={{
            title: t('business.urlImport.screenTitle', 'Import from URL'),
            headerBackTitle: t('business.items.title', 'Items'),
          }}
        />
        <RootStack.Screen
          name="BusinessItemDetail"
          component={BusinessItemDetailScreen}
          options={{
            title: t('business.items.detailTitle', 'Item'),
            headerBackTitle: t('business.items.title', 'Items'),
          }}
        />
        <RootStack.Screen
          name="BusinessItemEditor"
          component={BusinessItemEditorScreen}
          options={{ headerShown: false, presentation: 'modal' }}
        />
        <RootStack.Screen
          name="BusinessItemAiProposal"
          component={BusinessItemAiProposalScreen}
          options={{
            title: t('business.items.aiProposal.title', 'Review AI suggestions'),
            headerBackTitle: t('business.items.title', 'Items'),
          }}
        />
        <RootStack.Screen
          name="BusinessAiImageCleanupReview"
          component={BusinessAiImageCleanupReviewScreen}
          options={{
            title: t('business.images.asyncCleanup.reviewTitle', 'Review cleaned photos'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessReviewQueue"
          component={BusinessReviewQueueScreen}
          options={{
            title: t('business.reviewQueue.title', 'Ready to review'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessReviewItem"
          component={BusinessReviewItemScreen}
          options={{
            title: t('business.reviewQueue.pagerTitle', 'Review'),
            headerBackTitle: t('business.reviewQueue.title', 'Ready to review'),
          }}
        />
        <RootStack.Screen
          name="BusinessStorePoster"
          component={BusinessStorePosterScreen}
          options={{
            title: t('business.storePoster.title', 'Store poster'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessStockAvailabilityConfirm"
          component={BusinessStockAvailabilityConfirmScreen}
          options={{
            title: t('business.availability.navTitle', 'Stock availability'),
            presentation: 'modal',
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessRentalsStudio"
          component={BusinessRentalsStudioScreen}
          options={{
            title: t('business.rentals.studioTitle', 'Rentals'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessProductInterest"
          component={BusinessProductInterestScreen}
          options={{
            title: t('productInterest.businessTitle', 'Product interest'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessExportOrders"
          component={BusinessExportOrdersScreen}
          options={{
            title: t('exportOrders.manage.sellerTitle', 'Export orders'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessExportOrderDetail"
          component={BusinessExportOrderDetailScreen}
          options={{ title: t('exportOrders.manage.sellerTitle', 'Export orders') }}
        />
        <RootStack.Screen
          name="BusinessAddRentalFromImage"
          component={BusinessAddRentalFromImageScreen}
          options={{
            headerShown: false,
            title: t('business.rentals.addFromImage', 'Add rental from image'),
          }}
        />
        <RootStack.Screen
          name="BusinessRentalItemDetail"
          component={BusinessRentalItemDetailScreen}
          options={{
            title: t('business.rentals.detailTitle', 'Rental'),
            headerBackTitle: t('business.rentals.studioTitle', 'Rentals'),
          }}
        />
        <RootStack.Screen
          name="BusinessRentalItemActivity"
          component={BusinessRentalItemActivityScreen}
          options={{
            title: t('business.rentals.activity.title', 'Rental activity'),
            headerBackTitle: t('business.rentals.detailTitle', 'Rental'),
          }}
        />
        <RootStack.Screen
          name="BusinessRentalItemEdit"
          component={BusinessRentalItemEditScreen}
          options={{
            title: t('business.rentals.editTitle', 'Edit rental'),
            headerBackTitle: t('business.rentals.detailTitle', 'Rental'),
          }}
        />
        <RootStack.Screen
          name="BusinessRentalAddListing"
          component={BusinessRentalAddListingScreen}
          options={{
            title: t('business.rentals.addListing', 'Add location listing'),
            headerBackTitle: t('business.rentals.detailTitle', 'Rental'),
          }}
        />
        <RootStack.Screen
          name="BusinessRentalAiProposal"
          component={BusinessRentalAiProposalScreen}
          options={{
            title: t('business.rentals.aiProposal.title', 'Review AI suggestions'),
            headerBackTitle: t('business.rentals.studioTitle', 'Rentals'),
          }}
        />
        <RootStack.Screen
          name="BusinessRentalRequestDetail"
          component={BusinessRentalRequestDetailScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="BusinessRentalBookingDetail"
          component={BusinessRentalBookingDetailScreen}
          options={{
            title: t('business.rentals.bookingTitle', 'Booking'),
            headerBackTitle: t('business.rentals.studioTitle', 'Rentals'),
            headerRight: () => <HeaderSettingsButton />,
          }}
        />
        <RootStack.Screen
          name="BusinessInspection"
          component={BusinessInspectionScreen}
          options={{
            title: t('rentalInspection.pickupTitle', 'Pickup condition'),
            headerBackTitle: t('business.rentals.bookingTitle', 'Booking'),
          }}
        />
        <RootStack.Screen
          name="AdminRentalListingsModeration"
          component={AdminRentalListingsModerationScreen}
          options={{
            title: t('admin.rentals.moderation.title', 'Rental listing moderation'),
          }}
        />
        <RootStack.Screen
          name="AdminRentalAiReviews"
          component={AdminRentalAiReviewsScreen}
          options={{
            title: t('admin.rentals.aiReviews.title', 'AI review decisions'),
          }}
        />
        <RootStack.Screen
          name="AdminItemModeration"
          component={AdminItemModerationScreen}
          options={{
            title: t('admin.items.moderation.title', 'Sale item moderation'),
          }}
        />
        <RootStack.Screen
          name="AdminContentReports"
          component={AdminContentReportsScreen}
          options={{
            title: t('admin.contentReports.title', 'Content reports'),
          }}
        />
        <RootStack.Screen
          name="AdminReelModeration"
          component={AdminReelModerationScreen}
          options={{
            title: t('admin.reels.moderation.title', 'Reel moderation'),
          }}
        />
        <RootStack.Screen
          name="AdminReelAiReviews"
          component={AdminReelAiReviewsScreen}
          options={{
            title: t('admin.reels.aiReviews.title', 'Reel AI review audit'),
          }}
        />
        <RootStack.Screen
          name="AdminItemAiReviews"
          component={AdminItemAiReviewsScreen}
          options={{
            title: t('admin.items.aiReviews.title', 'Sale item AI reviews'),
          }}
        />
        <RootStack.Screen
          name="AdminItemsBrowser"
          component={AdminItemsBrowserScreen}
          options={{
            title: t('admin.itemsBrowser.title', 'All items'),
          }}
        />
        <RootStack.Screen
          name="AdminItemDetail"
          component={AdminItemDetailScreen}
          options={{
            title: t('admin.itemsBrowser.detailTitle', 'Item details'),
          }}
        />
        <RootStack.Screen
          name="AdminBusinessesList"
          component={AdminBusinessesListScreen}
          options={{
            title: t('admin.businesses.title', 'Business verification'),
          }}
        />
        <RootStack.Screen
          name="AdminBusinessVerification"
          component={AdminBusinessVerificationScreen}
          options={{
            title: t('admin.businesses.verificationTitle', 'Business verification'),
          }}
        />
        <RootStack.Screen
          name="AdminPerformance"
          component={AdminPerformanceScreen}
          options={{
            title: t('admin.performance.title', 'Platform performance'),
          }}
        />
        <RootStack.Screen
          name="BusinessReferralReview"
          component={BusinessReferralReviewScreen}
          options={{
            title: t('admin.referralReview.title', 'Referral payout review'),
          }}
        />
        <RootStack.Screen
          name="ReferralBonus"
          component={ReferralBonusScreen}
          options={{ title: t('referralBonus.title') }}
        />
        <RootStack.Screen
          name="BusinessReferredBusinesses"
          component={MyReferralsScreen}
          options={{ title: t('myReferrals.title', 'My referrals') }}
        />
        <RootStack.Screen
          name="AdminUsers"
          component={AdminUsersScreen}
          options={{ title: t('admin.users.title', 'Manage users') }}
        />
        <RootStack.Screen
          name="AdminBroadcasts"
          component={AdminBroadcastsScreen}
          options={{ title: t('admin.broadcasts.title', 'Global messaging') }}
        />
        <RootStack.Screen
          name="AdminDedicatedAgents"
          component={AdminDedicatedAgentsScreen}
          options={{ title: t('admin.dedicatedAgents.title', 'Dedicated agents') }}
        />
        <RootStack.Screen
          name="AdminWhatsAppInbox"
          component={AdminWhatsAppInboxScreen}
          options={{ title: t('admin.whatsappInbox.title', 'WhatsApp inbox') }}
        />
        <RootStack.Screen
          name="AdminWhatsAppConversation"
          component={AdminWhatsAppConversationScreen}
          options={{
            title: t('admin.whatsappInbox.conversationTitle', 'Conversation'),
          }}
        />
        <RootStack.Screen
          name="AdminOrders"
          component={AdminOrdersScreen}
          options={{ title: t('admin.orders.title', 'Order operations') }}
        />
        <RootStack.Screen
          name="AdminOrderDetail"
          component={AdminOrderDetailScreen}
          options={{ title: t('admin.orders.detailTitle', 'Order intervention') }}
        />
        <RootStack.Screen
          name="AdminExportOrderDetail"
          component={BusinessExportOrderDetailScreen}
          options={{ title: t('exportOrders.manage.adminTitle', 'Export order') }}
        />
        <RootStack.Screen
          name="AdminCredits"
          component={AdminCreditsScreen}
          options={{ title: t('admin.credits.pageTitle', 'Ops follow-ups') }}
        />
        <RootStack.Screen
          name="AccountRecharge"
          component={AccountRechargeScreen}
          options={{ title: t('admin.accountRecharge.screenTitle', 'HQ Account Recharge') }}
        />
        <RootStack.Screen name="Profile" component={ProfileScreen} options={{
          title: t('menuTab.profile', 'Profile'),
          headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
        }} />
        <RootStack.Screen
          name="MyRatings"
          component={MyRatingsScreen}
          options={{ title: t('rating.myRatingsTitle', 'My ratings') }}
        />
        <RootStack.Screen
          name="NotificationPreferences"
          component={NotificationPreferencesScreen}
          options={{
            title: t('notifications.preferences.title', 'Notification preferences'),
          }}
        />
        <RootStack.Screen
          name="SavedAccounts"
          component={SavedAccountsScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="AccountManagement"
          component={AccountManagementScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="EnrollPersonaExplain"
          component={EnrollPersonaExplainScreen}
          options={{
            title: t('enrollPersona.navTitle', 'Add a role'),
            headerBackTitle: t('menuTab.profile', 'Profile'),
          }}
        />
        <RootStack.Screen
          name="EnrollPersonaSetup"
          component={EnrollPersonaSetupScreen}
          options={{
            title: t('enrollPersona.setup.navTitle', 'Setup'),
            headerBackTitle: t('enrollPersona.navTitle', 'Add a role'),
          }}
        />
        <RootStack.Screen
          name="EnrollPersonaRoleIntro"
          component={EnrollPersonaRoleIntroScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <RootStack.Screen
          name="EnrollPersonaSuccess"
          component={EnrollPersonaSuccessScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <RootStack.Screen
          name="BusinessMerchantAgreement"
          component={BusinessMerchantAgreementScreen}
          options={{
            title: t('business.verification.agreementTitle', 'Merchant agreement'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessSetupStepSuccess"
          component={BusinessSetupStepSuccessScreen}
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        <RootStack.Screen
          name="BusinessConfigurePayments"
          component={ConfigurePaymentsScreen}
          options={{
            title: t('payments.configureTitle', 'Payments'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessMobilePaymentPhones"
          component={UserMobilePaymentPhonesScreen}
          options={{
            title: t('mobilePaymentPhone.manageTitle', 'Mobile money numbers'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="Documents"
          component={DocumentsScreen}
          options={{
            title: t('nav.documents', 'Documents'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="Terms"
          component={TermsScreen}
          options={{
            title: t('nav.terms', 'Terms of Service'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="Privacy"
          component={PrivacyPolicyScreen}
          options={{
            title: t('nav.privacy', 'Privacy Policy'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="FAQ"
          component={FAQScreen}
          options={{
            title: t('nav.faq', 'FAQ'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="AssistantChat"
          component={AssistantChatScreen}
          options={{
            headerTitle: () => <AssistantHeaderTitle />,
            headerRight: () => (
              <AssistantHeaderRight onPress={() => store.assistant.clearChat()} />
            ),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessAccounts"
          component={UserAccountsScreen}
          options={{
            title: t('business.accounts.navTitle', 'Wallet'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="UserPurchaseCredits"
          component={UserPurchaseCreditsScreen}
          options={{ title: t('accounts.purchaseCredits.title', 'Store credits') }}
        />
        <RootStack.Screen
          name="UserPaymentPrograms"
          component={UserPaymentProgramsScreen}
          options={{ title: t('accounts.cashAdvance.title', 'Cash advance') }}
        />
        <RootStack.Screen
          name="CashAdvanceDrawSuccess"
          component={CashAdvanceDrawSuccessScreen}
          options={{
            title: t('accounts.cashAdvance.successTitle', 'Cash advance credited'),
            headerBackVisible: false,
            gestureEnabled: false,
          }}
        />
        <RootStack.Screen
          name="BusinessAiTokens"
          component={BusinessAiTokensScreen}
          options={{
            title: t('business.tokens.navTitle', 'AI tokens'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessGiftAiTokens"
          component={BusinessGiftAiTokensScreen}
          options={{
            title: t('business.tokens.gift.title', 'Gift AI tokens'),
            headerBackTitle: t('business.tokens.navTitle', 'AI tokens'),
          }}
        />
        <RootStack.Screen
          name="AdminBoostBusinessPicker"
          component={AdminBoostBusinessPickerScreen}
          options={{ title: t('admin.boostBusiness.title', 'Boost a business') }}
        />
        <RootStack.Screen
          name="BusinessBoosts"
          component={BusinessBoostsScreen}
          options={{ title: t('business.boosts.nav.list', 'My boosts') }}
        />
        <RootStack.Screen
          name="BusinessBoostCreate"
          component={BusinessBoostCreateScreen}
          options={{ title: t('business.boosts.nav.create', 'New boost') }}
        />
        <RootStack.Screen
          name="BusinessBoostDetail"
          component={BusinessBoostDetailScreen}
          options={{ title: t('business.boosts.nav.detail', 'Your boost') }}
        />
        <RootStack.Screen
          name="BusinessReelAiTokens"
          component={BusinessReelAiTokensScreen}
          options={{
            title: t('business.reels.tokens.navTitle', 'AI reel tokens'),
            headerBackTitle: t('business.tabs.reels', 'Reels'),
          }}
        />
        <RootStack.Screen
          name="BusinessAddReel"
          component={BusinessAddReelScreen}
          options={{
            title: t('business.reels.add.title', 'Add reel'),
            headerShown: false,
          }}
        />
        <RootStack.Screen
          name="BusinessMyReels"
          component={BusinessMyReelsScreen}
          options={{
            title: t('business.reels.mine.navTitle', 'My reels'),
            headerBackTitle: t('business.tabs.reels', 'Reels'),
          }}
        />
        <RootStack.Screen
          name="BusinessReelAiSubmitted"
          component={BusinessReelAiSubmittedScreen}
          options={{
            title: t('business.reels.submitted.navTitle', 'Reel started'),
            headerBackVisible: false,
            headerLeft: () => null,
            gestureEnabled: false,
          }}
        />
        <RootStack.Screen
          name="BusinessReelUploadSubmitted"
          component={BusinessReelUploadSubmittedScreen}
          options={{
            title: t('business.reels.uploadSubmitted.navTitle', 'Reel submitted'),
            headerBackVisible: false,
            headerLeft: () => null,
            gestureEnabled: false,
          }}
        />
        <RootStack.Screen
          name="BusinessClientCities"
          component={BusinessClientCitiesScreen}
          options={{
            title: t('business.clientCities.navTitle', 'Where your clients are from'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="BusinessInsights"
          component={BusinessInsightsScreen}
          options={{
            title: t('business.insights.navTitle', 'Store insights'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="StoresList"
          component={StoresListScreen}
          options={{
            title: t('stores.listTitle', 'Store locations'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="StoreDetail"
          component={StoreDetailScreen}
          options={{
            title: t('stores.detailTitle', 'Store'),
            headerBackTitle: t('stores.listTitle', 'Store locations'),
          }}
        />
        <RootStack.Screen
          name="RestaurantMenu"
          component={RestaurantMenuScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="Messages"
          component={MessagesScreen}
          options={{
            title: t('nav.messages', 'Messages'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="ThreadDetail"
          component={ThreadDetailScreen}
          options={{
            headerShown: false,
            title: t('nav.messages', 'Messages'),
          }}
        />
        <RootStack.Screen
          name="ItemConversation"
          component={ItemConversationScreen}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="SupportTickets"
          component={SupportTicketsScreen}
          options={{
            title: t('nav.supportTickets', 'My tickets'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="NotificationPermission"
          component={NotificationPermissionScreen}
          options={{
            title: t('notifications.permission.title', 'Stay in the loop'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
        <RootStack.Screen
          name="NotificationsCenter"
          component={NotificationsScreen}
          options={{
            title: t('notifications.center.title', 'Notifications'),
            headerBackTitle: t('business.tabs.dashboard', 'Dashboard'),
          }}
        />
      </RootStack.Navigator>
    </View>
    </OwnerOrdersApiProvider>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
});
