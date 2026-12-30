import React, { useCallback, useMemo, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import {
  printStorePosterNative,
  saveAndShareStorePosterPdf,
} from '../../utils/posterPdfExport';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { useTheme } from '../../contexts/ThemeContext';
import { StoreQrCode } from '../../components/business/home/StoreQrCode';
import {
  STORE_POSTER_LABEL_MAX,
  limitStorePosterLabel,
  normalizeStorePosterLabel,
  storePosterUrlWithLabel,
} from '../../utils/storeWebUrl';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'BusinessStorePoster'>;

const GOLD = '#F5B91E';
const GOLD_RING = '#FBEFD0';
const PRIMARY = '#0A4FB5';
const INK = '#0F172A';

const LOGO_SOURCE = Platform.select({
  web: require('../../../assets/rendasua.svg'),
  default: require('../../../assets/rendasua-logo.png'),
});

/**
 * In-app store poster (opened from "Print poster" on the business Home QR card).
 * Mirrors the 4×6 inch web poster at /store-poster/<locationId>. Everything comes
 * from route params, so the screen makes no network request. OTA-safe: only
 * modules already in the 1.1.1 binary.
 */
export default function BusinessStorePosterScreen({ route }: Props) {
  const { locationName, storeUrl, posterUrl } = route.params;
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [labelInput, setLabelInput] = useState('');
  const customLabel = normalizeStorePosterLabel(labelInput);

  const posterWidth = Math.min(width - spacing.md * 2, 440);
  const styles = useMemo(() => createStyles(posterWidth), [posterWidth]);
  // The QR SVG includes the standard four-module quiet zone on every side.
  const qrSize = Math.round((posterWidth * (customLabel ? 60 : 66)) / 101.6);
  const name = locationName ?? '';

  const posterPdfInput = useMemo(
    () => ({
      locationName: name,
      storeUrl,
      posterUrl: storePosterUrlWithLabel(posterUrl, customLabel),
      customLabel,
      scanToLabel: t('business.storePoster.scanTo', 'Scan to order from'),
      howLabel: t('business.storePoster.how', 'Open your phone’s camera and point it at the code.'),
      getAppLabel: t('business.storePoster.getApp', 'Get the Rendasua app'),
      noAppLabel: t('business.storePoster.noApp', 'No app yet? The code takes you to our store page.'),
    }),
    [name, storeUrl, posterUrl, customLabel, t]
  );
  const onPrint = useCallback(() => {
    void printStorePosterNative(posterPdfInput);
  }, [posterPdfInput]);
  const onSavePdf = useCallback(() => {
    void saveAndShareStorePosterPdf(posterPdfInput);
  }, [posterPdfInput]);
  const onShare = useCallback(() => {
    const message = t('stores.shareMessage', 'Check out {{name}} on Rendasua: {{url}}', { name, url: storeUrl });
    void Share.share({ message, url: storeUrl });
  }, [name, storeUrl, t]);

  const nameStyle =
    name.length > 60
      ? styles.nameTiny
      : name.length > 36
      ? styles.nameLong
      : name.length > 22
      ? styles.nameSmall
      : null;

  // Fit wide labels onto one line; normal labels such as "Table 4" keep full size.
  const labelWidth = Array.from(customLabel).reduce((sum, ch) => {
    if (/[MW@%]/.test(ch)) return sum + 1.05;
    if (/[mw]/.test(ch)) return sum + 0.9;
    if (/[A-ZÀ-ÖØ-Þ]/.test(ch)) return sum + 0.76;
    if (/[il .,'’!:;|-]/.test(ch)) return sum + 0.38;
    return sum + 0.64;
  }, 0);
  const baseLabelSize = styles.customLabel.fontSize;
  const availableLabelWidth = posterWidth * (89.6 / 101.6);
  const labelSize = labelWidth * baseLabelSize > availableLabelWidth ? availableLabelWidth / labelWidth : baseLabelSize;

  return (
    <ScrollView
      testID="store-poster-screen"
      style={{ backgroundColor: colors.pageBackground }}
      contentContainerStyle={{
        padding: spacing.md,
        paddingBottom: insets.bottom + spacing.lg,
      }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={styles.labelField}>
        <TextInput
          testID="store-poster-label-input"
          accessibilityLabel={t('business.storePoster.labelInput', 'Custom label (optional)')}
          mode="outlined"
          dense
          label={t('business.storePoster.labelInput', 'Custom label (optional)')}
          placeholder={t('business.storePoster.labelPlaceholder', 'e.g. Table 4')}
          value={labelInput}
          maxLength={STORE_POSTER_LABEL_MAX}
          onChangeText={(value) => setLabelInput(limitStorePosterLabel(value))}
          returnKeyType="done"
        />
        <Text
          testID="store-poster-label-count"
          variant="bodySmall"
          style={[styles.counter, { color: colors.text.secondary }]}
        >
          {t('business.storePoster.labelCount', '{{count}}/{{max}} characters', {
            count: labelInput.length,
            max: STORE_POSTER_LABEL_MAX,
          })}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          testID="store-poster-print"
          accessibilityRole="button"
          onPress={onPrint}
          style={[
            styles.btn,
            styles.flex,
            {
              backgroundColor: colors.primary.main,
              borderRadius: borderRadius.button,
            },
          ]}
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
            {
              borderColor: colors.primary.main,
              backgroundColor: colors.surface,
              borderRadius: borderRadius.button,
            },
          ]}
        >
          <MaterialCommunityIcons name="share-variant-outline" size={20} color={colors.primary.main} />
          <Text variant="labelLarge" numberOfLines={2} style={[styles.btnLabel, { color: colors.primary.main }]}>
            {t('business.storePoster.shareLink', 'Share link')}
          </Text>
        </Pressable>
        <Pressable
          testID="store-poster-save-pdf"
          accessibilityRole="button"
          onPress={onSavePdf}
          style={[
            styles.btn,
            styles.outlineBtn,
            {
              borderColor: colors.primary.main,
              backgroundColor: colors.surface,
              borderRadius: borderRadius.button,
            },
          ]}
        >
          <MaterialCommunityIcons name="file-pdf-box" size={20} color={colors.primary.main} />
          <Text variant="labelLarge" numberOfLines={2} style={[styles.btnLabel, { color: colors.primary.main }]}>
            {t('business.storePoster.savePdf', 'Save as PDF')}
          </Text>
        </Pressable>
      </View>
      <Text variant="bodySmall" style={[styles.hint, { color: colors.text.secondary }]}>
        {t(
          'business.storePoster.printHint',
          'Opens the 4×6 inch poster in your browser, where you can print it or save it as a PDF.'
        )}
      </Text>

      <View testID="store-poster" style={styles.poster}>
        <View style={styles.goldBar} />
        <View testID="store-poster-content" style={styles.content}>
          <View style={styles.header}>
            <Image
              source={typeof LOGO_SOURCE === 'string' ? { uri: LOGO_SOURCE } : LOGO_SOURCE}
              style={styles.logo}
              resizeMode="contain"
              accessibilityLabel="Rendasua"
            />
            <Text allowFontScaling={false} style={styles.scanTo}>
              {t('business.storePoster.scanTo', 'Scan to order from')}
            </Text>
            <Text
              allowFontScaling={false}
              accessibilityRole="header"
              testID="store-poster-name"
              numberOfLines={name.length > 36 ? 3 : 2}
              style={[styles.name, nameStyle]}
            >
              {name}
            </Text>
          </View>
          <View testID="store-poster-qr-card" style={styles.qrRing}>
            <View style={styles.qrFrame}>
              <StoreQrCode
                value={storeUrl}
                size={qrSize}
                margin={4}
                accessibilityLabel={t('business.storeQr.qrAlt', 'QR code for {{name}}', { name })}
                testID="store-poster-qr"
              />
            </View>
          </View>
          <View style={styles.instructions}>
            <Text allowFontScaling={false} style={styles.how}>
              {t('business.storePoster.how', 'Open your phone’s camera and point it at the code.')}
            </Text>
            {customLabel ? (
              <Text
                allowFontScaling={false}
                testID="store-poster-label"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.customLabel, { fontSize: labelSize, lineHeight: labelSize * 1.2 }]}
              >
                {customLabel}
              </Text>
            ) : null}
          </View>
        </View>
        <View testID="store-poster-footer" style={styles.footer}>
          <Text allowFontScaling={false} style={styles.footerTitle}>
            {t('business.storePoster.getApp', 'Get the Rendasua app')}
          </Text>
          <Text allowFontScaling={false} style={styles.footerText}>
            {t('business.storePoster.noApp', 'No app yet? The code takes you to our store page.')}
          </Text>
          <Text allowFontScaling={false} testID="store-poster-url" numberOfLines={1} style={styles.footerUrl}>
            https://www.rendasua.com
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

/** All poster dimensions follow the printed 4×6 inch page (101.6 × 152.4 mm). */
function createStyles(width: number) {
  const mm = (value: number) => (value * width) / 101.6;
  const pt = (value: number) => mm((value * 25.4) / 72);
  const text = (size: number, lineHeight: number) => ({
    fontSize: pt(size),
    lineHeight: pt(size * lineHeight),
  });

  return StyleSheet.create({
    labelField: {
      marginBottom: 12,
      width: '100%',
      maxWidth: 440,
      alignSelf: 'center',
    },
    counter: { textAlign: 'right', marginTop: 4 },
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
    hint: {
      textAlign: 'center',
      marginTop: 8,
      marginBottom: 16,
      marginHorizontal: 8,
    },
    poster: {
      width,
      height: width * 1.5,
      alignSelf: 'center',
      backgroundColor: '#FFFFFF',
      borderRadius: 12,
      overflow: 'hidden',
      shadowColor: INK,
      shadowOpacity: 0.14,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 3,
    },
    goldBar: { height: mm(1.5), alignSelf: 'stretch', backgroundColor: GOLD },
    content: {
      flex: 1,
      paddingHorizontal: mm(6),
      paddingVertical: mm(2.5),
      alignItems: 'center',
      justifyContent: 'space-evenly',
    },
    header: { alignSelf: 'stretch', alignItems: 'center' },
    logo: { width: mm(10.5 * 1.75), height: mm(10.5), marginBottom: mm(1.8) },
    scanTo: {
      ...text(10, 1.25),
      fontWeight: '600',
      color: '#475569',
      textAlign: 'center',
    },
    name: {
      marginTop: mm(0.8),
      ...text(22, 1.15),
      fontWeight: '800',
      color: PRIMARY,
      textAlign: 'center',
    },
    nameSmall: text(17, 1.15),
    nameLong: text(13, 1.15),
    nameTiny: text(11, 1.15),
    qrRing: { padding: mm(1), borderRadius: mm(5), backgroundColor: GOLD_RING },
    qrFrame: {
      padding: 0,
      borderWidth: mm(0.7),
      borderColor: PRIMARY,
      borderRadius: mm(3.8),
      backgroundColor: '#FFFFFF',
      overflow: 'hidden',
    },
    instructions: { alignSelf: 'stretch', alignItems: 'center' },
    how: {
      ...text(9.5, 1.3),
      fontWeight: '500',
      color: '#334155',
      textAlign: 'center',
    },
    customLabel: {
      marginTop: mm(2),
      alignSelf: 'stretch',
      ...text(24, 1.2),
      fontWeight: '800',
      color: INK,
      textAlign: 'center',
    },
    footer: {
      alignSelf: 'stretch',
      backgroundColor: PRIMARY,
      paddingVertical: mm(3),
      paddingHorizontal: mm(5),
      alignItems: 'center',
    },
    footerTitle: {
      ...text(12, 1.25),
      fontWeight: '700',
      color: '#FFFFFF',
      textAlign: 'center',
    },
    footerText: {
      marginTop: mm(0.8),
      ...text(8.5, 1.3),
      color: '#FFFFFF',
      textAlign: 'center',
    },
    footerUrl: {
      marginTop: mm(1),
      ...text(9, 1.3),
      color: 'rgba(255,255,255,0.9)',
      textAlign: 'center',
    },
  });
}

