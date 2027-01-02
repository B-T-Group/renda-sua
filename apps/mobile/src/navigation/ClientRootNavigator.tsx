import React, { useEffect } from 'react';
import { takePendingRentalRequest } from '../utils/pendingRentalRequest';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { observer } from 'mobx-react-lite';
import { useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { HeaderSettingsButton } from '../components/common/HeaderSettingsButton';
import { useTheme } from '../contexts/ThemeContext';

import ClientBrowseHomeScreen from '../screens/client/ClientBrowseHomeScreen';
import ClientCatalogSearchScreen from '../screens/client/ClientCatalogSearchScreen';
import ClientOrdersScreen from '../screens/client/ClientOrdersScreen';
import ClientRentalsTabScreen from '../screens/client/ClientRentalsTabScreen';
import SearchScreen from '../screens/shared/SearchScreen';
import ClientMenuTabScreen from '../screens/client/ClientMenuTabScreen';
import ReelsFeedScreen from '../screens/shared/ReelsFeedScreen';
import { ReelsTabIcon } from '../components/reels/ReelsTabIcon';
import ManageRecipientsScreen from '../screens/client/ManageRecipientsScreen';
import ProfileScreen from '../screens/shared/ProfileScreen';
import MyRatingsScreen from '../screens/shared/MyRatingsScreen';
import UserLikesScreen from '../screens/shared/UserLikesScreen';
import FollowingStoresScreen from '../screens/client/FollowingStoresScreen';
import ClientProductInterestScreen from '../screens/client/ClientProductInterestScreen';
import ProductInterestSuccessScreen from '../screens/client/ProductInterestSuccessScreen';
import ClientExportOrdersScreen from '../screens/client/ClientExportOrdersScreen';
import ClientExportOrderDetailScreen from '../screens/client/ClientExportOrderDetailScreen';
import ExportOrderSubmittedScreen from '../screens/client/ExportOrderSubmittedScreen';
import SavedAccountsScreen from '../screens/shared/SavedAccountsScreen';
import DeliveryConfirmScreen from '../screens/client/DeliveryConfirmScreen';
import AccountManagementScreen from '../screens/shared/AccountManagementScreen';
import DocumentsScreen from '../screens/shared/DocumentsScreen';
import TermsScreen from '../screens/shared/TermsScreen';
import PrivacyPolicyScreen from '../screens/shared/PrivacyPolicyScreen';
import FAQScreen from '../screens/shared/FAQScreen';
import AssistantChatScreen from '../screens/shared/AssistantChatScreen';
import { AssistantLauncherHost } from '../components/assistant/launcher/AssistantLauncherHost';
import { markLauncherInteraction } from '../components/assistant/launcher/launcherSignals';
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
import NotificationPreferencesScreen from '../screens/shared/NotificationPreferencesScreen';
import InventoryItemDetailScreen from '../screens/shared/InventoryItemDetailScreen';
import CollectionDetailScreen from '../screens/shared/CollectionDetailScreen';
import CategoriesBrowseScreen from '../screens/shared/CategoriesBrowseScreen';
import StoresListScreen from '../screens/shared/StoresListScreen';
import StoreDetailScreen from '../screens/shared/StoreDetailScreen';
import RestaurantMenuScreen from '../screens/shared/RestaurantMenuScreen';
import ExportSellersScreen from '../screens/shared/ExportSellersScreen';
import ExportSellerScreen from '../screens/shared/ExportSellerScreen';
import PlaceOrderScreen from '../screens/client/PlaceOrderScreen';
import OrderPlacedSuccessScreen from '../screens/client/OrderPlacedSuccessScreen';
import MobileMoneyAwaitingPaymentScreen from '../screens/client/MobileMoneyAwaitingPaymentScreen';
import CartScreen from '../screens/shared/CartScreen';
import CartCheckoutScreen from '../screens/client/CartCheckoutScreen';
import ClientOrderDetailScreen from '../screens/client/ClientOrderDetailScreen';
import UserOrderMessagesScreen from '../screens/shared/UserOrderMessagesScreen';
import UserAccountsScreen from '../screens/shared/UserAccountsScreen';
import UserPaymentProgramsScreen from '../screens/shared/UserPaymentProgramsScreen';
import UserPurchaseCreditsScreen from '../screens/shared/UserPurchaseCreditsScreen';
import CashAdvanceDrawSuccessScreen from '../screens/shared/CashAdvanceDrawSuccessScreen';
import RentalListingDetailScreen from '../screens/shared/RentalListingDetailScreen';
import RentalRequestScreen from '../screens/shared/RentalRequestScreen';
import ModifyRentalRequestScreen from '../screens/client/ModifyRentalRequestScreen';
import RentalRequestSubmittedScreen from '../screens/client/RentalRequestSubmittedScreen';
import RentalReservedScreen from '../screens/client/RentalReservedScreen';
import ClientMyRentalsScreen from '../screens/client/ClientMyRentalsScreen';
import RentalBookingDetailScreen from '../screens/client/RentalBookingDetailScreen';
import ClientInspectionScreen from '../screens/client/ClientInspectionScreen';
import RentalRateBookingScreen from '../screens/client/RentalRateBookingScreen';
import { EnrollPersonaExplainScreen } from '../screens/shared/enroll/EnrollPersonaExplainScreen';
import { EnrollPersonaSetupScreen } from '../screens/shared/enroll/EnrollPersonaSetupScreen';
import { EnrollPersonaSuccessScreen } from '../screens/shared/enroll/EnrollPersonaSuccessScreen';
import { EnrollPersonaRoleIntroScreen } from '../screens/shared/enroll/EnrollPersonaRoleIntroScreen';
import { useStore } from '../stores/RootStore';
import { useMyRentalsTodoCount, useResumePendingMyRentals } from '../hooks/useMyRentalsLandingEntry';
import { usePersonaAttentionBadge } from '../hooks/usePersonaAttentionBadge';
import { useAppIconBadge } from '../hooks/useAppIconBadge';
import useCheckNotificationPermissionOnStart from '../hooks/useCheckNotificationPermissionOnStart';
import type { ClientMainTabParamList, ClientRootStackParamList, PlaceOrderParams } from './types';
import {
  TabBarIconContent,
  useFloatingTabBarSafeAreaInsets,
  useTabBarScreenOptions,
} from './tabBarGeometry';
import {
  FloatingTabBarVisibilityProvider,
  renderFloatingAnimatedTabBar,
} from './floatingTabBarVisibility';
import { useClientFlags } from '../contexts/ClientFlagsContext';
import { ClientRentalsTabCountContext } from './clientRentalsTabCount';
import { clientTabOrder, type ClientTabId } from './clientTabOrder';
import { trackRentalsClientTabTap } from '../utils/rentals/clientRentalsTabAnalytics';
import { myRentalsEntrySegment } from '../utils/rentals/myRentalsEntry';

const ClientTab = createBottomTabNavigator<ClientMainTabParamList>();
const ClientRootStack = createNativeStackNavigator<ClientRootStackParamList>();

function clientTabScreens(input: {
  t: TFunction;
  badgeColor: string;
  rentalsBadgeColor: string;
  attentionBadgeCount: number;
  rentalsBadge: string | null;
  todoCount: number;
}): Record<ClientTabId, React.ReactElement> {
  const home = input.t('nav.clientTabs.home', 'Home');
  const search = input.t('nav.clientTabs.search', 'Search');
  const reels = input.t('nav.clientTabs.reels', 'Reels');
  const rentals = input.t('nav.clientTabs.rentals', 'Rentals');
  const orders = input.t('nav.clientTabs.orders', 'Orders');
  const account = input.t('nav.tabs.account', 'Account');
  return {
    ClientBrowse: (
      <ClientTab.Screen
        key="ClientBrowse"
        name="ClientBrowse"
        component={ClientBrowseHomeScreen}
        options={{
          tabBarLabel: home,
          tabBarAccessibilityLabel: home,
          tabBarBadge: input.attentionBadgeCount > 0 ? input.attentionBadgeCount : undefined,
          tabBarBadgeStyle: { backgroundColor: input.badgeColor, fontSize: 10 },
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={home}>
              <MaterialCommunityIcons name={focused ? 'shopping' : 'shopping-outline'} size={24} color={color} />
            </TabBarIconContent>
          ),
        }}
      />
    ),
    ClientSearch: (
      <ClientTab.Screen
        key="ClientSearch"
        name="ClientSearch"
        component={SearchScreen}
        options={{
          tabBarLabel: search,
          tabBarAccessibilityLabel: search,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={search}>
              <MaterialCommunityIcons name="magnify" size={24} color={color} />
            </TabBarIconContent>
          ),
        }}
      />
    ),
    ClientReels: (
      <ClientTab.Screen
        key="ClientReels"
        name="ClientReels"
        component={ReelsFeedScreen}
        options={{
          tabBarLabel: reels,
          tabBarAccessibilityLabel: reels,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={reels}>
              <ReelsTabIcon color={color} size={30} />
            </TabBarIconContent>
          ),
        }}
      />
    ),
    ClientRentals: (
      <ClientTab.Screen
        key="ClientRentals"
        name="ClientRentals"
        component={ClientRentalsTabScreen}
        listeners={({ navigation }) => ({
          tabPress: () => {
            const segment = myRentalsEntrySegment(input.todoCount);
            navigation.setParams({ segment });
            trackRentalsClientTabTap({ segment, todoCount: input.todoCount });
          },
        })}
        options={{
          tabBarLabel: rentals,
          tabBarAccessibilityLabel: rentals,
          tabBarBadge: input.rentalsBadge ?? undefined,
          tabBarBadgeStyle: { backgroundColor: input.rentalsBadgeColor, fontSize: 10 },
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={rentals}>
              <MaterialCommunityIcons
                name={focused ? 'calendar-check' : 'calendar-check-outline'}
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
        }}
      />
    ),
    ClientOrders: (
      <ClientTab.Screen
        key="ClientOrders"
        name="ClientOrders"
        component={ClientOrdersScreen}
        options={{
          tabBarLabel: orders,
          tabBarAccessibilityLabel: orders,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={orders}>
              <MaterialCommunityIcons
                name={focused ? 'clipboard-text' : 'clipboard-text-outline'}
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
        }}
      />
    ),
    ClientMenu: (
      <ClientTab.Screen
        key="ClientMenu"
        name="ClientMenu"
        component={ClientMenuTabScreen}
        options={{
          tabBarLabel: account,
          tabBarAccessibilityLabel: account,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={account}>
              <MaterialCommunityIcons name={focused ? 'account' : 'account-outline'} size={24} color={color} />
            </TabBarIconContent>
          ),
        }}
      />
    ),
  };
}

