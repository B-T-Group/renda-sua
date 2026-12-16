import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, IconButton, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getEnv } from '../../config/auth0';
import { useTheme } from '../../contexts/ThemeContext';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { usePageShare } from '../../hooks/usePageShare';
import { setReelLike, type FeedReel } from '../../services/reelsApi';
import { formatCurrency } from '../../utils/formatters';
import { itemWebUrl, storeWebUrl } from '../../utils/storeWebUrl';
import { AppImage } from '../common/AppImage';
import { ExportOnlyBadge, EXPORT_BRAND_BLUE } from '../exports/ExportOnlyBadge';
import { ReportContentSheet } from './ReportContentSheet';
import { ReelCommentsSheet } from './ReelCommentsSheet';
import {
  REELS_FEED_CHROME_ROW_HEIGHT,
  REELS_FEED_MUTE_TOP_WHEN_CLEAR,
  REELS_FEED_MUTE_TOP_WHEN_HEADER,
  REELS_FEED_NEXT_TOP_OFFSET,
} from './reelsFeedChrome';

type Nav = { navigate: (name: string, params?: object) => void };

interface Props {
  reel: FeedReel;
  showShopperActions?: boolean;
  muted: boolean;
  onToggleMute: () => void;
  showNext?: boolean;
  onNext?: () => void;
  onBuy?: () => void;
  onAddToCart?: () => void;
  inCart?: boolean;
  likeSignal?: number;
}

function useDoubleTapLike(
  reelId: string,
  likeSignal: number,
  liked: boolean,
  setLiked: (value: boolean) => void,
  setLikeCount: React.Dispatch<React.SetStateAction<number>>
) {
  const seen = useRef(likeSignal);
  useEffect(() => {
    if (likeSignal === seen.current || liked) {
      seen.current = likeSignal;
      return;
    }
    seen.current = likeSignal;
    setLiked(true);
    setLikeCount((count) => count + 1);
    void setReelLike(reelId, true).catch(() => {
      setLiked(false);
      setLikeCount((count) => count - 1);
    });
  }, [likeSignal, liked, reelId, setLikeCount, setLiked]);
}

function shareUrlForReel(reel: FeedReel): string {
  const apiUrl = getEnv().apiUrl;
  if (reel.inventoryItemId) return itemWebUrl(reel.inventoryItemId, apiUrl);
  return storeWebUrl(reel.business_id, apiUrl);
}

