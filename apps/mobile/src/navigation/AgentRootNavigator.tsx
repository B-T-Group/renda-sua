import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { observer } from 'mobx-react-lite';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NavigatorScreenParams, StackActions } from '@react-navigation/native';
import { useTheme } from '../contexts/ThemeContext';
import { useStore } from '../stores/RootStore';
import { PersonaQuickSwitch } from '../components/persona/PersonaQuickSwitch';

import HomeScreen from '../screens/agent/HomeScreen';
import OpenOrdersScreen from '../screens/agent/OpenOrdersScreen';
import OrdersScreen from '../screens/agent/OrdersScreen';
import AgentOrderDetailScreen from '../screens/agent/AgentOrderDetailScreen';
import UserOrderMessagesScreen from '../screens/shared/UserOrderMessagesScreen';
import EarningsScreen from '../screens/agent/EarningsScreen';
import AgentBusinessReferralScreen from '../screens/agent/AgentBusinessReferralScreen';
import AgentBusinessesHubScreen from '../screens/agent/AgentBusinessesHubScreen';
import DedicatedHubScreen from '../screens/agent/DedicatedHubScreen';
import DedicatedOpportunityDetailScreen from '../screens/agent/DedicatedOpportunityDetailScreen';
import ProfileScreen from '../screens/shared/ProfileScreen';
import MyRatingsScreen from '../screens/shared/MyRatingsScreen';
import NotificationPreferencesScreen from '../screens/shared/NotificationPreferencesScreen';
import AgentAvailabilityScreen from '../screens/agent/AgentAvailabilityScreen';
import SavedAccountsScreen from '../screens/shared/SavedAccountsScreen';
import AccountManagementScreen from '../screens/shared/AccountManagementScreen';
import DocumentsScreen from '../screens/shared/DocumentsScreen';
import AgentAgreementScreen from '../screens/agent/AgentAgreementScreen';
import MenuTabScreen from '../screens/agent/MenuTabScreen';
import AgentPayScreen from '../screens/agent/AgentPayScreen';
import ConfigurePaymentsScreen from '../screens/shared/ConfigurePaymentsScreen';
import UserMobilePaymentPhonesScreen from '../screens/shared/UserMobilePaymentPhonesScreen';
import TermsScreen from '../screens/shared/TermsScreen';
import PrivacyPolicyScreen from '../screens/shared/PrivacyPolicyScreen';
import FAQScreen from '../screens/shared/FAQScreen';
import AssistantChatScreen from '../screens/shared/AssistantChatScreen';
import {
  AssistantHeaderTitle,
  AssistantHeaderRight,
} from '../components/assistant/AssistantHeaderComponents';
import { AssistantLauncherHost } from '../components/assistant/launcher/AssistantLauncherHost';
import { markLauncherInteraction } from '../components/assistant/launcher/launcherSignals';
import MessagesScreen from '../screens/shared/MessagesScreen';
import ThreadDetailScreen from '../screens/shared/ThreadDetailScreen';
import SupportTicketsScreen from '../screens/shared/SupportTicketsScreen';
import NotificationsScreen from '../screens/shared/NotificationsScreen';
import NotificationPermissionScreen from '../screens/shared/NotificationPermissionScreen';
import AgentLocationTrackingScreen from '../screens/agent/AgentLocationTrackingScreen';
import UserAccountsScreen from '../screens/shared/UserAccountsScreen';
import UserPaymentProgramsScreen from '../screens/shared/UserPaymentProgramsScreen';
import PaymentScheduleDetailScreen from '../screens/shared/PaymentScheduleDetailScreen';
import UserPurchaseCreditsScreen from '../screens/shared/UserPurchaseCreditsScreen';
import CashAdvanceDrawSuccessScreen from '../screens/shared/CashAdvanceDrawSuccessScreen';
import StoresListScreen from '../screens/shared/StoresListScreen';
import StoreDetailScreen from '../screens/shared/StoreDetailScreen';
import { EnrollPersonaExplainScreen } from '../screens/shared/enroll/EnrollPersonaExplainScreen';
import { EnrollPersonaSetupScreen } from '../screens/shared/enroll/EnrollPersonaSetupScreen';
import { EnrollPersonaSuccessScreen } from '../screens/shared/enroll/EnrollPersonaSuccessScreen';
import { EnrollPersonaRoleIntroScreen } from '../screens/shared/enroll/EnrollPersonaRoleIntroScreen';
import { AgentStatusBar } from '../components/agent/AgentStatusBar';
import { PersistentActiveDeliveryHeader } from '../components/agent/PersistentActiveDeliveryHeader';
import { useAgentEarnFlowCovering } from '../utils/agentEarnFlowChrome';
import { AgentHomeFocusProvider } from '../contexts/AgentHomeFocusContext';
import ClaimAwaitingPaymentScreen from '../screens/agent/ClaimAwaitingPaymentScreen';
import type { CashAdvanceDrawSuccessParams, ClaimAwaitingPaymentParams, EnrollPersonaParams } from './types';
import {
  TabBarIconContent,
  useFloatingTabBarSafeAreaInsets,
  useTabBarScreenOptions,
} from './tabBarGeometry';