export type { ClientAppNavScreen, ClientMainTabParamList, ClientRootStackParamList } from './types';

function deferWithCancel(run: () => void): { cancel: () => void } {
  let cancelled = false;
  const id = setTimeout(() => {
    if (!cancelled) run();
  }, 0);
  return {
    cancel() {
      cancelled = true;
      clearTimeout(id);
    },
  };
}

const ClientMainTabsScreen = observer(function ClientMainTabsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { flags } = useClientFlags();
  const tabBarScreenOptions = useTabBarScreenOptions({
    floatingHosted: flags.floating_nav_enabled,
  });
  const floatingSafeAreaInsets = useFloatingTabBarSafeAreaInsets();
  const navigation = useNavigation();
  const { auth, persona } = useStore();
  void auth.postAuthResumeInventoryItemId;
  void auth.postAuthResumeInventoryDetailId;
  void auth.postAuthResumeCartCheckout;
  void persona.activePersona;

  const { totalCount: attentionBadgeCount, appIconBadgeCount } = usePersonaAttentionBadge(
    persona.activePersona === 'client' ? 'client' : null
  );
  useAppIconBadge(appIconBadgeCount);
  useCheckNotificationPermissionOnStart();
  useResumePendingMyRentals(persona.activePersona === 'client');
  useResumePendingRentalRequest(persona.activePersona === 'client', navigation);
  const rentalsTodo = useMyRentalsTodoCount(
    flags.rentals_client_tab_enabled,
    persona.activePersona === 'client'
  );
  const tabOrder = clientTabOrder({
    reelsEnabled: flags.reels_enabled,
    rentalsTabEnabled: flags.rentals_client_tab_enabled,
  });

  useEffect(() => {
    if (persona.activePersona !== 'client') return;

    if (auth.postAuthResumeCartCheckout) {
      const task = deferWithCancel(() => {
        const shouldOpenCartCheckout = auth.consumePostAuthResumeForCartCheckout();
        if (!shouldOpenCartCheckout) return;
        const stackNav = navigation.getParent() ?? navigation;
        (stackNav as { navigate: (name: string) => void }).navigate('CartCheckout');
      });
      return () => task.cancel();
    }

    if (auth.postAuthResumeInventoryDetailId?.trim()) {
      const task = deferWithCancel(() => {
        const id = auth.consumePostAuthResumeForInventoryDetail();
        if (!id) return;
        const stackNav = navigation.getParent() ?? navigation;
        (
          stackNav as {
            navigate: (
              name: string,
              params: { inventoryItemId: string }
            ) => void;
          }
        ).navigate('InventoryItemDetail', { inventoryItemId: id });
      });
      return () => task.cancel();
    }

    if (!auth.postAuthResumeInventoryItemId?.trim()) return;

    const task = deferWithCancel(() => {
      const resume = auth.consumePostAuthResumeForInventoryItem();
      if (!resume) return;
      const stackNav = navigation.getParent() ?? navigation;
      (stackNav as { navigate: (name: string, params: PlaceOrderParams) => void }).navigate('PlaceOrder', {
        inventoryItemId: resume.id,
        quantity: resume.quantity,
      });
    });
    return () => task.cancel();
  }, [
    auth,
    navigation,
    persona.activePersona,
    auth.postAuthResumeCartCheckout,
    auth.postAuthResumeInventoryDetailId,
    auth.postAuthResumeInventoryItemId,
  ]);

  const screens = clientTabScreens({
    t,
    badgeColor: colors.error.main,
    rentalsBadgeColor: colors.primary.main,
    attentionBadgeCount,
    rentalsBadge: rentalsTodo.badge,
    todoCount: rentalsTodo.todoCount,
  });

  return (
    <ClientRentalsTabCountContext.Provider value={rentalsTodo.todoCount}>
      <FloatingTabBarVisibilityProvider>
        <ClientTab.Navigator
          initialRouteName="ClientBrowse"
          safeAreaInsets={floatingSafeAreaInsets}
          tabBar={flags.floating_nav_enabled ? renderFloatingAnimatedTabBar : undefined}
          screenOptions={tabBarScreenOptions}
        >
          {tabOrder.map((id) => screens[id])}
        </ClientTab.Navigator>
      </FloatingTabBarVisibilityProvider>
    </ClientRentalsTabCountContext.Provider>
  );
});

