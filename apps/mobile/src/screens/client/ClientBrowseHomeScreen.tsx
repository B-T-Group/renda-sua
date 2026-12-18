import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ACTIVE_CLIENT_ORDERS_FILTER,
  RECENT_CLIENT_ORDERS_LIMIT,
} from '../../services/clientOrdersCache';
import { View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { observer } from 'mobx-react-lite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomOverlaySnackbar } from '../../components/feedback/BottomOverlaySnackbar';
import { useTabBarGeometry } from '../../navigation/tabBarGeometry';
import { BrowseCatalogScreen } from '../shared/BrowseCatalogScreen';
import type { ExportSellersContext } from '../../utils/exportSellers';
import ClientRentalsHomeScreen from './ClientRentalsHomeScreen';
import { CatalogVariantPickerDialog } from '../../components/browse/CatalogVariantPickerDialog';
import type { CatalogInventoryItem } from '../../types/inventoryCatalog';
import { useClientOrders } from '../../hooks/useClientOrders';
import { placeOrderParamsFromCatalog, useCatalogVariantFlow } from '../../hooks/useCatalogVariantFlow';
import { useNearbyAgentsCount } from '../../hooks/useNearbyAgentsCount';
import type {
  ClientMainTabParamList,
  ClientRootStackParamList,
} from '../../navigation/types';
import { useStore } from '../../stores/RootStore';
import { BuyAgainCard, buyAgainLines } from '../../components/client/BuyAgainCard';
import { selectBuyAgainOrder } from '../../utils/selectBuyAgainOrder';
import { DiscoveryRails } from '../../components/client/DiscoveryRails';
import { HomeLaneHeader } from '../../components/client/HomeLaneHeader';
import { StoreQrScanButton } from '../../components/client/StoreQrScanButton';
import { HomeCartButton } from '../../components/client/HomeCartButton';
import { LaneTitleRow } from '../../components/client/LaneTitleRow';
import { laneTitle } from '../../components/client/laneTitle';
import type { HomeLane } from '../../components/client/HomeLaneSwitcher';
import { HomeWatchReelsEntry } from '../../components/client/HomeWatchReelsEntry';
import { ActionsNeededSection } from '../../components/common/ActionsNeededSection';
import { StoreCreditsSnapshot } from '../../components/credits/StoreCreditsSnapshot';
import { AssistantIconButton } from '../../components/common/AssistantIconButton';
import { useAssistantEntryTap } from '../../components/assistant/launcher/useAssistantEntryTap';
import { useClientFlagsResolved } from '../../components/assistant/launcher/launcherHooks';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import { assistantViewer, canSeeRendaCharacter, shouldHideHeaderAssistantButton } from '../../utils/assistantLauncher';
import { buildAssistantContextFromRoute } from '../../utils/buildAssistantContext';
import { NotificationBellButton } from '../../components/common/NotificationBellButton';
import { useActionsNeeded } from '../../hooks/useActionsNeeded';
import { usePurchaseCredits } from '../../hooks/usePurchaseCredits';
import { useUnreadNotificationsCount } from '../../hooks/useNotifications';
import { usePostSignupCreditShopNavigation } from '../../hooks/usePostSignupCreditShopNavigation';
import { useMarket } from '../../hooks/useMarket';
import { useReelsMarketPresence } from '../../hooks/useReelsMarketPresence';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing } from '../../theme';
import { segmentFromLane } from '../../utils/homeLaneSegment';
import {
  homeLaneAccountKey,
  rememberHomeLane,
  resolveHomeLane,
  useRememberedHomeLane,
} from '../../utils/homeLaneMemory';
import { selectClientHomeOrders } from '../../utils/selectClientHomeOrders';
import { purchaseCreditShopTarget } from '../../utils/purchaseCredits';
import { useClientHomeOrderCta } from '../../hooks/useClientHomeOrderCta';
import type { Order } from '../../types/agent';
import { CatalogLaneShortcut } from '../../components/browse/CatalogLaneShortcut';