import { usePersonaAttentionBadge } from '../hooks/usePersonaAttentionBadge';
import { useAppIconBadge } from '../hooks/useAppIconBadge';
import useCheckNotificationPermissionOnStart from '../hooks/useCheckNotificationPermissionOnStart';

import { useAgentEntryGate } from '../hooks/useAgentContractStatus';
import { useAgentFocus } from '../hooks/useAgentFocus';
import { useAgentActiveDelivery } from '../contexts/AgentActiveDeliveryContext';
import { showsBusinessesTab, showsDeliveryTabs } from '../utils/agentHomeMode';
import type { OrdersStackParamList } from '../screens/shared/orderDetail/types';
const OrdersStack = createNativeStackNavigator<OrdersStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

export type PayTabParams = { segment?: 'commissions' | 'deliveries' | 'objectives' | 'wallet' };

export type MainTabParamList = {
  Dashboard: undefined;
  OpenOrders: undefined;
  Orders: NavigatorScreenParams<OrdersStackParamList> | undefined;
  Businesses: undefined;
  Pay: PayTabParams | undefined;
  Menu: undefined;
};

const RootStack = createNativeStackNavigator<AgentRootStackParamList>();

export type AgentRootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  ClaimAwaitingPayment: ClaimAwaitingPaymentParams;
  NotificationsCenter: undefined;
  NotificationPermission: undefined;
  DedicatedHub: { segment?: 'opportunities' | 'stores' } | undefined;
  DedicatedOpportunityDetail: { postingId: string };
  Earnings: undefined;
  AgentAccounts: undefined;
  UserPurchaseCredits: undefined;
  UserPaymentPrograms: undefined;
  PaymentScheduleDetail: { assignmentId: string };
  CashAdvanceDrawSuccess: CashAdvanceDrawSuccessParams;
  AgentBusinessReferral: undefined;
  AgentBusinessesHub: { tab?: 'dedicated' | 'referred' } | undefined;
  Profile: undefined;
  MyRatings: undefined;
  NotificationPreferences: undefined;
  AgentAvailability: undefined;
  SavedAccounts: { mode?: 'continue' | 'switch' };
  AccountManagement: undefined;
  ConfigurePayments: undefined;
  MobilePaymentPhones: undefined;
  Documents: undefined;
  AgentAgreement: undefined;
  Terms: undefined;
  Privacy: undefined;
  FAQ: undefined;
  AssistantChat: undefined;
  Messages: undefined;
  ThreadDetail: { threadId: string };
  SupportTickets:
    | { bookingNumber?: string; rentalBookingId?: string; create?: boolean }
    | undefined;
  AgentLocationTracking: undefined;
  StoresList: { partnersOnly?: boolean; businessId?: string } | undefined;
  StoreDetail: { businessId: string; previewMode?: boolean; foodOnly?: boolean };
  EnrollPersonaExplain: EnrollPersonaParams;
  EnrollPersonaSetup: EnrollPersonaParams;
  EnrollPersonaRoleIntro: EnrollPersonaParams;
  EnrollPersonaSuccess: EnrollPersonaParams;
};

/** @deprecated Use AgentRootStackParamList instead */
export type RootStackParamList = AgentRootStackParamList;

export type AgentMainTabParamList = MainTabParamList;

