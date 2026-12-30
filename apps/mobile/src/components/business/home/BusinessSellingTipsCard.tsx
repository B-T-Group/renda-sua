import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import type { MeUser } from '../../../types/me';
import { useClientFlags } from '../../../contexts/ClientFlagsContext';
import { getEnv } from '../../../config/auth0';
import { capturePostHogEvent } from '../../../services/posthog';
import type { BusinessRootStackParamList } from '../../../navigation/types';
import type { DashboardAggregates } from '../../../types/business/dashboard';
import { navigateBusinessOrdersTab } from '../../../utils/navigateBusinessTabs';
import { whatsappShareUrl } from '../../../utils/storeQr';
import { storePosterWebUrl, storeWebUrl } from '../../../utils/storeWebUrl';
import {
  parseDismissedTips,
  selectSellingTips,
  sellingTipsStorageKey,
  type SellingTipId,
} from '../../../utils/businessSellingTips';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const TIP_ICONS: Record<SellingTipId, IconName> = {
  whatsapp: 'whatsapp',
  qr_poster: 'qrcode',
  variety: 'shape-plus-outline',
  clear_photos: 'image-outline',
  reel: 'movie-open-play-outline',
  profile: 'store-edit-outline',
  respond_orders: 'lightning-bolt-outline',
  website: 'web',
};

type Copy = { title: [string, string]; body: [string, string]; cta: [string, string] };

const TIP_COPY: Record<SellingTipId, Copy> = {
  whatsapp: {
    title: ['business.sellingTips.whatsapp.title', 'Share your store on WhatsApp'],
    body: ['business.sellingTips.whatsapp.body', 'Send your store link to contacts, groups and your Status so more people can find you.'],
    cta: ['business.sellingTips.whatsapp.cta', 'Share on WhatsApp'],
  },
  qr_poster: {
    title: ['business.sellingTips.qr.title', 'Show your store QR code'],
    body: ['business.sellingTips.qr.body', 'Print it and paste it at your shop entrance so passers-by can open your store.'],
    cta: ['business.sellingTips.qr.cta', 'Print poster'],
  },
  variety: {
    title: ['business.sellingTips.variety.title', 'Add a variety of listings'],
    body: ['business.sellingTips.variety.body', 'More choice gives shoppers more reasons to visit your store and come back.'],
    cta: ['business.sellingTips.variety.cta', 'Add an item'],
  },
  clear_photos: {
    title: ['business.sellingTips.photos.title', 'Upload clear photos'],
    body: ['business.sellingTips.photos.body', 'Bright, sharp photos on a plain background help shoppers see what you sell.'],
    cta: ['business.sellingTips.photos.cta', 'Review my items'],
  },
  reel: {
    title: ['business.sellingTips.reel.title', 'Create video reels'],
    body: ['business.sellingTips.reel.body', 'Short videos of your products help shoppers discover them in the reels feed.'],
    cta: ['business.sellingTips.reel.cta', 'Create a reel'],
  },
  profile: {
    title: ['business.sellingTips.profile.title', 'Complete your store profile'],
    body: ['business.sellingTips.profile.body', 'Add your logo and opening hours so shoppers recognize your store and know when to visit.'],
    cta: ['business.sellingTips.profile.cta', 'Edit store profile'],
  },
  respond_orders: {
    title: ['business.sellingTips.orders.title', 'Respond to orders quickly'],
    body: ['business.sellingTips.orders.body', 'Confirm new orders soon so customers get a smooth experience and come back.'],
    cta: ['business.sellingTips.orders.cta', 'See orders'],
  },
  website: {
    title: ['business.sellingTips.website.title', 'Add your website link'],
    body: ['business.sellingTips.website.body', 'If you have a website, add it so shoppers can learn more about your business.'],
    cta: ['business.sellingTips.website.cta', 'Add website'],
  },
};

type Props = {
  aggregates: DashboardAggregates | null | undefined;
  mainInterest?: string | null;
  /** Profile Home already loaded (no extra request from this card). */
  me: MeUser | null | undefined;
};