/** Client browse tab: catalog + navigation to item detail on the root stack. */
function ClientBrowseHomeScreenBase() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { tabBarOverlayHeight } = useTabBarGeometry();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<ClientMainTabParamList, 'ClientBrowse'>>();
  const { auth, persona } = useStore();
  const [snack, setSnack] = useState<string | null>(null);
  const clientBrowseOrders = auth.isAuthenticated && persona.activePersona === 'client';
  // Newest few orders: enough for Buy again and shared with the other client screens.
  const { orders, refresh: refreshRecentOrders } = useClientOrders(clientBrowseOrders, {
    limit: RECENT_CLIENT_ORDERS_LIMIT,
  });
  // Active orders only, no limit: an active order older than the newest few must
  // still show on the Home strip, and GET /orders filters by status server-side.
  const { orders: activeOrders, refresh: refreshActiveOrders } = useClientOrders(
    clientBrowseOrders,
    { queryFilters: ACTIVE_CLIENT_ORDERS_FILTER }
  );
  const refreshOrders = useCallback(async () => {
    await Promise.all([refreshRecentOrders(), refreshActiveOrders()]);
  }, [refreshRecentOrders, refreshActiveOrders]);
  const { count: nearbyAgentsCount } = useNearbyAgentsCount(clientBrowseOrders);
  const { unreadCount } = useUnreadNotificationsCount();

  const rootNav =
    navigation.getParent<NativeStackNavigationProp<ClientRootStackParamList> | undefined>();
  const tabNav = navigation as BottomTabNavigationProp<ClientMainTabParamList>;

  const { flags } = useClientFlags();
  const { selectedMarket, hydrated: marketHydrated } = useMarket();
  const trackEntryTap = useAssistantEntryTap();
  const assistantFlagOn = flags.assistant_launcher_v1;
  const viewer = assistantViewer(auth.isAuthenticated, persona.activePersona);
  // #451 one entry point: with the launcher flag on, the floating launcher owns this screen.
  // No flash: for client / guest, wait for the first flags answer before
  // deciding, so the header icon never shows and then vanishes when the
  // launcher flag resolves on (agent / business are unaffected by the flag).
  const flagsResolved = useClientFlagsResolved();
  const hideAssistantHeaderButton = shouldHideHeaderAssistantButton(
    assistantFlagOn,
    viewer,
    route.name,
    flagsResolved
  );
  const openAssistant = useCallback(() => {
    trackEntryTap('header_icon', 'header_icon');
    const context = buildAssistantContextFromRoute();
    rootNav?.navigate('AssistantChat', context ? { context } : undefined);
  }, [rootNav, trackEntryTap]);

  // Explicit route param (lane tap, deep link, "browse rentals") wins; otherwise the
  // lane this account last used on Home; otherwise Shop.
  const laneAccountKey = homeLaneAccountKey(auth.isAuthenticated, auth.user?.id);
  const rememberedLane = useRememberedHomeLane(laneAccountKey);
  const explicitSegment = route.params?.segment;
  const lane: HomeLane = resolveHomeLane(explicitSegment, rememberedLane);
  useEffect(() => {
    if (explicitSegment) rememberHomeLane(laneAccountKey, lane);
  }, [explicitSegment, lane, laneAccountKey]);
  const shopCountry = marketHydrated
    ? selectedMarket?.countryCode
    : undefined;
  const { hasContent: marketHasReels } = useReelsMarketPresence(
    shopCountry,
    flags.reels_enabled && lane === 'shop'
  );
  const openWatchReels = useCallback(() => {
    tabNav.navigate('ClientReels');
  }, [tabNav]);
  const { selected: homeOrders, totalActive: homeOrdersTotalActive } = useMemo(
    () =>
      selectClientHomeOrders(clientBrowseOrders ? activeOrders : [], {
        lane,
      }),
    [clientBrowseOrders, lane, activeOrders]
  );

  const onOpenHomeOrder = useCallback(
    (order: Order) => {
      rootNav?.navigate('OrderDetail', { orderId: order.id, backTo: 'home' });
    },
    [rootNav]
  );

  const { onPressCta: onHomeOrderCta, busyOrderId: homeOrderCtaBusyId } =
    useClientHomeOrderCta({
      onOpenOrder: onOpenHomeOrder,
      onMutated: refreshOrders,
      onSnack: setSnack,
    });

  const onSeeAllHomeOrders = useCallback(() => {
    tabNav.navigate('ClientOrders');
  }, [tabNav]);

  const onItemPress = useCallback(
    (inventoryItemId: string) => {
      rootNav?.navigate('InventoryItemDetail', { inventoryItemId });
    },
    [rootNav]
  );

  const onCollectionPress = useCallback(
    (slug: string) => {
      rootNav?.navigate('CollectionDetail', { slug });
    },
    [rootNav]
  );

  const onStorePress = useCallback(
    (businessLocationId: string, options?: { foodOnly?: boolean }) => {
      rootNav?.navigate('StoreDetail', {
        businessId: businessLocationId,
        ...(options?.foodOnly && { foodOnly: true }),
      });
    },
    [rootNav]
  );

  const onOpenRestaurant = useCallback(
    (businessLocationId: string) => {
      rootNav?.navigate('RestaurantMenu', { locationId: businessLocationId });
    },
    [rootNav]
  );

  const onOpenExportSellers = useCallback(
    (ctx: ExportSellersContext) => {
      rootNav?.navigate('ExportSellers', ctx);
    },
    [rootNav]
  );

  const onOpenExportSeller = useCallback(
    (ctx: ExportSellersContext & { businessLocationId: string; name: string }) => {
      rootNav?.navigate('ExportSeller', ctx);
    },
    [rootNav]
  );

  const onSeeAllStores = useCallback(() => {
    rootNav?.navigate('StoresList');
  }, [rootNav]);

  const onBrowseCategories = useCallback(() => {
    rootNav?.navigate('CategoriesBrowse');
  }, [rootNav]);

  const onPlaceOrder = useCallback(
    (catalogItem: CatalogInventoryItem, cartVariantId?: string, quantity?: number) => {
      rootNav?.navigate(
        'PlaceOrder',
        placeOrderParamsFromCatalog(catalogItem, cartVariantId, quantity)
      );
    },
    [rootNav]
  );

  const onOpenNotifications = useCallback(() => {
    rootNav?.navigate('NotificationsCenter');
  }, [rootNav]);

  const variantFlow = useCatalogVariantFlow({
    onPlaceOrder,
    onCartResult: (result) => {
      setSnack(
        result === 'added'
          ? t('cart.itemAdded', 'Added to cart')
          : t('cart.itemUpdated', 'Cart updated')
      );
    },
  });

  const isClientAuthenticated = auth.isAuthenticated && persona.activePersona === 'client';
  const foodOnly = lane === 'food';
  const exportOnly = lane === 'exports';

  const onOpenLaneOrders = useCallback(() => {
    if (lane === 'exports') {
      rootNav?.navigate('ClientExportOrders');
      return;
    }
    tabNav.navigate('ClientOrders');
  }, [lane, rootNav, tabNav]);
  const {
    items: actionsNeededItems,
    dismissableCount: actionsDismissableCount,
    dismissAll,
  } = useActionsNeeded(isClientAuthenticated ? 'client' : null);
  const { summary, usable } = usePurchaseCredits(isClientAuthenticated);
  usePostSignupCreditShopNavigation(isClientAuthenticated);
  const showActions =
    !foodOnly &&
    !exportOnly &&
    isClientAuthenticated &&
    actionsNeededItems.length > 0;
  const showCredits =
    !foodOnly &&
    !exportOnly &&
    isClientAuthenticated &&
    summary.totalRemaining > 0;
  const buyAgain = useMemo(
    () => selectBuyAgainOrder(clientBrowseOrders ? orders : [], foodOnly),
    [clientBrowseOrders, orders, foodOnly]
  );
  const openCatalogSearch = useCallback(() => {
    rootNav?.navigate('ClientCatalogSearch', { foodOnly: lane === 'food' });
  }, [lane, rootNav]);

  const onLaneChange = useCallback(
    (next: HomeLane) => {
      rememberHomeLane(laneAccountKey, next);
      tabNav.setParams({ segment: segmentFromLane(next) });
    },
    [tabNav, laneAccountKey]
  );

  const onShopCredits = useCallback(() => {
    const grant = summary.primaryGrant;
    if (!grant) {
      rootNav?.navigate('StoresList');
      return;
    }
    const target = purchaseCreditShopTarget(grant);
    if (target.kind === 'store') {
      rootNav?.navigate('StoreDetail', { businessId: target.businessId });
      return;
    }
    if (target.kind === 'partners') {
      rootNav?.navigate('StoresList', { partnersOnly: true });
      return;
    }
    rootNav?.navigate('StoresList');
  }, [rootNav, summary.primaryGrant]);

  const notificationBell = isClientAuthenticated ? (
    <NotificationBellButton unreadCount={unreadCount} onPress={onOpenNotifications} />
  ) : null;

  const laneHeader = (
    <HomeLaneHeader
      value={lane}
      onChange={onLaneChange}
      besideMarket={
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <StoreQrScanButton />
          {notificationBell}
        </View>
      }
      trailing={
        hideAssistantHeaderButton ? undefined : (
          <AssistantIconButton
            onPress={openAssistant}
            character={canSeeRendaCharacter(viewer)}
          />
        )
      }
    />
  );

  if (lane === 'rentals') {
    return (
      <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.pageBackground }}>
        {laneHeader}
        <ClientRentalsHomeScreen />
      </View>
    );
  }

  return (
    <View
      style={{
        flex: 1,
        paddingTop: insets.top,
        backgroundColor: colors.pageBackground,
      }}
    >
      {laneHeader}
      {lane === 'shop' ? null : (
        <View
          style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}
          testID="catalog-lane-title"
        >
          <LaneTitleRow
            title={laneTitle(t, lane)}
            bottomGap={0}
            left={<HomeCartButton />}
            shortcut={
              isClientAuthenticated ? (
                <CatalogLaneShortcut lane={lane} onPress={onOpenLaneOrders} />
              ) : null
            }
          />
        </View>
      )}
      {showActions ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          <ActionsNeededSection
            items={actionsNeededItems}
            dismissableCount={actionsDismissableCount}
            onMarkAllRead={() => void dismissAll()}
          />
        </View>
      ) : null}
      {showCredits ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          <StoreCreditsSnapshot
            grants={usable}
            totalRemaining={summary.totalRemaining}
            currency={summary.currency}
            nearestExpiry={summary.nearestExpiry}
            primaryGrant={summary.primaryGrant}
            onShop={onShopCredits}
            onViewDetails={() => rootNav?.navigate('UserPurchaseCredits')}
          />
        </View>
      ) : null}
      <BrowseCatalogScreen
        compactHome
        searchRowTrailing={
          lane === 'shop' ? (
            <View style={styles.searchTrailing}>
              {isClientAuthenticated ? (
                <CatalogLaneShortcut lane={lane} onPress={onOpenLaneOrders} />
              ) : null}
              <HomeCartButton />
            </View>
          ) : undefined
        }
        onSearchBarPress={
          // Food searches restaurants in place (a dish shows the restaurants that serve it).
          flags.rentals_client_tab_enabled && !foodOnly ? openCatalogSearch : undefined
        }
        foodOnly={foodOnly}
        exportOnly={exportOnly}
        initialSegment={foodOnly ? 'food' : 'all'}
        requestedCategory={route.params?.category}
        categoryRequestId={route.params?.categoryRequestId}
        onBrowseCategories={foodOnly || exportOnly ? undefined : onBrowseCategories}
        applyTopSafeArea={false}
        onItemPress={onItemPress}
        onClientPlaceOrder={variantFlow.requestBuy}
        onAddToCart={variantFlow.requestAddToCart}
        homeOrders={homeOrders}
        homeOrdersTotalActive={homeOrdersTotalActive}
        onOpenHomeOrder={homeOrders.length > 0 ? onOpenHomeOrder : undefined}
        onHomeOrderCta={homeOrders.length > 0 ? onHomeOrderCta : undefined}
        homeOrderCtaBusyId={homeOrderCtaBusyId}
        onSeeAllHomeOrders={
          homeOrdersTotalActive > homeOrders.length ? onSeeAllHomeOrders : undefined
        }
        nearbyAgentsCount={nearbyAgentsCount}
        inventoryRequestsWithAuth={auth.isAuthenticated}
        onCollectionPress={onCollectionPress}
        onStorePress={onStorePress}
        onSeeAllStores={onSeeAllStores}
        onOpenRestaurant={onOpenRestaurant}
        onOpenExportSellers={onOpenExportSellers}
        onOpenExportSeller={onOpenExportSeller}
        discoveryExtra={({ foodOnly: foodSurface, exportOnly: exportSurface }) => (
          <>
            {!foodSurface && !exportSurface ? (
              <HomeWatchReelsEntry
                visible={flags.reels_enabled && marketHasReels}
                onPress={openWatchReels}
              />
            ) : null}
            {buyAgain && !exportSurface ? (
              <BuyAgainCard
                orderId={buyAgain.order.id}
                orderStatus={buyAgain.order.current_status}
                items={buyAgainLines(buyAgain.lines)}
                foodOnly={foodSurface}
              />
            ) : null}
            {/* Food lists restaurants only; dish rails stay on Shop and Exports. */}
            {foodSurface ? null : (
              <DiscoveryRails
                authenticated={isClientAuthenticated}
                surface={exportSurface ? 'export' : 'all'}
                onItemPress={onItemPress}
              />
            )}
          </>
        )}
      />
      <CatalogVariantPickerDialog
        open={variantFlow.pickerOpen}
        item={variantFlow.pickerItem}
        onDismiss={variantFlow.closePicker}
        onConfirm={variantFlow.onPickerConfirm}
        confirmLabel={variantFlow.confirmLabel}
      />
      <BottomOverlaySnackbar
        visible={!!snack}
        onDismiss={() => setSnack(null)}
        duration={2500}
        bottomGap={tabBarOverlayHeight + 12}
      >
        {snack}
      </BottomOverlaySnackbar>
    </View>
  );
}

export default observer(ClientBrowseHomeScreenBase);

const styles = { searchTrailing: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4 } };