export type AgentAppNavScreen = keyof AgentRootStackParamList | keyof MainTabParamList;

function OrdersStackScreen() {
  const { colors, typography } = useTheme();
  return (
    <OrdersStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.pageBackground },
        headerTintColor: colors.text.primary,
        headerTitleStyle: typography.h6,
      }}
    >
      <OrdersStack.Screen name="OrdersList" component={OrdersScreen} options={{ title: 'Mes commandes' }} />
      <OrdersStack.Screen name="OrderDetail" component={AgentOrderDetailScreen} options={{ title: 'Détail commande' }} />
      <OrdersStack.Screen
        name="OrderMessages"
        component={UserOrderMessagesScreen}
        options={{ title: 'Messages commande' }}
      />
    </OrdersStack.Navigator>
  );
}

/** Prospecting-only agents get their referred businesses as a bottom tab. */
function BusinessesTabScreen(props: any) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.pageBackground }}>
      <Text variant="titleLarge" style={{ fontWeight: '700', paddingHorizontal: 16, paddingVertical: 8 }}>
        {t('nav.tabs.businesses', 'Businesses')}
      </Text>
      <AgentBusinessesHubScreen
        {...props}
        route={{ ...props.route, params: { tab: 'referred' } }}
      />
    </View>
  );
}

function MainTabsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const tabBarScreenOptions = useTabBarScreenOptions();
  const floatingSafeAreaInsets = useFloatingTabBarSafeAreaInsets();
  const { totalCount: attentionBadgeCount, appIconBadgeCount } = usePersonaAttentionBadge('agent');
  useAppIconBadge(appIconBadgeCount);
  useCheckNotificationPermissionOnStart();
  const { focus } = useAgentFocus(true);
  const { activeOrders } = useAgentActiveDelivery();
  const deliveryTabs = showsDeliveryTabs(focus, activeOrders.length);
  const businessesTab = showsBusinessesTab(focus);

  return (
    <Tab.Navigator
      initialRouteName="Dashboard"
      safeAreaInsets={floatingSafeAreaInsets}
      screenOptions={tabBarScreenOptions}
    >
      <Tab.Screen
        name="Dashboard"
        component={HomeScreen}
        options={{
          tabBarLabel: t('nav.tabs.dashboard', 'Accueil'),
          tabBarAccessibilityLabel: t('nav.tabs.dashboard', 'Accueil'),
          tabBarBadge: attentionBadgeCount > 0 ? attentionBadgeCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.error.main, fontSize: 10 },
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={t('nav.tabs.dashboard', 'Accueil')}>
              <MaterialCommunityIcons
                name={focused ? 'view-dashboard' : 'view-dashboard-outline'}
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
        }}
      />
      {deliveryTabs && focus !== 'commercial' ? (
      <Tab.Screen
        name="OpenOrders"
        component={OpenOrdersScreen}
        options={{
          tabBarLabel: t('nav.tabs.openOrders', 'Disponibles'),
          tabBarAccessibilityLabel: t('nav.tabs.openOrders', 'Disponibles'),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={t('nav.tabs.openOrders', 'Disponibles')}>
              <MaterialCommunityIcons name="package-variant" size={24} color={color} />
            </TabBarIconContent>
          ),
        }}
      />
      ) : null}
      {deliveryTabs ? (
      <Tab.Screen
        name="Orders"
        component={OrdersStackScreen}
        listeners={({ navigation }) => ({
          // Always land on the orders list when the tab is pressed, even when a
          // previously opened order detail was preserved in the nested stack.
          tabPress: (e) => {
            e.preventDefault();
            const state = navigation.getState();
            const ordersRoute = state.routes.find((r) => r.name === 'Orders');
            const nestedStack = ordersRoute?.state;
            if (nestedStack?.key && (nestedStack.index ?? 0) > 0) {
              navigation.dispatch({
                ...StackActions.popToTop(),
                target: nestedStack.key,
              });
            }
            navigation.navigate('Orders', { screen: 'OrdersList' });
          },
        })}
        options={{
          tabBarLabel: t('nav.tabs.orders', 'Actives'),
          tabBarAccessibilityLabel: t('nav.tabs.orders', 'Actives'),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={t('nav.tabs.orders', 'Actives')}>
              <MaterialCommunityIcons
                name={focused ? 'truck-delivery' : 'truck-delivery-outline'}
                size={24}
                color={color}
              />
            </TabBarIconContent>
          ),
        }}
      />
      ) : null}
      {businessesTab ? (
        <Tab.Screen
          name="Businesses"
          component={BusinessesTabScreen}
          options={{
            tabBarLabel: t('nav.tabs.businesses', 'Businesses'),
            tabBarAccessibilityLabel: t('nav.tabs.businesses', 'Businesses'),
            tabBarIcon: ({ color, focused }) => (
              <TabBarIconContent focused={focused} label={t('nav.tabs.businesses', 'Businesses')}>
                <MaterialCommunityIcons
                  name={focused ? 'storefront' : 'storefront-outline'}
                  size={24}
                  color={color}
                />
              </TabBarIconContent>
            ),
          }}
        />
      ) : null}
      <Tab.Screen
        name="Pay"
        component={AgentPayScreen}
        options={{
          tabBarLabel: t('nav.tabs.pay', 'Money'),
          tabBarAccessibilityLabel: t('nav.tabs.pay', 'Money'),
          tabBarIcon: ({ focused }) => (
            <TabBarIconContent focused={focused} label={t('nav.tabs.pay', 'Money')}>
              <View
                style={{
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: focused ? 'transparent' : `${colors.cta.main}22`,
                }}
              >
                <MaterialCommunityIcons name="cash-multiple" size={22} color={colors.cta.main} />
              </View>
            </TabBarIconContent>
          ),
        }}
      />
      <Tab.Screen
        name="Menu"
        component={MenuTabScreen}
        options={{
          tabBarLabel: t('nav.tabs.menu', 'Menu'),
          tabBarAccessibilityLabel: t('nav.tabs.menu', 'Menu'),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconContent focused={focused} label={t('nav.tabs.menu', 'Menu')}>
              <MaterialCommunityIcons name={focused ? 'menu' : 'menu-open'} size={24} color={color} />
            </TabBarIconContent>
          ),
        }}
      />
    </Tab.Navigator>
  );
}

