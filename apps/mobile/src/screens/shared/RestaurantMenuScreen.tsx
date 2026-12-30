import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  View,
  type ViewToken,
} from 'react-native';
import { Button, Dialog, Portal, Snackbar, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import { useStore } from '../../stores/RootStore';
import { useCatalogOrigin } from '../../hooks/useCatalogOrigin';
import { useRestaurantMenu } from '../../hooks/useRestaurantMenu';
import { msUntilRestaurantRefresh } from '../../utils/restaurantAvailabilityRefresh';
import { useTrackStorePageView } from '../../hooks/useTrackStorePageView';
import {
  placeOrderParamsFromCatalog,
  useCatalogVariantFlow,
} from '../../hooks/useCatalogVariantFlow';
import { CatalogVariantPickerDialog } from '../../components/browse/CatalogVariantPickerDialog';
import {
  RestaurantLogo,
  modeIcon,
  modeLabel,
  useRestaurantOpenLine,
} from '../../components/food/RestaurantBits';
import {
  fetchAuthenticatedInventoryItemById,
  fetchPublicInventoryItemById,
} from '../../services/inventoryItemsApi';
import { formatNextOpening } from '../../utils/foodAvailability';
import { MerchantDelayNote, MerchantPresenceLine } from '../../components/store/MerchantPresenceLine';
import { formatMoney } from '../../utils/money';
import { formatDistanceKm } from '../../utils/formatDistanceKm';
import { formatStoreTime, storeHoursRows, storeTodayDay } from '../../utils/storeHeader';
import { safeWebsiteHref, websiteDisplayDomain } from '../../utils/businessWebsite';
import {
  defaultMode,
  dishPrice,
  offeredModes,
  restaurantCoverUri,
  restaurantName,
  restaurantPlaceParts,
  typicalPrepMinutes,
} from '../../utils/restaurants';
import {
  activeSectionFor,
  buildMenuRows,
  locationCartSummary,
  type MenuRow,
} from '../../utils/restaurantMenuRows';
import { storeWebUrl } from '../../utils/storeWebUrl';
import { getEnv } from '../../config/auth0';
import type {
  RestaurantDish,
  RestaurantOrderMode,
  RestaurantRow,
} from '../../types/restaurants';
import type { CatalogInventoryItem } from '../../types/inventoryCatalog';

const COVER_HEIGHT = 200;
const VIEWABILITY = { itemVisiblePercentThreshold: 10 };
const FALLBACK_COVER = require('../../../assets/restaurants/cover-table.jpg');

type Nav = {
  navigate: (name: string, params?: object) => void;
  replace: (name: string, params?: object) => void;
  goBack: () => void;
};

export type RestaurantMenuParams = { locationId: string };

function RestaurantMenuScreen() {
  const { t, i18n } = useTranslation();
  const route = useRoute();
  const navigation = useNavigation() as unknown as Nav;
  const { locationId } = (route.params ?? {}) as RestaurantMenuParams;
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { auth, cart } = useStore();
  const { origin, resolved } = useCatalogOrigin(true);
  const { menu, header, loading, error, notFound, refetch } = useRestaurantMenu(locationId, {
    origin,
    enabled: resolved,
  });

  useEffect(() => {
    const wait = msUntilRestaurantRefresh(menu);
    if (wait == null) return;
    const timer = setTimeout(() => {
      void refetch();
    }, wait);
    return () => clearTimeout(timer);
  }, [menu, refetch]);
  const [modeChoice, setModeChoice] = useState<RestaurantOrderMode | null>(null);
  const [activeSection, setActiveSection] = useState(0);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [busyDish, setBusyDish] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const listRef = useRef<FlatList<MenuRow>>(null);
  // Boost stats: count this restaurant page open (fire-and-forget, once per mount, not for owner/staff).
  const restaurantLoaded =
    !!menu && !notFound && menu.restaurant.is_restaurant !== false;
  useTrackStorePageView({
    locationId: restaurantLoaded ? menu?.restaurant.business_location_id : null,
    businessId: restaurantLoaded ? menu?.restaurant.business_id : null,
    ready: restaurantLoaded,
  });

  const modes = offeredModes(header?.order_modes);
  const mode: RestaurantOrderMode =
    modeChoice && modes.includes(modeChoice) ? modeChoice : defaultMode(header?.order_modes);

  const { rows, sectionRowIndex, titles } = useMemo(
    () =>
      buildMenuRows(menu?.sections ?? [], t('restaurants.menu.other', 'Other'), i18n.language),
    [menu?.sections, t, i18n.language]
  );
  const allDishes = useMemo(
    () => (menu?.sections ?? []).flatMap((s) => s.dishes),
    [menu?.sections]
  );

  // Missing restaurant (not a location, or no public dishes): fall back to the store page.
  useEffect(() => {
    // A location with dishes that is not a restaurant keeps the classic store page.
    if (notFound || menu?.restaurant.is_restaurant === false) {
      navigation.replace('StoreDetail', { businessId: locationId, foodOnly: true, classic: true });
    }
  }, [locationId, navigation, notFound, menu?.restaurant.is_restaurant]);

  const variantFlow = useCatalogVariantFlow({
    onPlaceOrder: (item: CatalogInventoryItem, cartVariantId?: string, quantity?: number) =>
      navigation.navigate('PlaceOrder', placeOrderParamsFromCatalog(item, cartVariantId, quantity)),
    onCartResult: (result) =>
      setSnack(result === 'added' ? t('cart.itemAdded', 'Added to cart') : t('cart.itemUpdated', 'Cart updated')),
  });

  const addDish = useCallback(
    async (dish: RestaurantDish) => {
      if (busyDish) return;
      if (header?.orders_paused === true) {
        setSnack(
          t(
            'restaurants.pausedNow',
            'Temporarily not accepting orders. You can still browse the menu.'
          )
        );
        return;
      }
      if (dish.food_availability?.is_available_now === false) return;
      setBusyDish(dish.inventory_item_id);
      try {
        // The cart line needs the full listing (variants, stock, limits): fetched on tap only.
        const fetchOne = auth.isAuthenticated
          ? fetchAuthenticatedInventoryItemById
          : fetchPublicInventoryItemById;
        const res = await fetchOne(dish.inventory_item_id);
        if (!res.success || !res.data) throw new Error(res.message || 'Failed');
        if (res.data.orders_paused === true) {
          setSnack(
            t(
              'restaurants.pausedNow',
              'Temporarily not accepting orders. You can still browse the menu.'
            )
          );
          return;
        }
        variantFlow.requestAddToCart(res.data);
      } catch {
        setSnack(t('restaurants.menu.addFailed', 'We couldn’t add this dish. Try again.'));
      } finally {
        setBusyDish(null);
      }
    },
    [auth.isAuthenticated, busyDish, header?.orders_paused, t, variantFlow]
  );

  // Remove one of this dish: the most recently added line of the listing goes down by one
  // (or is removed at 1, or at its minimum order quantity). No network call: cart lines are local.
  const removeDish = useCallback(
    (dish: RestaurantDish) => {
      const lines = cart.items.filter((l) => l.inventoryItemId === dish.inventory_item_id);
      const line = lines[lines.length - 1];
      if (!line) return;
      const min = line.itemData.minOrderQuantity ?? 1;
      if (line.quantity - 1 < Math.max(1, min)) cart.removeLine(line.inventoryItemId, line.variantId);
      else cart.updateQuantity(line.inventoryItemId, line.quantity - 1, line.variantId);
    },
    [cart]
  );

  const openDish = useCallback(
    (dish: RestaurantDish) => navigation.navigate('InventoryItemDetail', { inventoryItemId: dish.inventory_item_id }),
    [navigation]
  );

  const onShare = useCallback(async () => {
    const url = storeWebUrl(locationId, getEnv().apiUrl);
    const name = header ? restaurantName(header) : '';
    await Share.share({
      message: t('restaurants.menu.shareMessage', 'See the {{name}} menu on Rendasua: {{url}}', { name, url }),
      url,
    });
  }, [header, locationId, t]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const jumpTo = useCallback(
    (i: number) => {
      setActiveSection(i);
      const index = sectionRowIndex[i];
      if (index == null) return;
      listRef.current?.scrollToIndex({ index, viewOffset: 52, animated: true });
    },
    [sectionRowIndex]
  );

  const onViewable = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems.find((v) => v.index != null && v.index > 1);
      if (first?.index != null) setActiveSection(activeSectionFor(first.index, sectionIndexRef.current));
    }
  ).current;
  const sectionIndexRef = useRef<number[]>([]);
  sectionIndexRef.current = sectionRowIndex;

  const summary = locationCartSummary(cart.items, locationId, mode);

  const renderRow = useCallback(
    ({ item }: { item: MenuRow }) => {
      if (item.type === 'header') {
        return header ? (
          <MenuHeader
            restaurant={header}
            modes={modes}
            mode={mode}
            prepMinutes={typicalPrepMinutes(allDishes)}
            onMode={setModeChoice}
            onHours={() => setHoursOpen(true)}
            onBack={() => navigation.goBack()}
            onShare={() => void onShare()}
            topInset={insets.top}
          />
        ) : (
          <View style={{ height: COVER_HEIGHT }} />
        );
      }
      if (item.type === 'chips') {
        return (
          <SectionChips titles={titles} active={activeSection} onPress={jumpTo} />
        );
      }
      if (item.type === 'section') {
        return (
          <View style={[styles.sectionHead, { backgroundColor: colors.pageBackground }]}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>{item.title}</Text>
          </View>
        );
      }
      return (
        <DishRow
          dish={item.dish}
          mode={mode}
          last={item.last}
          inCart={cart.quantityForListing(item.dish.inventory_item_id)}
          busy={busyDish === item.dish.inventory_item_id}
          paused={header?.orders_paused === true}
          onOpen={openDish}
          onAdd={addDish}
          onRemove={removeDish}
        />
      );
    },
    // cart.items keeps in-cart counts fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [header, modes.join(), mode, allDishes, titles, activeSection, busyDish, cart.items, insets.top, colors]
  );

  const showSpinner = loading && !menu;

  return (
    <View style={[styles.page, { backgroundColor: colors.surface }]} testID="restaurant-menu-screen">
      <FlatList
        ref={listRef}
        data={showSpinner || !menu ? rows.slice(0, 1) : rows}
        keyExtractor={(row) => (row.type === 'section' || row.type === 'dish' ? row.key : row.type)}
        renderItem={renderRow}
        stickyHeaderIndices={menu ? [1] : undefined}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABILITY}
        onScrollToIndexFailed={({ index, averageItemLength }) =>
          listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: true })
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        contentContainerStyle={{ paddingBottom: summary.count > 0 ? 110 : insets.bottom + spacing.lg }}
        ListFooterComponent={
          showSpinner ? (
            <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary.main} />
          ) : error && !menu ? (
            <View style={styles.errorBox}>
              <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>
                {t('restaurants.menu.loadError', 'We couldn’t load the menu.')}
              </Text>
              <Button mode="outlined" onPress={() => void refetch()} style={{ marginTop: 8 }}>
                {t('common.retry', 'Retry')}
              </Button>
            </View>
          ) : null
        }
        removeClippedSubviews={false}
      />
      {summary.count > 0 ? (
        <Pressable
          onPress={() => {
            // Carry the chosen order mode into cart checkout (preselected, still changeable).
            cart.setCheckoutModeHint(locationId, mode);
            navigation.navigate('Cart');
          }}
          accessibilityRole="button"
          style={[
            styles.cartBar,
            { backgroundColor: colors.primary.main, bottom: Math.max(insets.bottom, 12) },
          ]}
          testID="restaurant-cart-bar"
        >
          <View style={[styles.cartCount, { backgroundColor: colors.accent.main }]}>
            <Text style={[styles.cartCountText, { color: colors.accent.ink }]}>{summary.count}</Text>
          </View>
          <Text style={[styles.cartLabel, { color: colors.primary.contrast }]}>
            {t('restaurants.menu.viewCart', 'View cart')}
          </Text>
          <Text style={[styles.cartTotal, { color: colors.primary.contrast }]}>
            {summary.currency ? formatMoney(summary.total, summary.currency) : ''}
          </Text>
        </Pressable>
      ) : null}
      {header ? (
        <HoursDialog restaurant={header} visible={hoursOpen} onClose={() => setHoursOpen(false)} />
      ) : null}
      <CatalogVariantPickerDialog
        open={variantFlow.pickerOpen}
        item={variantFlow.pickerItem}
        onDismiss={variantFlow.closePicker}
        onConfirm={variantFlow.onPickerConfirm}
        confirmLabel={variantFlow.confirmLabel}
      />
      <Snackbar
        visible={snack != null}
        onDismiss={() => setSnack(null)}
        duration={2500}
        style={{ marginBottom: summary.count > 0 ? 84 : 0 }}
      >
        {snack}
      </Snackbar>
    </View>
  );
}