export function ReelOverlay({
  reel,
  showShopperActions = true,
  muted,
  onToggleMute,
  showNext = false,
  onNext,
  onBuy,
  onAddToCart,
  inCart = false,
  likeSignal = 0,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const bottomClearance = useMainTabContentBottomPadding(12);
  const { shareNative } = usePageShare();
  const [liked, setLiked] = useState(reel.liked ?? false);
  const [likeCount, setLikeCount] = useState(reel.like_count);
  useDoubleTapLike(reel.id, likeSignal, liked, setLiked, setLikeCount);
  const [reportOpen, setReportOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const { flags } = useClientFlags();

  const toggleLike = async () => {
    const next = !liked;
    setLiked(next);
    setLikeCount((c) => c + (next ? 1 : -1));
    try {
      await setReelLike(reel.id, next);
    } catch {
      setLiked(!next);
      setLikeCount((c) => c + (next ? -1 : 1));
    }
  };

  const onShare = () => {
    void shareNative({
      url: shareUrlForReel(reel),
      title: reel.productName ?? reel.caption ?? reel.business.name,
      text: reel.caption ?? reel.productName ?? undefined,
    });
  };

  const onOpenStore = useCallback(() => {
    (navigation as Nav).navigate('StoreDetail', { businessId: reel.business_id });
  }, [navigation, reel.business_id]);

  const priceLabel = useMemo(() => {
    if (reel.price == null || !reel.currency) return null;
    return formatCurrency(reel.price, reel.currency, i18n.language);
  }, [i18n.language, reel.currency, reel.price]);

  return (
    <>
      <View
        style={[styles.overlay, { paddingBottom: bottomClearance }]}
        pointerEvents="box-none"
      >
        <IconButton
          icon={muted ? 'volume-off' : 'volume-high'}
          iconColor="#fff"
          containerColor="rgba(0,0,0,0.45)"
          size={22}
          onPress={onToggleMute}
          accessibilityLabel={
            muted
              ? t('reels.unmute', 'Unmute')
              : t('reels.mute', 'Mute')
          }
          style={[
            showShopperActions ? styles.muteBtnRight : styles.muteBtnLeft,
            { top: insets.top + (showShopperActions ? REELS_FEED_MUTE_TOP_WHEN_CLEAR : REELS_FEED_MUTE_TOP_WHEN_HEADER) },
          ]}
        />
        {showNext && onNext ? (
          <Button
            mode="contained"
            icon="chevron-down"
            onPress={onNext}
            style={[
              styles.nextBtn,
              { top: insets.top + (showShopperActions ? REELS_FEED_MUTE_TOP_WHEN_CLEAR : REELS_FEED_MUTE_TOP_WHEN_HEADER) + REELS_FEED_NEXT_TOP_OFFSET },
            ]}
            buttonColor={colors.primary.main}
          >
            {t('reels.next', 'Next')}
          </Button>
        ) : null}
        {showShopperActions ? (
          <View style={[styles.rail, { bottom: bottomClearance + 120 }]}>
            <Pressable onPress={() => void toggleLike()} style={styles.railBtn}>
              <MaterialCommunityIcons
                name={liked ? 'heart' : 'heart-outline'}
                size={28}
                color={liked ? colors.error.main : '#fff'}
              />
              <Text style={styles.railLabel}>{likeCount}</Text>
            </Pressable>
            {flags.reels_comments_enabled ? (
              <Pressable
                onPress={() => setCommentsOpen(true)}
                style={styles.railBtn}
              >
                <MaterialCommunityIcons
                  name="comment-outline"
                  size={28}
                  color="#fff"
                />
              </Pressable>
            ) : null}
            <Pressable onPress={onShare} style={styles.railBtn}>
              <MaterialCommunityIcons name="share-variant" size={28} color="#fff" />
            </Pressable>
            <Pressable onPress={() => setReportOpen(true)} style={styles.railBtn}>
              <MaterialCommunityIcons name="flag-outline" size={28} color="#fff" />
            </Pressable>
          </View>
        ) : null}
        <View style={styles.bottom} pointerEvents="box-none">
          {reel.export_only ? (
            <View style={{ flexDirection: 'row', marginBottom: 8 }}>
              <ExportOnlyBadge variant="inline" />
            </View>
          ) : null}
          {reel.caption ? (
            <Text style={[styles.railLabel, { marginBottom: 8 }]} numberOfLines={2}>
              {reel.caption}
            </Text>
          ) : null}
          <ReelProductRow
            reel={reel}
            priceLabel={priceLabel}
            showShopperActions={showShopperActions}
            inCart={inCart}
            onBuy={onBuy}
            onAddToCart={onAddToCart}
            onOpenStore={onOpenStore}
            navigation={navigation as Nav}
            colors={colors}
            t={t}
          />
        </View>
      </View>
      <ReportContentSheet
        visible={reportOpen}
        subjectType="reel"
        subjectId={reel.id}
        businessId={reel.business_id}
        onDismiss={() => setReportOpen(false)}
      />
      {flags.reels_comments_enabled ? (
        <ReelCommentsSheet
          visible={commentsOpen}
          reelId={reel.id}
          onDismiss={() => setCommentsOpen(false)}
        />
      ) : null}
    </>
  );
}

function ReelProductRow(props: {
  reel: FeedReel;
  priceLabel: string | null;
  showShopperActions: boolean;
  inCart: boolean;
  onBuy?: () => void;
  onAddToCart?: () => void;
  onOpenStore: () => void;
  navigation: Nav;
  colors: ReturnType<typeof useTheme>['colors'];
  t: (key: string, fallback: string) => string;
}) {
  const {
    reel,
    priceLabel,
    showShopperActions,
    inCart,
    onBuy,
    onAddToCart,
    onOpenStore,
    navigation,
    colors,
    t,
  } = props;
  const title =
    reel.productName?.trim() ||
    reel.caption?.trim() ||
    reel.business.name;
  const cta = resolvePrimaryCta({
    reel,
    showShopperActions,
    onBuy,
    navigation,
    onOpenStore,
    t,
  });

  return (
    <View style={styles.productCard}>
      <AppImage uri={reel.thumbnail_url} style={styles.productThumb} />
      <View style={styles.productMeta}>
        <Text style={styles.productName} numberOfLines={1}>
          {title}
        </Text>
        {priceLabel ? (
          <Text style={styles.productPrice} numberOfLines={1}>
            {priceLabel}
          </Text>
        ) : null}
        <Pressable onPress={onOpenStore}>
          <Text style={styles.storeName} numberOfLines={1}>
            {reel.business.name}
          </Text>
        </Pressable>
        {cta?.kind === 'unavailable' ? (
          <Text style={styles.unavailable} numberOfLines={2}>
            {cta.label}
          </Text>
        ) : null}
      </View>
      {cta?.kind === 'button' ? (
        <View style={styles.productActions}>
          <Button
            testID={cta.testID}
            mode="contained"
            icon={cta.icon}
            onPress={cta.onPress}
            buttonColor={cta.buttonColor ?? colors.primary.main}
            textColor="#ffffff"
            compact
            style={styles.buyBtn}
          >
            {cta.label}
          </Button>
          {cta.showCart && onAddToCart ? (
            <IconButton
              icon={inCart ? 'cart-check' : 'cart-plus'}
              iconColor="#fff"
              containerColor={
                inCart ? colors.primary.main : 'rgba(0,0,0,0.45)'
              }
              size={22}
              onPress={onAddToCart}
              accessibilityLabel={t('cart.addToCart', 'Add to cart')}
              style={styles.sideBtn}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

type PrimaryCta =
  | {
      kind: 'button';
      label: string;
      onPress: () => void;
      icon?: string;
      buttonColor?: string;
      testID?: string;
      showCart?: boolean;
    }
  | { kind: 'unavailable'; label: string }
  | null;

function resolvePrimaryCta(input: {
  reel: FeedReel;
  showShopperActions: boolean;
  onBuy?: () => void;
  navigation: Nav;
  onOpenStore: () => void;
  t: (key: string, fallback: string) => string;
}): PrimaryCta {
  const { reel, showShopperActions, onBuy, navigation, onOpenStore, t } = input;
  if (!showShopperActions) return null;
  if (reel.export_only && reel.inventoryItemId) {
    return {
      kind: 'button',
      label: t('reels.viewProduct', 'View product'),
      icon: 'airplane-takeoff',
      buttonColor: EXPORT_BRAND_BLUE,
      testID: 'reel-export-view-product',
      onPress: () =>
        navigation.navigate('InventoryItemDetail', {
          inventoryItemId: reel.inventoryItemId,
        }),
    };
  }
  if (reel.rentalListingId) {
    return {
      kind: 'button',
      label: t('reels.viewRental', 'View rental'),
      icon: 'calendar-clock',
      onPress: () =>
        navigation.navigate('RentalListingDetail', {
          listingId: reel.rentalListingId,
        }),
    };
  }
  if (reel.purchasable && reel.inventoryItemId && onBuy) {
    return {
      kind: 'button',
      label: t('reels.buy', 'Buy'),
      onPress: onBuy,
      showCart: true,
    };
  }
  if (reel.subject_type === 'item' || reel.subject_type === 'rental') {
    return {
      kind: 'unavailable',
      label: t('reels.notAvailableInMarket', 'Not available in your area'),
    };
  }
  return {
    kind: 'button',
    label: t('reels.openStore', 'Open store'),
    icon: 'storefront-outline',
    onPress: onOpenStore,
  };
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
  },
  muteBtnRight: {
    position: 'absolute',
    right: 4,
    zIndex: 20,
    margin: 0,
    width: REELS_FEED_CHROME_ROW_HEIGHT,
    height: REELS_FEED_CHROME_ROW_HEIGHT,
  },
  muteBtnLeft: {
    position: 'absolute',
    left: 4,
    zIndex: 20,
    margin: 0,
    width: REELS_FEED_CHROME_ROW_HEIGHT,
    height: REELS_FEED_CHROME_ROW_HEIGHT,
  },
  nextBtn: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 20,
  },
  rail: {
    position: 'absolute',
    right: 10,
    alignItems: 'center',
    gap: 16,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 28,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  railBtn: { alignItems: 'center', minWidth: 36 },
  railLabel: {
    color: '#fff',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '600',
  },
  bottom: { width: '100%', paddingRight: 56 },
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 14,
    padding: 10,
  },
  productThumb: { width: 56, height: 56, borderRadius: 10 },
  productMeta: { flex: 1, minWidth: 0 },
  productName: { color: '#fff', fontSize: 14, fontWeight: '700' },
  productPrice: { color: '#fff', fontSize: 13, fontWeight: '600', marginTop: 2 },
  storeName: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
  unavailable: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 4 },
  productActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sideBtn: { margin: 0 },
  buyBtn: { minWidth: 88 },
});