export function AgentRootNavigator() {
  const gate = useAgentEntryGate();
  if (gate.phase !== 'open') {
    return <AgentEntryLock phase={gate.phase} onEntered={gate.enter} />;
  }
  return <AgentNavigatorChrome />;
}

function AgentNavigatorChrome() {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const store = useStore();
  const earnFlowCovering = useAgentEarnFlowCovering();
  return (
    <AgentHomeFocusProvider>
      <View
        style={[styles.flex, { backgroundColor: colors.pageBackground }]}
        onTouchStart={onAgentRootTouch}
      >
      {earnFlowCovering ? null : (
      <View style={{ paddingTop: insets.top }}>
        <AgentStatusBar />
        <PersistentActiveDeliveryHeader />
      </View>
      )}
      <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>
        <RootStack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: colors.pageBackground },
            headerTintColor: colors.text.primary,
            headerTitleStyle: typography.h6,
            headerShadowVisible: false,
          }}
        >
          <RootStack.Screen
            name="MainTabs"
            component={MainTabsScreen}
            options={{
              headerShown: false,
              title: t('nav.tabs.dashboard', 'Home'),
            }}
          />
          <RootStack.Screen name="Earnings" component={EarningsScreen} options={{ title: 'Gains' }} />
          <RootStack.Screen
            name="DedicatedHub"
            component={DedicatedHubScreen}
            options={{
              title: t('dedicatedAgents.agent.opportunities', 'Opportunities'),
            }}
          />
          <RootStack.Screen
            name="DedicatedOpportunityDetail"
            component={DedicatedOpportunityDetailScreen}
            options={{
              title: t('dedicatedAgents.agent.opportunities', 'Opportunity'),
            }}
          />
          <RootStack.Screen
            name="AgentAccounts"
            component={UserAccountsScreen}
            options={{ title: t('agent.accounts.navTitle', 'Wallet') }}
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
            name="PaymentScheduleDetail"
            component={PaymentScheduleDetailScreen}
            options={{ title: t('accounts.schedules.title', 'Payment schedules') }}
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
            name="StoresList"
            component={StoresListScreen}
            options={{ title: t('stores.listTitle', 'Stores') }}
          />
          <RootStack.Screen
            name="StoreDetail"
            component={StoreDetailScreen}
            options={{ title: t('stores.detailTitle', 'Store') }}
          />
          <RootStack.Screen
            name="AgentBusinessReferral"
            component={AgentBusinessReferralScreen}
            options={{
              title: t('agent.businessReferrals.navTitle', 'Refer a business'),
            }}
          />
          <RootStack.Screen
            name="AgentBusinessesHub"
            component={AgentBusinessesHubScreen}
            options={{
              title: t('agent.myBusinesses.navTitle', 'Businesses'),
            }}
          />
          <RootStack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profil' }} />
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
            name="AgentAvailability"
            component={AgentAvailabilityScreen}
            options={{ title: t('slotPrefs.navTitle', 'Availability') }}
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
            options={{ title: t('enrollPersona.navTitle', 'Add a role') }}
          />
          <RootStack.Screen
            name="EnrollPersonaSetup"
            component={EnrollPersonaSetupScreen}
            options={{ title: t('enrollPersona.setup.navTitle', 'Setup') }}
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
            name="ConfigurePayments"
            component={ConfigurePaymentsScreen}
            options={{ title: t('payments.configureTitle', 'Paiements') }}
          />
          <RootStack.Screen
            name="MobilePaymentPhones"
            component={UserMobilePaymentPhonesScreen}
            options={{
              title: t('mobilePaymentPhone.manageTitle', 'Mobile money numbers'),
            }}
          />
          <RootStack.Screen name="Documents" component={DocumentsScreen} options={{ title: 'Documents' }} />
          <RootStack.Screen
            name="AgentAgreement"
            component={AgentAgreementScreen}
            options={{ title: t('agentContract.title', 'Sign your agent agreement') }}
          />
          <RootStack.Screen name="Terms" component={TermsScreen} options={{ title: 'Conditions de service' }} />
          <RootStack.Screen
            name="Privacy"
            component={PrivacyPolicyScreen}
            options={{ title: 'Privacy Policy' }}
          />
          <RootStack.Screen name="FAQ" component={FAQScreen} options={{ title: 'FAQ' }} />
          <RootStack.Screen
            name="AssistantChat"
            component={AssistantChatScreen}
            options={{
              headerTitle: () => <AssistantHeaderTitle />,
              headerRight: () => (
                <AssistantHeaderRight onPress={() => store.assistant.clearChat()} />
              ),
            }}
          />
          <RootStack.Screen name="Messages" component={MessagesScreen} options={{ title: 'Messages' }} />
          <RootStack.Screen name="ThreadDetail" component={ThreadDetailScreen} options={{ headerShown: false }} />
          <RootStack.Screen name="SupportTickets" component={SupportTicketsScreen} options={{ title: 'Mes tickets' }} />
          <RootStack.Screen
            name="AgentLocationTracking"
            component={AgentLocationTrackingScreen}
            options={{ title: 'Delivery tracking' }}
          />
          <RootStack.Screen
            name="NotificationPermission"
            component={NotificationPermissionScreen}
            options={{ title: t('notifications.permission.title', 'Stay in the loop') }}
          />
          <RootStack.Screen
            name="NotificationsCenter"
            component={NotificationsScreen}
            options={{ title: 'Notifications' }}
          />
          <RootStack.Screen
            name="ClaimAwaitingPayment"
            component={ClaimAwaitingPaymentScreen}
            options={{ title: t('orders.momoAwaiting.navTitle', 'Approve payment') }}
          />
        </RootStack.Navigator>
      </SafeAreaInsetsContext.Provider>
      <AssistantLauncherHost persona="agent" />
      </View>
    </AgentHomeFocusProvider>
  );
}

const onAgentRootTouch = () => markLauncherInteraction();

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  switchFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

const LockStack = createNativeStackNavigator();

const AgentEntryLock = observer(function AgentEntryLock({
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
          options={{ title: t('agentContract.title', 'Sign your agent agreement') }}
        >
          {() => <AgentAgreementScreen onEntered={onEntered} />}
        </LockStack.Screen>
        <LockStack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profil' }} />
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
