import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BusinessRootStackParamList } from '../../../navigation/types';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Menu, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { getEnv } from '../../../config/auth0';
import { businessApi } from '../../../services/businessApi';
import type { BusinessLocation } from '../../../types/business/locations';
import { qrLocations, shortStoreLink, whatsappShareUrl } from '../../../utils/storeQr';
import { storePosterWebUrl, storeWebUrl } from '../../../utils/storeWebUrl';
import { StoreQrCode } from './StoreQrCode';

/**
 * "Your store QR code" on business Home: one QR per active location. The QR is the
 * public store link (storeWebUrl), which opens the app when installed and the web
 * store page otherwise. Locations load once when the card mounts (one small request;
 * Home does not load them otherwise).
 */
export function BusinessStoreQrCard() {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const [locations, setLocations] = useState<BusinessLocation[] | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();

  useEffect(() => {
    let alive = true;
    businessApi.locations
      .list()
      .then((res) => {
        if (alive) setLocations(res.success ? (res.data?.business_locations ?? []) : []);
      })
      .catch(() => {
        if (alive) setLocations([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => qrLocations(locations ?? []), [locations]);
  const location = rows.find((l) => l.id === pickedId) ?? rows[0];
  const apiUrl = getEnv().apiUrl;
  const link = location ? storeWebUrl(location.id, apiUrl) : '';
  const name = location?.name ?? '';

  const message = t('stores.shareMessage', 'Check out {{name}} on Rendasua: {{url}}', { name, url: link });

  const onCopy = useCallback(async () => {
    await Clipboard.setStringAsync(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }, [link]);
  const onWhatsApp = useCallback(() => {
    void Linking.openURL(whatsappShareUrl(message));
  }, [message]);
  const onShare = useCallback(() => {
    void Share.share({ message, url: link });
  }, [link, message]);
  // Opens the native in-app poster screen with everything it needs (no extra request there).
  const onPoster = useCallback(() => {
    if (!location) return;
    navigation.navigate('BusinessStorePoster', {
      locationId: location.id,
      locationName: location.name,
      storeUrl: link,
      posterUrl: storePosterWebUrl(location.id, apiUrl),
    });
  }, [apiUrl, link, location, navigation]);

  if (locations !== null && !location) return null;

  const outlineBtn = [styles.btn, { borderColor: colors.primary.main, borderRadius: borderRadius.button }];

  return (
    <View
      testID="home-store-qr"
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
      <View style={styles.row}>
        <MaterialCommunityIcons name="qrcode-scan" size={22} color={colors.primary.main} />
        <Text variant="titleMedium" style={[styles.title, { color: colors.text.primary }]}>
          {t('business.storeQr.title', 'Your store QR code')}
        </Text>
      </View>
      <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 4 }}>
        {t('business.storeQr.subtitle', 'Customers scan it to open your store in Rendasua.')}
      </Text>

      {rows.length > 1 && location ? (
        <Menu
          visible={menuOpen}
          onDismiss={() => setMenuOpen(false)}
          anchor={
            <Pressable
              testID="store-qr-location"
              accessibilityRole="button"
              accessibilityLabel={t('business.storeQr.chooseLocation', 'Choose a location')}
              onPress={() => setMenuOpen(true)}
              style={[styles.chip, { backgroundColor: colors.surfaceInput, borderColor: colors.divider }]}
            >
              <MaterialCommunityIcons name="storefront-outline" size={16} color={colors.primary.main} />
              <Text variant="labelMedium" numberOfLines={1} style={{ color: colors.text.primary, flexShrink: 1 }}>
                {location.name}
              </Text>
              <MaterialCommunityIcons name="chevron-down" size={16} color={colors.text.secondary} />
            </Pressable>
          }
        >
          {rows.map((l) => (
            <Menu.Item
              key={l.id}
              title={l.name}
              onPress={() => {
                setPickedId(l.id);
                setMenuOpen(false);
              }}
            />
          ))}
        </Menu>
      ) : null}

      <View style={[styles.qrTile, { borderColor: colors.divider, borderRadius: borderRadius.md }]}>
        {location ? (
          <StoreQrCode
            value={link}
            size={160}
            accessibilityLabel={t('business.storeQr.qrAlt', 'QR code for {{name}}', { name })}
            testID="store-qr-code"
          />
        ) : (
          <View style={{ width: 160, height: 160, backgroundColor: colors.surfaceInput, borderRadius: 8 }} />
        )}
      </View>
      <Text variant="bodySmall" style={[styles.center, { color: colors.text.secondary }]}>
        {t('business.storeQr.opens', 'Opens in the Rendasua app, or on the web if the app isn’t installed.')}
      </Text>

      <View style={[styles.linkRow, { backgroundColor: colors.surfaceInput, borderRadius: borderRadius.button }]}>
        <MaterialCommunityIcons name="link-variant" size={18} color={colors.text.secondary} />
        <Text variant="bodySmall" numberOfLines={1} style={{ flex: 1, color: colors.text.primary }}>
          {shortStoreLink(link)}
        </Text>
        <Pressable
          testID="store-qr-copy"
          accessibilityRole="button"
          onPress={() => void onCopy()}
          disabled={!location}
          style={[styles.copyBtn, { backgroundColor: colors.surface, borderColor: colors.divider }]}
        >
          <MaterialCommunityIcons name={copied ? 'check' : 'content-copy'} size={14} color={colors.primary.main} />
          <Text variant="labelMedium" style={{ color: colors.primary.main }}>
            {copied ? t('business.storeQr.copied', 'Link copied') : t('business.storeQr.copyLink', 'Copy link')}
          </Text>
        </Pressable>
      </View>

      <Pressable
        testID="store-qr-whatsapp"
        accessibilityRole="button"
        onPress={onWhatsApp}
        disabled={!location}
        style={[styles.btn, styles.primaryBtn, { backgroundColor: colors.primary.main, borderRadius: borderRadius.button }]}
      >
        <MaterialCommunityIcons name="whatsapp" size={20} color={colors.primary.contrast} />
        <Text variant="labelLarge" style={{ color: colors.primary.contrast }}>
          {t('business.storeQr.whatsapp', 'Share on WhatsApp')}
        </Text>
      </Pressable>
      <View style={styles.btnRow}>
        <Pressable testID="store-qr-share" accessibilityRole="button" onPress={onShare} disabled={!location} style={[outlineBtn, styles.flex1]}>
          <MaterialCommunityIcons name="share-variant-outline" size={18} color={colors.primary.main} />
          <Text variant="labelLarge" style={{ color: colors.primary.main }}>
            {t('business.storeQr.share', 'Share')}
          </Text>
        </Pressable>
        <Pressable testID="store-qr-poster" accessibilityRole="button" onPress={onPoster} disabled={!location} style={[outlineBtn, styles.flex13]}>
          <MaterialCommunityIcons name="printer-outline" size={18} color={colors.primary.main} />
          <Text variant="labelLarge" numberOfLines={1} style={{ color: colors.primary.main, flexShrink: 1 }}>
            {t('business.storeQr.poster', 'Print poster')}
          </Text>
        </Pressable>
      </View>
      <View style={[styles.row, { marginTop: spacing.sm, alignItems: 'flex-start' }]}>
        <MaterialCommunityIcons name="star" size={14} color={colors.accent.main} style={{ marginTop: 1 }} />
        <Text variant="bodySmall" style={{ color: colors.accent.text, flex: 1 }}>
          {t('business.storeQr.tip', 'Put it on your counter, your door or your WhatsApp Status.')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontWeight: '700', flexShrink: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 10,
    marginTop: 10,
    maxWidth: '100%',
  },
  qrTile: { alignSelf: 'center', marginTop: 12, padding: 10, borderWidth: 1, backgroundColor: '#FFFFFF' },
  center: { textAlign: 'center', marginTop: 8, marginHorizontal: 8 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, minHeight: 44, paddingLeft: 12, paddingRight: 6 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 8, minHeight: 32, paddingHorizontal: 10 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderWidth: 1.5, paddingHorizontal: 8 },
  primaryBtn: { marginTop: 12, minHeight: 48, borderWidth: 0 },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  flex1: { flex: 1 },
  flex13: { flex: 1.3 },
});
