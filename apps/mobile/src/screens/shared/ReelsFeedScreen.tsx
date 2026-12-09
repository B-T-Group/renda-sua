import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ViewToken,
} from 'react-native';
import { Button, Snackbar, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { observer } from 'mobx-react-lite';
import { useMarket } from '../../hooks/useMarket';
import { useReelsFeed } from '../../hooks/useReelsFeed';
import { ReelPlayer } from '../../components/reels/ReelPlayer';
import { ReelOverlay } from '../../components/reels/ReelOverlay';
import { CatalogVariantPickerDialog } from '../../components/browse/CatalogVariantPickerDialog';
import { ReelsEmptyIllustration } from '../../components/illustrations/ReelsEmptyIllustration';
import { recordReelView, type FeedReel } from '../../services/reelsApi';
import { haptics } from '@/services/haptics';
import {
  fetchAuthenticatedInventoryItemById,
  fetchPublicInventoryItemById,
} from '../../services/inventoryItemsApi';
import { useTheme } from '../../contexts/ThemeContext';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { useReportTabBarScroll } from '../../navigation/floatingTabBarVisibility';
import { placeOrderParamsFromCatalog, useCatalogVariantFlow } from '../../hooks/useCatalogVariantFlow';
import { useStore } from '../../stores/RootStore';
import {
  shopperReelsHomeTab,
  shouldShowReelsFeedBack,
} from '../../utils/reelsFeedBack';
import { ReelsFeedBackButton } from '../../components/reels/ReelsFeedBackButton';
import {
  getReelSessionMuted,
  setReelSessionMuted,
} from '../../utils/reelSessionMute';

const HOME_TAB: Record<string, string> = {
  client: 'ClientBrowse',
  business: 'BusinessDashboard',
  agent: 'Dashboard',
};

type ReelsFeedScreenProps = {
  /** When true, the parent owns the back control (e.g. merchant header row). */
  hideBack?: boolean;
};

function ReelsFeedScreen({ hideBack = false }: ReelsFeedScreenProps) {
  const { height } = useWindowDimensions();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute();
  const isFocused = useIsFocused();
  const { persona, auth, cart } = useStore();
  const { selectedMarket, hydrated: marketHydrated } = useMarket();
  const bottomPad = useMainTabContentBottomPadding(8);
  const { onScroll: reportTabBarScroll } = useReportTabBarScroll();
  const { items, loading, refreshing, error, loadMore, refresh, sessionId } =
    useReelsFeed(marketHydrated ? selectedMarket?.countryCode : undefined);
  const [activeIndex, setActiveIndex] = useState(0);
  const [snack, setSnack] = useState<string | null>(null);
  const [likeSignals, setLikeSignals] = useState<Record<string, number>>({});
  const [muted, setMuted] = useState(getReelSessionMuted);
  const [offerNext, setOfferNext] = useState(false);
  const viewStartRef = useRef<number>(Date.now());
  const addingRef = useRef(false);
  const listRef = useRef<FlatList<FeedReel>>(null);
  const activeIndexRef = useRef(0);
  activeIndexRef.current = activeIndex;

  const showShopperActions = persona.activePersona !== 'business';
  const shopperHomeTab = shopperReelsHomeTab(route.name);
  const showBack = shouldShowReelsFeedBack({
    hideBack,
    routeName: route.name,
    canGoBack: navigation.canGoBack(),
  });

  const scrollToReel = useCallback((index: number) => {
    listRef.current?.scrollToIndex({ index, animated: true });
  }, []);

  const onPullRefresh = useCallback(async () => {
    setOfferNext(false);
    await refresh();
    setActiveIndex(0);
    viewStartRef.current = Date.now();
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    });
  }, [refresh]);

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => void onPullRefresh()}
      tintColor="#ffffff"
      colors={['#ffffff']}
      progressBackgroundColor="#222222"
      enabled={activeIndex === 0}
    />
  );

  const goToNextReel = useCallback(() => {
    const next = activeIndexRef.current + 1;
    setOfferNext(false);
    if (next < items.length) {
      scrollToReel(next);
      return;
    }
    loadMore();
  }, [items.length, loadMore, scrollToReel]);

  const onToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      setReelSessionMuted(next);
      return next;
    });
  }, []);

  const onBack = useCallback(() => {
    const nav = navigation as { navigate: (name: string) => void };
    // Shopper Reels tabs: always leave the feed for the Home tab.
    if (shopperHomeTab) {
      nav.navigate(shopperHomeTab);
      return;
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    const home = HOME_TAB[persona.activePersona] ?? 'GuestHome';
    nav.navigate(home);
  }, [navigation, persona.activePersona, shopperHomeTab]);

  // Android hardware back on the shopper Reels tabs leaves reels for Home.
  // React Navigation 7 no longer forwards an untargeted GO_BACK from the root
  // stack into the nested tab navigator, so without this the root (single
  // ClientMainTabs screen) would let Android exit the app.
  useEffect(() => {
    if (!shopperHomeTab || Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isFocused) return false;
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [isFocused, onBack, shopperHomeTab]);

  const onGoHome = useCallback(() => {
    const home = HOME_TAB[persona.activePersona] ?? 'GuestHome';
    (navigation as { navigate: (name: string) => void }).navigate(home);
  }, [navigation, persona.activePersona]);

  const onCreateReel = useCallback(() => {
    (navigation as { navigate: (name: string) => void }).navigate('BusinessAddReel');
  }, [navigation]);

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const top = viewableItems.find((v) => v.isViewable);
      if (top?.index == null) return;
      const prev = activeIndex;
      if (prev !== top.index && items[prev]) {
        const elapsed = Date.now() - viewStartRef.current;
        void recordReelView(items[prev].id, elapsed, sessionId);
      }
      if (prev !== top.index) setOfferNext(false);
      setActiveIndex(top.index);
      viewStartRef.current = Date.now();
    },
    [activeIndex, items, sessionId]
  );

  const onBuy = useCallback(
    (item: FeedReel) => {
      if (item.subject_type !== 'item') return;
      const inventoryItemId = item.inventoryItemId;
      if (!inventoryItemId) return;
      const nav = navigation as { navigate: (n: string, p: object) => void };
      if (persona.activePersona === 'client' && item.export_only !== true) {
        nav.navigate('PlaceOrder', { inventoryItemId });
        return;
      }
      nav.navigate('InventoryItemDetail', { inventoryItemId });
    },
    [navigation, persona.activePersona]
  );

  const { requestAddToCart, pickerOpen, pickerItem, closePicker, onPickerConfirm, confirmLabel } =
    useCatalogVariantFlow({
      onPlaceOrder: (catalogItem, cartVariantId, quantity) => {
        const nav = navigation as { navigate: (n: string, p: object) => void };
        nav.navigate(
          'PlaceOrder',
          placeOrderParamsFromCatalog(catalogItem, cartVariantId, quantity)
        );
      },
      onCartResult: (result) => {
        setSnack(
          result === 'added'
            ? t('cart.itemAdded', 'Added to cart')
            : t('cart.itemUpdated', 'Cart updated')
        );
      },
    });

  const onAddToCart = useCallback(
    async (item: FeedReel) => {
      if (addingRef.current || item.subject_type !== 'item') return;
      const inventoryItemId = item.inventoryItemId;
      if (!inventoryItemId || item.purchasable === false || item.export_only === true) {
        return;
      }
      addingRef.current = true;
      try {
        const fetchItem = auth.isAuthenticated
          ? fetchAuthenticatedInventoryItemById
          : fetchPublicInventoryItemById;
        const res = await fetchItem(inventoryItemId);
        if (!res.success || !res.data) {
          setSnack(t('cart.addFailed', 'Couldn’t add to cart'));
          return;
        }
        requestAddToCart(res.data);
      } catch {
        setSnack(t('cart.addFailed', 'Couldn’t add to cart'));
      } finally {
        addingRef.current = false;
      }
    },
    [auth.isAuthenticated, requestAddToCart, t]
  );

  const renderItem = useCallback(
    ({ item, index }: { item: FeedReel; index: number }) => (
      <View style={{ height, backgroundColor: '#000' }}>
        {item.video_url ? (
          <ReelPlayer
            uri={item.video_url}
            preloadUri={items[index + 1]?.video_url}
            active={isFocused && index === activeIndex}
            muted={muted}
            posterUri={item.thumbnail_url}
            onDoubleTap={() => {
              void haptics.success();
              setLikeSignals((prev) => ({
                ...prev,
                [item.id]: (prev[item.id] ?? 0) + 1,
              }));
            }}
            onMaxLoopsReached={
              index === activeIndex ? () => setOfferNext(true) : undefined
            }
          />
        ) : null}
        <ReelOverlay
          reel={item}
          showShopperActions={showShopperActions}
          muted={muted}
          onToggleMute={onToggleMute}
          showNext={offerNext && index === activeIndex}
          onNext={goToNextReel}
          onBuy={
            showShopperActions && item.export_only !== true
              ? () => onBuy(item)
              : undefined
          }
          onAddToCart={
            showShopperActions && item.export_only !== true
              ? () => void onAddToCart(item)
              : undefined
          }
          inCart={
            !!item.inventoryItemId && cart.isListingInCart(item.inventoryItemId)
          }
          likeSignal={likeSignals[item.id] ?? 0}
        />
      </View>
    ),
    [
      activeIndex,
      cart,
      goToNextReel,
      height,
      isFocused,
      items,
      likeSignals,
      muted,
      offerNext,
      onAddToCart,
      onBuy,
      onToggleMute,
      showShopperActions,
    ]
  );

  const backButton = showBack ? (
    <ReelsFeedBackButton onPress={onBack} topInset={insets.top} />
  ) : null;

  if (loading && !items.length) {
    return (
      <View
        style={[
          styles.center,
          { backgroundColor: colors.pageBackground, paddingBottom: bottomPad },
        ]}
      >
        {backButton}
        <ActivityIndicator color={colors.primary.main} />
      </View>
    );
  }

  if (error && !items.length) {
    return (
      <View style={[styles.root, { backgroundColor: colors.pageBackground }]}>
        {backButton}
        <ScrollView
          contentContainerStyle={[
            styles.center,
            { flexGrow: 1, paddingBottom: bottomPad },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onPullRefresh()}
              tintColor={colors.primary.main}
              colors={[colors.primary.main]}
            />
          }
        >
          <Text variant="titleMedium">
            {t('reels.errorTitle', 'Couldn’t load reels')}
          </Text>
          <Text style={[styles.muted, { color: colors.text.secondary }]}>
            {error}
          </Text>
          <Text style={[styles.muted, { color: colors.text.secondary }]}>
            {t('reels.pullToRefresh', 'Pull down to refresh')}
          </Text>
        </ScrollView>
      </View>
    );
  }

  if (!items.length) {
    return (
      <View style={[styles.root, { backgroundColor: colors.pageBackground }]}>
        {backButton}
        <ScrollView
          contentContainerStyle={[
            styles.center,
            { flexGrow: 1, paddingBottom: bottomPad, gap: 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onPullRefresh()}
              tintColor={colors.primary.main}
              colors={[colors.primary.main]}
            />
          }
        >
          <ReelsEmptyIllustration />
          <Text
            variant="titleMedium"
            style={{ color: colors.text.primary, textAlign: 'center' }}
          >
            {t('reels.emptyTitle', 'No short videos here yet')}
          </Text>
          <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>
            {t(
              'reels.empty',
              'There are no short product videos in this country yet. Browse the catalog meanwhile.'
            )}
          </Text>
          <Button mode="contained" onPress={onGoHome} style={{ marginTop: 8 }}>
            {t('reels.emptyGoHome', 'Go to Home')}
          </Button>
          {persona.activePersona === 'business' ? (
            <Button mode="outlined" onPress={onCreateReel}>
              {t('reels.emptyCreate', 'Create a reel')}
            </Button>
          ) : null}
          <Text style={[styles.muted, { color: colors.text.secondary }]}>
            {t('reels.pullToRefresh', 'Pull down to refresh')}
          </Text>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <FlatList
        ref={listRef}
        style={styles.black}
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        pagingEnabled
        snapToInterval={height}
        getItemLayout={(_, index) => ({
          length: height,
          offset: height * index,
          index,
        })}
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        onScroll={reportTabBarScroll}
        scrollEventThrottle={16}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={refreshControl}
        bounces={activeIndex === 0}
        alwaysBounceVertical={activeIndex === 0}
        windowSize={3}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        removeClippedSubviews
        onScrollToIndexFailed={({ index }) => {
          setTimeout(() => {
            listRef.current?.scrollToIndex({ index, animated: true });
          }, 250);
        }}
      />
      {backButton}
      <CatalogVariantPickerDialog
        open={pickerOpen}
        item={pickerItem}
        onDismiss={closePicker}
        onConfirm={onPickerConfirm}
        confirmLabel={confirmLabel}
      />
      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={2500}>
        {snack}
      </Snackbar>
    </View>
  );
}

export default observer(ReelsFeedScreen);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  black: { flex: 1, backgroundColor: '#000' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  muted: { marginTop: 8, textAlign: 'center' },
});