export function ClientRootNavigator() {
  const { colors, typography } = useTheme();
  const { t } = useTranslation();
  const store = useStore();
  return (
    <View style={styles.flex} onTouchStart={onRootTouch}>
      <ClientRootStack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.pageBackground },
          headerTintColor: colors.text.primary,
          headerTitleStyle: typography.h6,
          headerShadowVisible: false,
        }}
      >
        <ClientRootStack.Screen
          name="ClientMainTabs"
          component={ClientMainTabsScreen}
          options={{
            headerShown: false,
            title: t('client.placeOrder.successScreen.backToHome', 'Home'),
          }}
        />
        <ClientRootStack.Screen
          name="ClientCatalogSearch"
          component={ClientCatalogSearchScreen}
          options={{ headerShown: false, title: t('nav.clientTabs.search', 'Search') }}
        />
        <ClientRootStack.Screen
          name="CategoriesBrowse"
          component={CategoriesBrowseScreen}
          options={{
            title: t('client.browse.categoriesTitle', 'Categories'),
            headerBackTitle: t('public.items.detail.browseMore', 'Browse more items'),
          }}
        />
        <ClientRootStack.Screen
          name="CollectionDetail"
          component={CollectionDetailScreen}
          options={{
            title: t('collections.landing', 'Collection'),
            headerBackTitle: t('public.items.detail.browseMore', 'Browse more items'),
          }}
        />
        <ClientRootStack.Screen
          name="StoresList"
          component={StoresListScreen}
          options={{
            title: t('stores.listTitle', 'Store locations'),
            headerBackTitle: t('public.items.detail.browseMore', 'Browse more items'),
          }}
        />
        <ClientRootStack.Screen
          name="ExportSellers"
          component={ExportSellersScreen as never}
          options={{
            title: t('exportSellers.allTitle', 'All sellers'),
          }}
        />
        <ClientRootStack.Screen
          name="ExportSeller"
          component={ExportSellerScreen as never}
          options={{
            title: t('exportSellers.title', 'Sellers'),
          }}
        />
        <ClientRootStack.Screen
          name="StoreDetail"
          component={StoreDetailScreen}
          options={{
            title: t('stores.detailTitle', 'Store'),
            headerBackTitle: t('stores.listTitle', 'Store locations'),
          }}
        />
        <ClientRootStack.Screen
          name="RestaurantMenu"
          component={RestaurantMenuScreen}
          options={{ headerShown: false }}
        />
        <ClientRootStack.Screen
          name="InventoryItemDetail"
          component={InventoryItemDetailScreen}
          options={{
            title: t('public.items.detail.navTitle', 'Item'),
            headerBackTitle: t('public.items.detail.browseMore', 'Browse more items'),
          }}
        />
        <ClientRootStack.Screen
          name="PlaceOrder"
          component={PlaceOrderScreen}
          options={{
            title: t('client.placeOrder.title', 'Place order'),
            headerBackTitle: t('public.items.detail.browseMore', 'Browse more items'),
          }}
        />
        <ClientRootStack.Screen
          name="Cart"
          component={CartScreen}
          options={{
            title: t('cart.title', 'Cart'),
            headerBackTitle: t('public.items.detail.browseMore', 'Browse more items'),
          }}
        />
        <ClientRootStack.Screen
          name="CartCheckout"
          component={CartCheckoutScreen}
          options={{
            title: t('checkout.title', 'Checkout'),
            headerBackTitle: t('cart.title', 'Cart'),
          }}
        />
        <ClientRootStack.Screen
          name="OrderPlacedSuccess"
          component={OrderPlacedSuccessScreen}
          options={{
            title: t('client.placeOrder.successScreen.navTitle', 'Order placed'),
            headerBackVisible: false,
            gestureEnabled: false,
          }}
        />
        <ClientRootStack.Screen
          name="MobileMoneyAwaitingPayment"
          component={MobileMoneyAwaitingPaymentScreen}
          options={{
            title: t('orders.momoAwaiting.navTitle', 'Approve payment'),
          }}
        />
        <ClientRootStack.Screen
          name="OrderDetail"
          component={ClientOrderDetailScreen}
          options={{
            title: t('orders.detailScreenTitle', 'Order detail'),
            headerBackTitle: t('nav.clientTabs.orders', 'Orders'),
          }}
        />
        <ClientRootStack.Screen
          name="DeliveryConfirm"
          component={DeliveryConfirmScreen}
          options={{
            title: t('deliveryConfirm.navTitle', 'Confirm delivery'),
            headerBackTitle: t('orders.detailScreenTitle', 'Order detail'),
          }}
        />
        <ClientRootStack.Screen
          name="OrderMessages"
          component={UserOrderMessagesScreen}
          options={{
            title: t('messages.orderMessages', 'Order messages'),
            headerBackTitle: t('orders.detailScreenTitle', 'Order detail'),
          }}
        />
        <ClientRootStack.Screen
          name="RentalListingDetail"
          component={RentalListingDetailScreen}
          options={{
            title: t('rentals.title', 'Rentals'),
            headerBackTitle: t('nav.clientTabs.rentals', 'Rentals'),
          }}
        />
        <ClientRootStack.Screen
          name="RentalRequest"
          component={RentalRequestScreen}
          options={{ headerShown: false, title: t('rentals.requestRental', 'Request dates') }}
        />
        <ClientRootStack.Screen
          name="ModifyRentalRequest"
          component={ModifyRentalRequestScreen}
          options={{ headerShown: false, title: t('rentals.modify.title', 'Modify request') }}
        />
        <ClientRootStack.Screen
          name="RentalRequestSubmitted"
          component={RentalRequestSubmittedScreen}
          options={{
            title: t('rentals.requestSubmitted.pageTitle', 'Request sent'),
            headerBackVisible: false,
            gestureEnabled: false,
          }}
        />
        <ClientRootStack.Screen
          name="RentalReserved"
          component={RentalReservedScreen}
          options={{
            title: t('rentals.reserved.pageTitle', 'Reserved'),
            headerBackVisible: false,
            gestureEnabled: false,
          }}
        />
        <ClientRootStack.Screen
          name="ClientMyRentals"
          component={ClientMyRentalsScreen}
          options={{
            headerShown: false,
            title: t('client.rentals.tabMyRentals', 'My rentals'),
          }}
        />
        <ClientRootStack.Screen
          name="RentalBookingDetail"
          component={RentalBookingDetailScreen}
          options={{
            title: t('rentals.title', 'Rentals'),
            headerBackTitle: t('client.rentals.tabMyRentals', 'My rentals'),
            headerRight: () => <HeaderSettingsButton />,
          }}
        />
        <ClientRootStack.Screen
          name="ClientInspection"
          component={ClientInspectionScreen}
          options={{
            title: t('rentalInspection.reviewTitle', 'Review item condition'),
            headerBackTitle: t('rentals.title', 'Rentals'),
          }}
        />
        <ClientRootStack.Screen
          name="RentalRateBooking"
          component={RentalRateBookingScreen}
          options={{
            title: t('client.rentals.rateRental', 'Rate this rental'),
            headerBackTitle: t('common.back', 'Back'),
          }}
        />
        <ClientRootStack.Screen
          name="ClientAccounts"
          component={UserAccountsScreen}
          options={{ title: t('client.accounts.navTitle', 'Wallet') }}
        />
        <ClientRootStack.Screen
          name="UserPurchaseCredits"
          component={UserPurchaseCreditsScreen}
          options={{ title: t('accounts.purchaseCredits.title', 'Store credits') }}
        />
        <ClientRootStack.Screen
          name="UserPaymentPrograms"
          component={UserPaymentProgramsScreen}
          options={{ title: t('accounts.cashAdvance.title', 'Cash advance') }}
        />
        <ClientRootStack.Screen
          name="CashAdvanceDrawSuccess"
          component={CashAdvanceDrawSuccessScreen}
          options={{
            title: t('accounts.cashAdvance.successTitle', 'Cash advance credited'),
            headerBackVisible: false,
            gestureEnabled: false,
          }}
        />
        <ClientRootStack.Screen name="Profile" component={ProfileScreen} options={{ title: t('nav.profile', 'Profile') }} />
        <ClientRootStack.Screen
          name="MyRatings"
          component={MyRatingsScreen}
          options={{ title: t('rating.myRatingsTitle', 'My ratings') }}
        />
        <ClientRootStack.Screen
          name="ManageRecipients"
          component={ManageRecipientsScreen}
          options={{ title: t('nav.manageRecipients', 'Saved Recipients') }}
        />
        <ClientRootStack.Screen
          name="UserLikes"
          component={UserLikesScreen}
          options={{ title: t('items.likes.title', 'Your favorites') }}
        />
        <ClientRootStack.Screen
          name="FollowingStores"
          component={FollowingStoresScreen}
          options={{ title: t('client.following.title', 'Following') }}
        />
        <ClientRootStack.Screen
          name="ClientProductInterest"
          component={ClientProductInterestScreen}
          options={{
            title: t('productInterest.clientTitle', 'My interest requests'),
          }}
        />
        <ClientRootStack.Screen
          name="ClientExportOrders"
          component={ClientExportOrdersScreen}
          options={{ title: t('exportOrders.myOrders', 'My export orders') }}
        />
        <ClientRootStack.Screen
          name="ClientExportOrderDetail"
          component={ClientExportOrderDetailScreen}
          options={{ title: t('exportOrders.myOrders', 'My export orders') }}
        />
        <ClientRootStack.Screen
          name="ExportOrderSubmitted"
          component={ExportOrderSubmittedScreen}
          options={{ title: t('exportOrders.submitted.title', 'Request received') }}
        />
        <ClientRootStack.Screen
          name="ProductInterestSuccess"
          component={ProductInterestSuccessScreen}
          options={{
            title: t(
              'productInterest.successScreen.navTitle',
              'Interest submitted'
            ),
          }}
        />
        <ClientRootStack.Screen
          name="NotificationPreferences"
          component={NotificationPreferencesScreen}
          options={{
            title: t('notifications.preferences.title', 'Notification preferences'),
          }}
        />
        <ClientRootStack.Screen
          name="SavedAccounts"
          component={SavedAccountsScreen}
          options={{ headerShown: false }}
        />
        <ClientRootStack.Screen
          name="AccountManagement"
          component={AccountManagementScreen}
          options={{ headerShown: false }}
        />
        <ClientRootStack.Screen
          name="EnrollPersonaExplain"
          component={EnrollPersonaExplainScreen}
          options={{ title: t('enrollPersona.navTitle', 'Add a role') }}
        />
        <ClientRootStack.Screen
          name="EnrollPersonaSetup"
          component={EnrollPersonaSetupScreen}
          options={{ title: t('enrollPersona.setup.navTitle', 'Setup') }}
        />
        <ClientRootStack.Screen
          name="EnrollPersonaRoleIntro"
          component={EnrollPersonaRoleIntroScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <ClientRootStack.Screen
          name="EnrollPersonaSuccess"
          component={EnrollPersonaSuccessScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <ClientRootStack.Screen name="Documents" component={DocumentsScreen} options={{ title: 'Documents' }} />
        <ClientRootStack.Screen name="Terms" component={TermsScreen} options={{ title: 'Conditions de service' }} />
        <ClientRootStack.Screen
          name="Privacy"
          component={PrivacyPolicyScreen}
          options={{ title: 'Privacy Policy' }}
        />
        <ClientRootStack.Screen name="FAQ" component={FAQScreen} options={{ title: 'FAQ' }} />
        <ClientRootStack.Screen
          name="AssistantChat"
          component={AssistantChatScreen}
          options={{
            headerTitle: () => <AssistantHeaderTitle />,
            headerRight: () => (
              <AssistantHeaderRight onPress={() => store.assistant.clearChat()} />
            ),
          }}
        />
        <ClientRootStack.Screen name="Messages" component={MessagesScreen} options={{ title: 'Messages' }} />
        <ClientRootStack.Screen name="ThreadDetail" component={ThreadDetailScreen} options={{ headerShown: false }} />
        <ClientRootStack.Screen name="ItemConversation" component={ItemConversationScreen} options={{ headerShown: false }} />
        <ClientRootStack.Screen name="SupportTickets" component={SupportTicketsScreen} options={{ title: 'Mes tickets' }} />
        <ClientRootStack.Screen
          name="NotificationPermission"
          component={NotificationPermissionScreen}
          options={{ title: t('notifications.permission.title', 'Stay in the loop') }}
        />
        <ClientRootStack.Screen
          name="NotificationsCenter"
          component={NotificationsScreen}
          options={{ title: 'Notifications' }}
        />
      </ClientRootStack.Navigator>
      {/* #451: floating Renda launcher (flag assistant_launcher_v1; renders nothing when off). */}
      <AssistantLauncherHost persona="client" />
    </View>
  );
}

/** Feeds the launcher's 20 s settle / attention idle; cheap (throttled, no re-render here). */
const onRootTouch = () => markLauncherInteraction();

const styles = StyleSheet.create({ flex: { flex: 1 } });

function useResumePendingRentalRequest(
  isClient: boolean,
  navigation: { getParent?: () => unknown }
): void {
  useEffect(() => {
    if (!isClient) return;
    const pending = takePendingRentalRequest();
    if (!pending) return;
    const stackNav = (navigation.getParent?.() ?? navigation) as {
      navigate: (name: string, params?: object) => void;
    };
    stackNav.navigate('RentalListingDetail', { ...pending, openRequest: true });
  }, [isClient, navigation]);
}
