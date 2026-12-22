import React, { useEffect, useLayoutEffect } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { OrderMessageHeaderButton } from '@/components/orders/OrderMessageHeaderButton';
import { useTheme } from '@/contexts/ThemeContext';
import { useStore } from '@/stores/RootStore';
import { DelegateOrdersApiProvider } from '@/contexts/OrdersApiContext';
import { useDelegateOrdersLive } from '@/hooks/business/useDelegateOrdersLive';
import { BusinessOrdersListView } from '@/screens/business/BusinessOrdersListScreen';
import OrderDetailBusinessView from '@/screens/business/OrderDetailBusinessView';
import UserOrderMessagesScreen from '@/screens/shared/UserOrderMessagesScreen';
import BusinessFailedDeliveriesListScreen from '@/screens/business/BusinessFailedDeliveriesListScreen';
import BusinessFailedPickupsListScreen from '@/screens/business/BusinessFailedPickupsListScreen';
import BusinessLocationDedicatedAgentsScreen from '@/screens/business/BusinessLocationDedicatedAgentsScreen';
import DedicatedPostingFormScreen from '@/screens/business/DedicatedPostingFormScreen';
import DedicatedApplicantsScreen from '@/screens/business/DedicatedApplicantsScreen';
import { PersonaQuickSwitch } from '@/components/persona/PersonaQuickSwitch';
import { LogoutAccountSheet } from '@/components/auth/LogoutAccountSheet';
import { useLogoutAccountSheet } from '@/hooks/useLogoutAccountSheet';
import { MenuLanguageSwitcher } from '@/components/menu/MenuLanguageSwitcher';
import { UserMenuRow } from '@/components/common/UserMenuRow';
import { UserMenuSection } from '@/components/common/UserMenuSection';
import useCheckNotificationPermissionOnStart from '@/hooks/useCheckNotificationPermissionOnStart';
import { useMainTabContentBottomPadding } from '@/hooks/useMainTabContentBottomPadding';
import type {
  DelegateMainTabParamList,
  DelegateRootStackParamList,
} from './types';
import {
  TabBarIconContent,
  useFloatingTabBarSafeAreaInsets,
  useTabBarScreenOptions,
} from './tabBarGeometry';

const Tab = createBottomTabNavigator<DelegateMainTabParamList>();
const RootStack = createNativeStackNavigator<DelegateRootStackParamList>();

export type { DelegateAppNavScreen, DelegateMainTabParamList, DelegateRootStackParamList } from './types';

function DelegateOrdersListScreen({
  navigation,
}: NativeStackScreenProps<DelegateRootStackParamList, 'DelegateOrdersList'>) {
  const { persona } = useStore();
  const grant = persona.activeDelegation;
  return (
    <BusinessOrdersListView
      locationId={grant?.locationId}
      locationName={grant?.locationName}
      onOpenOrder={(orderId) => navigation.navigate('DelegateOrderDetail', { orderId })}
    />
  );
}

function DelegateOrderDetailScreen(
  props: NativeStackScreenProps<DelegateRootStackParamList, 'DelegateOrderDetail'>
) {
  const { navigation, route } = props;
  const { orderId, openMessages, highlightMessageId } = route.params;
  const { t } = useTranslation();
  const { colors } = useTheme();

  useLayoutEffect(() => {
    navigation.setOptions({
      title: t('business.orders.detailTitle', 'Order'),
      headerBackVisible: false,
      headerLeft: () => (
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back', 'Back')}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={{ marginLeft: 8, paddingVertical: 4, justifyContent: 'center' }}
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
      ),
      headerRight: () => (
        <OrderMessageHeaderButton
          onPress={() =>
            navigation.navigate('OrderMessages', {
              orderId,
              highlightMessageId,
            })
          }
        />
      ),
    });
  }, [navigation, t, colors.text.primary, orderId, highlightMessageId]);

  useEffect(() => {
    if (!openMessages) return;
    navigation.setParams({ openMessages: undefined });
    navigation.navigate('OrderMessages', { orderId, highlightMessageId });
  }, [openMessages, orderId, highlightMessageId, navigation]);

  return <OrderDetailBusinessView {...props} />;
}

function DelegateOrdersTabScreen({
  navigation,
}: {
  navigation: { getParent: () => { navigate: (name: string, params?: object) => void } | undefined };
}) {
  const parent = navigation.getParent();
  const tabPad = useMainTabContentBottomPadding(24);
  const { persona } = useStore();
  const grant = persona.activeDelegation;
  return (
    <View style={{ flex: 1, paddingBottom: tabPad }}>
      <BusinessOrdersListView
        locationId={grant?.locationId}
        locationName={grant?.locationName}
        onOpenOrder={(orderId) =>
          parent?.navigate('DelegateOrderDetail', { orderId })
        }
      />
    </View>
  );
}