/**
 * "Selling tips" on business Home: one compact card that pages through tips
 * (previous/next arrows). Each tip opens the real feature in one tap and can be
 * dismissed ("Got it"), remembered on this device per business. Uses only data
 * Home already loads (aggregates, profile, flags); no extra request.
 */
export function BusinessSellingTipsCard({ aggregates, mainInterest, me }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const { flags } = useClientFlags();
  const business = me?.business;
  const businessId: string | undefined = business?.id;
  const [dismissed, setDismissed] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const viewed = useRef<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    if (!businessId) {
      setDismissed([]);
      return undefined;
    }
    AsyncStorage.getItem(sellingTipsStorageKey(businessId))
      .then((raw) => {
        if (alive) setDismissed(parseDismissedTips(raw));
      })
      .catch(() => {
        if (alive) setDismissed([]);
      });
    return () => {
      alive = false;
    };
  }, [businessId]);

  const tips = useMemo(
    () =>
      dismissed === null
        ? []
        : selectSellingTips({
            aggregates,
            mainInterest: mainInterest ?? business?.main_interest,
            websiteUrl: business?.website_url,
            reelsAvailable: !!flags.reels_enabled,
            dismissed,
          }),
    [aggregates, business?.main_interest, business?.website_url, dismissed, flags.reels_enabled, mainInterest]
  );

  const safeIndex = tips.length === 0 ? 0 : Math.min(index, tips.length - 1);
  const current = tips[safeIndex];

  useEffect(() => {
    if (!current || viewed.current.has(current)) return;
    viewed.current.add(current);
    capturePostHogEvent('selling_tip_viewed', { tip_id: current, platform: 'mobile' });
  }, [current]);

  const runAction = useCallback(
    (id: SellingTipId) => {
      capturePostHogEvent('selling_tip_action', { tip_id: id, platform: 'mobile' });
      const apiUrl = getEnv().apiUrl;
      switch (id) {
        case 'whatsapp': {
          if (!businessId) return;
          const url = storeWebUrl(businessId, apiUrl);
          const message = t('stores.shareMessage', 'Check out {{name}} on Rendasua: {{url}}', {
            name: business?.name ?? t('stores.unnamed', 'Store'),
            url,
          });
          void Linking.openURL(whatsappShareUrl(message)).catch(() => undefined);
          return;
        }
        case 'qr_poster': {
          if (!businessId) return;
          // The poster page resolves a business id to its primary location.
          navigation.navigate('BusinessStorePoster', {
            locationId: businessId,
            locationName: business?.name ?? '',
            storeUrl: storeWebUrl(businessId, apiUrl),
            posterUrl: storePosterWebUrl(businessId, apiUrl),
          });
          return;
        }
        case 'variety':
          if ((mainInterest ?? business?.main_interest) === 'rent_items') {
            navigation.navigate('BusinessAddRentalFromImage');
          } else {
            navigation.navigate('BusinessAddItemFromImage');
          }
          return;
        case 'clear_photos':
          if ((mainInterest ?? business?.main_interest) === 'rent_items') {
            navigation.navigate('BusinessRentalsStudio', { tab: 'catalog' });
          } else {
            navigation.navigate('BusinessItemsList');
          }
          return;
        case 'reel':
          navigation.navigate('BusinessAddReel');
          return;
        case 'profile':
          navigation.navigate('BusinessLocationsList');
          return;
        case 'respond_orders':
          navigateBusinessOrdersTab(navigation as never);
          return;
        case 'website':
          navigation.navigate('Profile', { editWebsite: true });
          return;
      }
    },
    [business?.main_interest, business?.name, businessId, mainInterest, navigation, t]
  );

  const dismiss = useCallback(
    (id: SellingTipId) => {
      capturePostHogEvent('selling_tip_dismissed', { tip_id: id, platform: 'mobile' });
      const next = Array.from(new Set([...(dismissed ?? []), id]));
      setDismissed(next);
      if (businessId) {
        AsyncStorage.setItem(sellingTipsStorageKey(businessId), JSON.stringify(next)).catch(() => undefined);
      }
    },
    [businessId, dismissed]
  );

  if (!current) return null;
  const copy = TIP_COPY[current];
  const position = t('business.sellingTips.position', '{{current}} of {{total}}', {
    current: safeIndex + 1,
    total: tips.length,
  });

  return (
    <View
      testID="home-selling-tips"
      style={[
        styles.card,
        shadows.sm,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.header}>
        <MaterialCommunityIcons name="lightbulb-on-outline" size={20} color={colors.accent.main} />
        <Text variant="titleSmall" style={[styles.headerTitle, { color: colors.text.primary }]}>
          {t('business.sellingTips.title', 'Selling tips')}
        </Text>
        {tips.length > 1 ? (
          <View style={styles.pager}>
            <Pressable
              testID="selling-tips-prev"
              accessibilityRole="button"
              accessibilityLabel={t('business.sellingTips.previous', 'Previous tip')}
              hitSlop={8}
              onPress={() => setIndex((safeIndex - 1 + tips.length) % tips.length)}
              style={styles.pagerBtn}
            >
              <MaterialCommunityIcons name="chevron-left" size={22} color={colors.primary.main} />
            </Pressable>
            <Text variant="labelSmall" testID="selling-tips-position" style={{ color: colors.text.secondary }}>
              {position}
            </Text>
            <Pressable
              testID="selling-tips-next"
              accessibilityRole="button"
              accessibilityLabel={t('business.sellingTips.next', 'Next tip')}
              hitSlop={8}
              onPress={() => setIndex((safeIndex + 1) % tips.length)}
              style={styles.pagerBtn}
            >
              <MaterialCommunityIcons name="chevron-right" size={22} color={colors.primary.main} />
            </Pressable>
          </View>
        ) : null}
      </View>

      <Pressable
        testID={`selling-tip-${current}`}
        accessibilityRole="button"
        accessibilityLabel={`${t(copy.title[0], copy.title[1])}. ${t(copy.cta[0], copy.cta[1])}`}
        onPress={() => runAction(current)}
        style={({ pressed }) => [styles.tipRow, { opacity: pressed ? 0.7 : 1 }]}
      >
        <View style={[styles.iconTile, { backgroundColor: colors.surfaceInput, borderRadius: borderRadius.md }]}>
          <MaterialCommunityIcons name={TIP_ICONS[current]} size={26} color={colors.primary.main} />
        </View>
        <View style={styles.tipText}>
          <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
            {t(copy.title[0], copy.title[1])}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
            {t(copy.body[0], copy.body[1])}
          </Text>
        </View>
      </Pressable>

      <View style={styles.actions}>
        <Pressable
          testID={`selling-tip-dismiss-${current}`}
          accessibilityRole="button"
          onPress={() => dismiss(current)}
          style={[styles.btn, styles.dismissBtn]}
        >
          <MaterialCommunityIcons name="check" size={18} color={colors.text.secondary} />
          <Text variant="labelLarge" style={{ color: colors.text.secondary }}>
            {t('business.sellingTips.gotIt', 'Got it')}
          </Text>
        </Pressable>
        <Pressable
          testID={`selling-tip-action-${current}`}
          accessibilityRole="button"
          onPress={() => runAction(current)}
          style={[styles.btn, styles.actionBtn, { backgroundColor: colors.primary.main, borderRadius: borderRadius.button }]}
        >
          <Text variant="labelLarge" numberOfLines={1} style={{ color: colors.primary.contrast, flexShrink: 1 }}>
            {t(copy.cta[0], copy.cta[1])}
          </Text>
          <MaterialCommunityIcons name="arrow-right" size={18} color={colors.primary.contrast} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerTitle: { fontWeight: '700', flex: 1 },
  pager: { flexDirection: 'row', alignItems: 'center' },
  pagerBtn: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  iconTile: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  tipText: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14 },
  dismissBtn: { paddingHorizontal: 10 },
  actionBtn: { flexShrink: 1 },
});