function MenuHeader({
  restaurant,
  modes,
  mode,
  prepMinutes,
  onMode,
  onHours,
  onBack,
  onShare,
  topInset,
}: {
  restaurant: RestaurantRow;
  modes: RestaurantOrderMode[];
  mode: RestaurantOrderMode;
  prepMinutes: number | null;
  onMode: (m: RestaurantOrderMode) => void;
  onHours: () => void;
  onBack: () => void;
  onShare: () => void;
  topInset: number;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const name = restaurantName(restaurant);
  const km = formatDistanceKm(restaurant.distance_meters);
  const meta = [
    ...restaurantPlaceParts(restaurant),
    km ? t('foods.distanceFromYou', '{{km}} km from you', { km }) : null,
  ].filter(Boolean);
  const open = useRestaurantOpenLine(restaurant);
  const todayRow = storeHoursRows(restaurant.operating_hours, storeTodayDay(restaurant)).find((r) => r.isToday);
  const websiteHref = safeWebsiteHref(restaurant.website_url);
  const lang = i18n.language ?? 'en';
  const todayHours = todayRow
    ? todayRow.closed
      ? t('restaurants.menu.closedToday', 'Closed today')
      : t('restaurants.menu.todayHours', 'Today {{open}} – {{close}}', {
          open: formatStoreTime(todayRow.open, lang),
          close: formatStoreTime(todayRow.close, lang),
        })
    : null;
  const cover = restaurantCoverUri(restaurant);

  const subtitle = (m: RestaurantOrderMode) => {
    if (m === 'delivery') return t('restaurants.menu.modeHint.delivery', 'To your door');
    if (m === 'eat_in') return t('restaurants.menu.modeHint.eatIn', 'At a table');
    return prepMinutes
      ? t('restaurants.menu.modeHint.pickupReady', 'Ready in ~{{min}} min', { min: prepMinutes })
      : t('restaurants.menu.modeHint.pickup', 'At the counter');
  };

  return (
    <View style={{ backgroundColor: colors.surface }} testID="restaurant-menu-header">
      <View style={styles.cover}>
        <Image
          source={cover ? { uri: cover } : FALLBACK_COVER}
          // Bundled fallback carries its pixel size (960x540); without an explicit size it can
          // draw past the cover box on native and run behind the header text.
          style={styles.coverImage}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
        <View style={[styles.coverButtons, { top: topInset + 8 }]}>
          <RoundButton icon="chevron-left" label={t('common.back', 'Back')} onPress={onBack} />
          <RoundButton icon="share-variant-outline" label={t('restaurants.menu.share', 'Share')} onPress={onShare} />
        </View>
      </View>
      <View style={styles.headBody}>
        <View style={styles.headLogo}>
          <RestaurantLogo name={name} logoUrl={restaurant.logo_url} size={72} />
        </View>
        {/* Panel keeps the name, place and hours readable if the cover photo shows behind them. */}
        <View style={styles.headPanel} testID="restaurant-header-panel">
          <Text style={[styles.headName, { color: colors.text.primary }]} accessibilityRole="header">
            {name}
          </Text>
          {meta.length > 0 ? (
            <Text style={[styles.headMeta, { color: colors.text.secondary }]}>{meta.join(' · ')}</Text>
          ) : null}
          {restaurant.orders_paused ? (
            <Text style={[styles.headMeta, { color: colors.warning.dark, marginTop: 4 }]}>
              {t(
                'restaurants.pausedNow',
                'Temporarily not accepting orders. You can still browse the menu.'
              )}
            </Text>
          ) : null}
          <View style={styles.openRow}>
            {open ? (
              <View style={styles.openLeft}>
                <View
                  style={[styles.openDot, { backgroundColor: open.open ? colors.cta.light : colors.text.muted }]}
                />
                <Text
                  style={[styles.openText, { color: open.open ? colors.cta.main : colors.text.secondary }]}
                  numberOfLines={1}
                >
                  {open.open ? t('stores.header.openNow', 'Open now') : open.label}
                  {open.detail ? (
                    <Text style={{ color: colors.text.secondary, fontFamily: fontFamily.regular }}>
                      {` · ${open.detail}`}
                    </Text>
                  ) : null}
                </Text>
              </View>
            ) : (
              <View />
            )}
            {todayHours ? (
              <Pressable onPress={onHours} accessibilityRole="button" hitSlop={8}>
                <Text style={[styles.hoursLink, { color: colors.primary.main }]}>{todayHours} ›</Text>
              </Pressable>
            ) : websiteHref ? (
              // No hours today, but the info dialog still carries the website.
              <Pressable onPress={onHours} accessibilityRole="button" hitSlop={8} testID="restaurant-info-link">
                <Text style={[styles.hoursLink, { color: colors.primary.main }]}>
                  {t('stores.header.info', 'Info')} ›
                </Text>
              </Pressable>
            ) : null}
        </View>
          <MerchantPresenceLine presence={restaurant.presence} style={{ marginTop: 6 }} />
          <MerchantDelayNote source={restaurant} style={{ marginTop: 6 }} />
        </View>
        {modes.length > 1 ? (
          <View
            style={[styles.modeSwitch, { backgroundColor: colors.surfaceInput ?? '#F1F3F7' }]}
            accessibilityRole="tablist"
            testID="restaurant-mode-switch"
          >
            {modes.map((m) => {
              const selected = m === mode;
              return (
                <Pressable
                  key={m}
                  onPress={() => onMode(m)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  style={[styles.modeSeg, selected && [styles.modeSegOn, { backgroundColor: colors.surface }]]}
                >
                  <Text
                    style={[styles.modeLabel, { color: selected ? colors.primary.main : colors.text.primary }]}
                  >
                    {modeLabel(t, m)}
                  </Text>
                  <Text style={[styles.modeHint, { color: colors.text.secondary }]} numberOfLines={1}>
                    {subtitle(m)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : modes.length === 1 ? (
          <View style={styles.singleMode}>
            <MaterialCommunityIcons name={modeIcon(modes[0])} size={16} color={colors.primary.main} />
            <Text style={[styles.singleModeText, { color: colors.text.primary }]}>
              {t('restaurants.menu.onlyMode', '{{mode}} only', { mode: modeLabel(t, modes[0]) })}
              <Text style={{ color: colors.text.secondary, fontFamily: fontFamily.regular }}>
                {` · ${subtitle(modes[0])}`}
              </Text>
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.round} hitSlop={6}>
      <MaterialCommunityIcons name={icon} size={24} color="#0F172A" />
    </Pressable>
  );
}

function SectionChips({
  titles,
  active,
  onPress,
}: {
  titles: string[];
  active: number;
  onPress: (i: number) => void;
}) {
  const { colors } = useTheme();
  if (titles.length === 0) return <View />;
  return (
    <View
      style={[styles.chipsBar, { backgroundColor: colors.surface, borderBottomColor: colors.divider }]}
      testID="restaurant-section-chips"
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {titles.map((title, i) => {
          const on = i === active;
          return (
            <Pressable
              key={`${title}-${i}`}
              onPress={() => onPress(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[
                styles.sectionChip,
                { backgroundColor: on ? colors.primary.main : colors.surfaceInput ?? '#F1F3F7' },
              ]}
            >
              <Text style={[styles.sectionChipText, { color: on ? colors.primary.contrast : colors.text.primary }]}>
                {title}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function DishRow({
  dish,
  mode,
  last,
  inCart,
  busy,
  paused = false,
  onOpen,
  onAdd,
  onRemove,
}: {
  dish: RestaurantDish;
  mode: RestaurantOrderMode;
  last: boolean;
  inCart: number;
  busy: boolean;
  paused?: boolean;
  onOpen: (dish: RestaurantDish) => void;
  onAdd: (dish: RestaurantDish) => void;
  onRemove: (dish: RestaurantDish) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { price, original } = dishPrice(dish, mode);
  const unavailable = dish.food_availability?.is_available_now === false;
  const nextOpening = formatNextOpening(
    dish.food_availability?.next_opening_at,
    dish.food_availability?.timezone,
    i18n.language
  );
  return (
    <Pressable
      onPress={() => onOpen(dish)}
      accessibilityRole="button"
      style={[
        styles.dishRow,
        { backgroundColor: colors.surface, borderBottomColor: colors.divider },
        last && { borderBottomWidth: 0 },
      ]}
      testID={`menu-dish-${dish.inventory_item_id}`}
    >
      <View style={styles.dishText}>
        <View style={styles.dishNameRow}>
          <Text style={[styles.dishName, { color: colors.text.primary }]} numberOfLines={2}>
            {dish.name}
          </Text>
          {dish.has_active_deal ? (
            <View style={[styles.dealBadge, { backgroundColor: colors.accent.tint }]}>
              <Text style={[styles.dealText, { color: colors.accent.text }]}>{t('restaurants.menu.deal', 'Deal')}</Text>
            </View>
          ) : null}
        </View>
        {dish.description ? (
          <Text style={[styles.dishDesc, { color: colors.text.secondary }]} numberOfLines={2}>
            {dish.description}
          </Text>
        ) : null}
        <View style={styles.priceRow}>
          {price != null ? (
            <Text style={[styles.dishPrice, { color: colors.primary.main }]}>
              {formatMoney(price, dish.currency)}
            </Text>
          ) : null}
          {original != null ? (
            <Text style={[styles.dishOriginal, { color: colors.text.muted }]}>
              {formatMoney(original, dish.currency)}
            </Text>
          ) : null}
        </View>
        {unavailable ? (
          <Text style={[styles.unavailable, { color: colors.warning.main }]}>
            {dish.food_availability?.is_marked_unavailable_today
              ? t('restaurants.menu.soldOutToday', 'Sold out for today')
              : nextOpening
                ? t('restaurants.menu.opensAt', 'Available again {{when}}', {
                    when: nextOpening,
                  })
                : t('restaurants.menu.notNow', 'Not available right now')}
          </Text>
        ) : null}
      </View>
      <View style={styles.dishImageCol}>
        <View style={[styles.dishImage, { backgroundColor: colors.accent.tint }]}>
          {dish.image_url ? (
            <Image source={{ uri: dish.image_url }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
          ) : (
            <MaterialCommunityIcons name="silverware-variant" size={30} color={colors.accent.text} />
          )}
        </View>
        {unavailable && inCart === 0 ? null : inCart > 0 ? (
          <View
            style={[styles.stepper, { backgroundColor: colors.primary.main, borderColor: colors.primary.main }]}
            testID={`menu-stepper-${dish.inventory_item_id}`}
          >
            <Pressable
              onPress={() => onRemove(dish)}
              accessibilityRole="button"
              accessibilityLabel={t('restaurants.menu.removeOneA11y', 'Remove one {{name}} from cart', {
                name: dish.name,
              })}
              hitSlop={{ top: 8, bottom: 8, left: 8 }}
              style={styles.stepBtn}
              testID={`menu-remove-${dish.inventory_item_id}`}
            >
              <MaterialCommunityIcons name="minus" size={18} color={colors.primary.contrast} />
            </Pressable>
            <Text
              style={[styles.addCount, styles.stepQty, { color: colors.primary.contrast }]}
              testID={`menu-qty-${dish.inventory_item_id}`}
            >
              {inCart}
            </Text>
            <Pressable
              onPress={() => onAdd(dish)}
              disabled={busy || unavailable || paused}
              accessibilityRole="button"
              accessibilityLabel={t('restaurants.menu.addOneA11y', 'Add one more {{name}} to cart', {
                name: dish.name,
              })}
              hitSlop={{ top: 8, bottom: 8, right: 8 }}
              style={styles.stepBtn}
              testID={`menu-add-${dish.inventory_item_id}`}
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.primary.contrast} />
              ) : (
                <MaterialCommunityIcons name="plus" size={18} color={colors.primary.contrast} />
              )}
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => onAdd(dish)}
            disabled={paused}
            accessibilityState={{ disabled: paused }}
            accessibilityRole="button"
            accessibilityLabel={t('restaurants.menu.addA11y', 'Add {{name}} to cart', { name: dish.name })}
            hitSlop={8}
            style={[
              styles.addBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: paused ? 0.4 : 1,
              },
            ]}
            testID={`menu-add-${dish.inventory_item_id}`}
          >
            {busy ? (
              <ActivityIndicator size="small" color={colors.primary.main} />
            ) : (
              <MaterialCommunityIcons name="plus" size={20} color={colors.primary.main} />
            )}
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

function HoursDialog({
  restaurant,
  visible,
  onClose,
}: {
  restaurant: RestaurantRow;
  visible: boolean;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const lang = i18n.language ?? 'en';
  const rows = storeHoursRows(restaurant.operating_hours, storeTodayDay(restaurant));
  const websiteHref = safeWebsiteHref(restaurant.website_url);
  const websiteDomain = websiteHref ? websiteDisplayDomain(websiteHref) : null;
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onClose}>
        <Dialog.Title>
          {websiteHref
            ? t('stores.infoSheet.title', 'Store info')
            : t('restaurants.menu.hoursTitle', 'Opening hours')}
        </Dialog.Title>
        <Dialog.Content>
          {rows.map((r) => (
            <View key={r.day} style={styles.hoursRow}>
              <Text style={{ color: colors.text.primary, fontFamily: r.isToday ? fontFamily.bold : fontFamily.regular }}>
                {t(`stores.days.${r.day}`, r.day)}
              </Text>
              <Text style={{ color: colors.text.secondary, fontFamily: r.isToday ? fontFamily.bold : fontFamily.regular }}>
                {r.closed
                  ? t('restaurants.closed', 'Closed')
                  : `${formatStoreTime(r.open, lang)} – ${formatStoreTime(r.close, lang)}`}
              </Text>
            </View>
          ))}
          {websiteHref ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(websiteHref).catch(() => undefined)}
              style={styles.websiteRow}
              testID="restaurant-info-website"
            >
              <MaterialCommunityIcons name="web" size={18} color={colors.primary.main} />
              <Text style={{ color: colors.primary.main, textDecorationLine: 'underline', flex: 1 }}>
                {websiteDomain}
              </Text>
              <MaterialCommunityIcons name="open-in-new" size={16} color={colors.primary.main} />
            </Pressable>
          ) : null}
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onClose}>{t('common.close', 'Close')}</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  cover: { height: COVER_HEIGHT, backgroundColor: '#1c1410', overflow: 'hidden' },
  coverImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  coverButtons: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headBody: { paddingHorizontal: 16, paddingBottom: 14 },
  headLogo: { marginTop: -40 },
  headPanel: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.98)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E6E1D8',
  },
  headName: { fontFamily: fontFamily.displayBold, fontSize: 24 },
  headMeta: { fontFamily: fontFamily.regular, fontSize: 14, marginTop: 4, lineHeight: 20 },
  openRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
  openLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  openDot: { width: 8, height: 8, borderRadius: 4 },
  openText: { fontFamily: fontFamily.bold, fontSize: 14 },
  hoursLink: { fontFamily: fontFamily.semibold, fontSize: 13 },
  modeSwitch: { flexDirection: 'row', borderRadius: 14, padding: 4, marginTop: 14 },
  modeSeg: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  modeSegOn: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  modeLabel: { fontFamily: fontFamily.bold, fontSize: 14 },
  modeHint: { fontFamily: fontFamily.regular, fontSize: 11, marginTop: 1 },
  singleMode: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  singleModeText: { fontFamily: fontFamily.semibold, fontSize: 14 },
  chipsBar: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  chipsRow: { paddingHorizontal: 16, gap: 8 },
  sectionChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  sectionChipText: { fontFamily: fontFamily.semibold, fontSize: 13 },
  sectionHead: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 },
  sectionTitle: { fontFamily: fontFamily.displayBold, fontSize: 18 },
  dishRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dishText: { flex: 1 },
  dishNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  dishName: { fontFamily: fontFamily.bold, fontSize: 16, flexShrink: 1 },
  dealBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  dealText: { fontFamily: fontFamily.bold, fontSize: 11 },
  dishDesc: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 18, marginTop: 3 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 6 },
  dishPrice: { fontFamily: fontFamily.bold, fontSize: 15 },
  dishOriginal: { fontFamily: fontFamily.regular, fontSize: 13, textDecorationLine: 'line-through' },
  unavailable: { fontFamily: fontFamily.semibold, fontSize: 12, marginTop: 4 },
  dishImageCol: { width: 92, height: 92 },
  dishImage: {
    width: 92,
    height: 92,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  addCount: { fontFamily: fontFamily.bold, fontSize: 14 },
  // Anchored to the thumbnail's bottom-right like the + button; grows left over the photo, not the text.
  stepper: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    height: 34,
    minWidth: 92,
    paddingHorizontal: 1,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  stepBtn: { width: 30, height: 32, alignItems: 'center', justifyContent: 'center' },
  stepQty: { minWidth: 18, textAlign: 'center' },
  errorBox: { padding: 24, alignItems: 'center' },
  websiteRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  cartBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    minHeight: 56,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  cartCount: { minWidth: 26, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  cartCountText: { fontFamily: fontFamily.bold, fontSize: 14 },
  cartLabel: { fontFamily: fontFamily.bold, fontSize: 16, flex: 1 },
  cartTotal: { fontFamily: fontFamily.bold, fontSize: 16 },
});

export default observer(RestaurantMenuScreen);