const DelegateMenuTabScreen = observer(function DelegateMenuTabScreen() {
  const { t } = useTranslation();
  const { colors, spacing, typography } = useTheme();
  const { persona } = useStore();
  const insets = useSafeAreaInsets();
  const tabBottomPadding = useMainTabContentBottomPadding(spacing.lg);
  const logoutSheet = useLogoutAccountSheet();
  const grant = persona.activeDelegation;

  return (
    <View
      style={[
        styles.menu,
        {
          backgroundColor: colors.pageBackground,
          paddingTop: insets.top + spacing.md,
          paddingBottom: tabBottomPadding,
          paddingHorizontal: spacing.md,
        },
      ]}
    >
      {grant ? (
        <View style={{ marginBottom: spacing.lg }}>
          <Text style={[typography.overline, { color: colors.text.secondary }]}>
            {t('delegation.activeContext', 'Managing location')}
          </Text>
          <Text style={[typography.h5, { color: colors.text.primary, marginTop: 4 }]}>
            {grant.locationName}
          </Text>
          <Text style={[typography.body2, { color: colors.text.secondary, marginTop: 2 }]}>
            {grant.businessName}
            {grant.role?.name ? ` · ${grant.role.name}` : ''}
          </Text>
        </View>
      ) : null}

      <PersonaQuickSwitch />

      <UserMenuSection title={t('menuTab.sections.settings', 'Settings')}>
        <MenuLanguageSwitcher />
      </UserMenuSection>

      <UserMenuRow
        icon="logout"
        label={t('persona.logout', 'Log out')}
        onPress={logoutSheet.open}
      />
      <LogoutAccountSheet
        visible={logoutSheet.visible}
        displayName={logoutSheet.displayName}
        loading={logoutSheet.busy}
        onKeepOnDevice={() => void logoutSheet.keep()}
        onRemoveCompletely={() => void logoutSheet.remove()}
        onDismiss={logoutSheet.dismiss}
      />
    </View>
  );
});

function DelegateMainTabsScreen() {
  const { t } = useTranslation();
  const tabBarScreenOptions = useTabBarScreenOptions({
    showShadow: false,
    simpleLegacyLabels: true,
  });
  const floatingSafeAreaInsets = useFloatingTabBarSafeAreaInsets();
  useCheckNotificationPermissionOnStart();

  return (
    <Tab.Navigator
      safeAreaInsets={floatingSafeAreaInsets}
      screenOptions={tabBarScreenOptions}
    >
      <Tab.Screen
        name="DelegateOrders"
        component={DelegateOrdersTabScreen}
        options={{
          title: t('business.orders.title', 'Orders'),
          tabBarAccessibilityLabel: t('business.orders.title', 'Orders'),
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarIconContent focused={focused} label={t('business.orders.title', 'Orders')}>
              <MaterialCommunityIcons name="clipboard-list-outline" size={size} color={color} />
            </TabBarIconContent>
          ),
        }}
      />
      <Tab.Screen
        name="DelegateMenu"
        component={DelegateMenuTabScreen}
        options={{
          title: t('business.tabs.menu', 'Menu'),
          tabBarAccessibilityLabel: t('business.tabs.menu', 'Menu'),
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarIconContent focused={focused} label={t('business.tabs.menu', 'Menu')}>
              <MaterialCommunityIcons name="menu" size={size} color={color} />
            </TabBarIconContent>
          ),
        }}
      />
    </Tab.Navigator>
  );
}

function DelegateRootNavigatorInner() {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const { persona } = useStore();
  const grant = persona.activeDelegation;
  const headerTitle = grant
    ? `${grant.locationName} · ${grant.businessName}`
    : t('business.orders.title', 'Orders');

  return (
    <RootStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.pageBackground },
        headerTintColor: colors.text.primary,
        headerTitleStyle: typography.h6,
      }}
    >
      <RootStack.Screen
        name="DelegateMainTabs"
        component={DelegateMainTabsScreen}
        options={{
          headerShown: true,
          title: headerTitle,
        }}
      />
      <RootStack.Screen
        name="DelegateOrdersList"
        component={DelegateOrdersListScreen}
        options={{ title: t('business.orders.title', 'Orders') }}
      />
      <RootStack.Screen
        name="DelegateOrderDetail"
        component={DelegateOrderDetailScreen}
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
        name="BusinessLocationDedicatedAgents"
        component={BusinessLocationDedicatedAgentsScreen}
        options={{
          title: t('dedicatedAgents.section.title', 'Dedicated agents'),
          headerBackTitle: t('business.orders.title', 'Orders'),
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
          title: t('dedicatedAgents.applicant.title', 'Applicants'),
          headerBackTitle: t('dedicatedAgents.section.title', 'Dedicated agents'),
        }}
      />
      <RootStack.Screen
        name="DelegateFailedDeliveries"
        component={BusinessFailedDeliveriesListScreen}
        options={{
          title: t('business.failedDeliveries.title', 'Failed deliveries'),
          headerBackTitle: t('business.orders.title', 'Orders'),
        }}
      />
      <RootStack.Screen
        name="DelegateFailedPickups"
        component={BusinessFailedPickupsListScreen}
        options={{
          title: t('business.failedPickups.title', 'Failed pickups'),
          headerBackTitle: t('business.orders.title', 'Orders'),
        }}
      />
    </RootStack.Navigator>
  );
}

export function DelegateRootNavigator() {
  // One live orders subscription for the whole delegate shell (list, periods, detail).
  useDelegateOrdersLive();
  return (
    <DelegateOrdersApiProvider>
      <View style={styles.wrapper}>
        <DelegateRootNavigatorInner />
      </View>
    </DelegateOrdersApiProvider>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
  menu: { flex: 1 },
});
