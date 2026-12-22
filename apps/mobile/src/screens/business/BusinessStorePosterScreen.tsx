import React, { useCallback } from 'react';
import { Image, Platform, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { useTheme } from '../../contexts/ThemeContext';
import { StoreQrCode } from '../../components/business/home/StoreQrCode';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'BusinessStorePoster'>;

const GOLD = '#F5B91E';
const GOLD_INK = '#1B1300';
const GOLD_RING = '#FBEFD0';
const PRIMARY = '#0A4FB5';
const INK = '#0F172A';

const LOGO_SOURCE = Platform.select({
  web: require('../../../assets/rendasua.svg'),
  default: require('../../../assets/rendasua-logo.png'),
});

/**
 * In-app store poster (opened from "Print poster" on the business Home QR card).
 * Mirrors the web poster at /store-poster/<locationId>: gold bar, logo, store name,
 * QR, three steps and the store link. Everything comes from route params, so the
 * screen makes no network request. OTA-safe: only modules already in the 1.1.1 binary.
 */
export default function BusinessStorePosterScreen({ route }: Props) {
  const { locationName, storeUrl, posterUrl } = route.params;
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const posterWidth = Math.min(width - spacing.md * 2, 440);
  const qrSize = Math.round(Math.min(posterWidth * 0.58, 260));
  const name = locationName ?? '';

  const steps = [
    t('business.storePoster.step1', 'Scan the code'),
    t('business.storePoster.step2', 'Pick what you want'),
    t('business.storePoster.step3', 'Get it delivered or collect it'),
  ];

  const onPrint = useCallback(() => {
    void WebBrowser.openBrowserAsync(posterUrl);
  }, [posterUrl]);
  const onShare = useCallback(() => {
    const message = t('stores.shareMessage', 'Check out {{name}} on Rendasua: {{url}}', { name, url: storeUrl });
    void Share.share({ message, url: storeUrl });
  }, [name, storeUrl, t]);

  return (
    <ScrollView
      testID="store-poster-screen"
      style={{ backgroundColor: colors.pageBackground }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.lg }}
    >
      <View style={styles.actions}>
        <Pressable
          testID="store-poster-print"
          accessibilityRole="button"
          onPress={onPrint}
          style={[styles.btn, styles.flex, { backgroundColor: colors.primary.main, borderRadius: borderRadius.button }]}
        >
          <MaterialCommunityIcons name="printer-outline" size={20} color={colors.primary.contrast} />
          <Text variant="labelLarge" numberOfLines={2} style={[styles.btnLabel, { color: colors.primary.contrast }]}>
            {t('business.storePoster.print', 'Print or save as PDF')}
          </Text>
        </Pressable>
        <Pressable
          testID="store-poster-share"
          accessibilityRole="button"
          onPress={onShare}
          style={[
            styles.btn,
            styles.outlineBtn,
            { borderColor: colors.primary.main, backgroundColor: colors.surface, borderRadius: borderRadius.button },
          ]}
        >
          <MaterialCommunityIcons name="share-variant-outline" size={20} color={colors.primary.main} />
          <Text variant="labelLarge" numberOfLines={2} style={[styles.btnLabel, { color: colors.primary.main }]}>
            {t('business.storePoster.shareLink', 'Share link')}
          </Text>
        </Pressable>
      </View>
      <Text variant="bodySmall" style={[styles.hint, { color: colors.text.secondary }]}>
        {t('business.storePoster.printHint', 'Opens the printable poster in your browser, where you can print it or save it as a PDF.')}
      </Text>

      <View testID="store-poster" style={[styles.poster, { width: posterWidth }]}>
        <View style={styles.goldBar} />
        <Image
          source={typeof LOGO_SOURCE === 'string' ? { uri: LOGO_SOURCE } : LOGO_SOURCE}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="Rendasua"
        />
        <Text style={styles.scanTo}>{t('business.storePoster.scanTo', 'Scan to order from')}</Text>
        <Text
          accessibilityRole="header"
          testID="store-poster-name"
          style={[styles.name, name.length > 22 && styles.nameSmall]}
        >
          {name}
        </Text>
        <View style={styles.qrRing}>
          <View style={styles.qrFrame}>
            <StoreQrCode
              value={storeUrl}
              size={qrSize}
              accessibilityLabel={t('business.storeQr.qrAlt', 'QR code for {{name}}', { name })}
              testID="store-poster-qr"
            />
          </View>
        </View>
        <Text style={styles.how}>
          {t('business.storePoster.how', 'Open your phone’s camera and point it at the code.')}
        </Text>
        <View testID="store-poster-steps" style={styles.steps}>
          {steps.map((s, i) => (
            <View key={s} style={styles.step}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepNumber}>{i + 1}</Text>
              </View>
              <Text style={styles.stepLabel}>{s}</Text>
            </View>
          ))}
        </View>
        <View testID="store-poster-footer" style={styles.footer}>
          <Text style={styles.footerTitle}>{t('business.storePoster.getApp', 'Get the Rendasua app')}</Text>
          <Text style={styles.footerText}>
            {t('business.storePoster.noApp', 'No app yet? The code takes you to our store page.')}
          </Text>
          <Text testID="store-poster-url" style={styles.footerUrl}>
            {storeUrl.replace(/^https?:\/\//, '')}
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1.4 },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 10,
  },
  outlineBtn: { borderWidth: 1.5 },
  btnLabel: { flexShrink: 1, textAlign: 'center', fontWeight: '600' },
  hint: { textAlign: 'center', marginTop: 8, marginBottom: 16, marginHorizontal: 8 },
  poster: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    shadowColor: INK,
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  goldBar: { height: 10, alignSelf: 'stretch', backgroundColor: GOLD },
  logo: { width: 150, height: 86, marginTop: 18 },
  scanTo: { marginTop: 8, fontSize: 17, fontWeight: '600', color: '#475569', textAlign: 'center' },
  name: {
    marginTop: 4,
    paddingHorizontal: 20,
    fontSize: 40,
    lineHeight: 46,
    fontWeight: '800',
    color: PRIMARY,
    textAlign: 'center',
  },
  nameSmall: { fontSize: 32, lineHeight: 38 },
  qrRing: { marginTop: 18, padding: 7, borderRadius: 26, backgroundColor: GOLD_RING },
  qrFrame: { padding: 16, borderWidth: 4, borderColor: PRIMARY, borderRadius: 20, backgroundColor: '#FFFFFF' },
  how: { marginTop: 18, paddingHorizontal: 20, fontSize: 15, fontWeight: '500', color: '#334155', textAlign: 'center' },
  steps: { flexDirection: 'row', gap: 10, marginTop: 16, marginBottom: 20, paddingHorizontal: 14, alignSelf: 'stretch' },
  step: { flex: 1, alignItems: 'center' },
  stepBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  stepNumber: { fontSize: 16, fontWeight: '800', color: GOLD_INK },
  stepLabel: { fontSize: 13, lineHeight: 17, fontWeight: '600', color: INK, textAlign: 'center' },
  footer: { alignSelf: 'stretch', backgroundColor: PRIMARY, paddingVertical: 18, paddingHorizontal: 16, alignItems: 'center' },
  footerTitle: { fontSize: 17, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  footerText: { marginTop: 4, fontSize: 13, color: '#FFFFFF', textAlign: 'center' },
  footerUrl: { marginTop: 4, fontSize: 12, color: 'rgba(255,255,255,0.85)', textAlign: 'center' },
});
