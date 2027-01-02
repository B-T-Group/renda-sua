import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import * as Clipboard from 'expo-clipboard';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  ActivityIndicator,
  Button,
  ProgressBar,
  Text,
  TextInput,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { BusinessLocation } from '../../../types/business/locations';
import { MAX_URL_IMPORT_PRODUCTS } from '../../../types/business/urlImport';
import { isValidHttpUrl } from '../../../utils/urlImport';
import {
  ItemFormOptionDialog,
  type FormOption,
} from '../item-form/ItemFormOptionDialog';

export interface UrlImportPasteStepProps {
  url: string;
  onChangeUrl: (value: string) => void;
  locations: BusinessLocation[];
  locationsLoading: boolean;
  selectedLocationId: string;
  onSelectLocation: (id: string) => void;
  scanning: boolean;
  scanProgress: number;
  scanStageLabel: string;
  errorMessage: string | null;
  onScan: () => void;
  onCancelScan: () => void;
  onClearError: () => void;
  onSwitchToPhotos: () => void;
}

export function UrlImportPasteStep({
  url,
  onChangeUrl,
  locations,
  locationsLoading,
  selectedLocationId,
  onSelectLocation,
  scanning,
  scanProgress,
  scanStageLabel,
  errorMessage,
  onScan,
  onCancelScan,
  onClearError,
  onSwitchToPhotos,
}: UrlImportPasteStepProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedLocationId) ?? locations[0] ?? null,
    [locations, selectedLocationId]
  );

  const locationOptions: FormOption[] = useMemo(
    () =>
      locations.map((loc) => ({
        id: loc.id,
        label: loc.name,
      })),
    [locations]
  );

  const trimmedUrl = url.trim();
  const urlValid = isValidHttpUrl(trimmedUrl);
  const showInvalidHint = trimmedUrl.length > 0 && !urlValid;

  const handlePaste = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text?.trim()) {
        onChangeUrl(text.trim());
        if (errorMessage) onClearError();
      }
    } catch {
      // Clipboard unavailable — ignore
    }
  };

  return (
    <View style={styles.flex}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.xl,
          gap: spacing.md,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View>
          <Text
            variant="headlineSmall"
            style={{ color: colors.text.primary, fontFamily: fontFamily.bold }}
          >
            {t('business.urlImport.paste.title', 'Paste a product or store link')}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: colors.text.secondary, marginTop: 4 }}
          >
            {t(
              'business.urlImport.paste.subtitle',
              'We’ll find the products on that page. You choose which ones to add.'
            )}
          </Text>
        </View>

        {/* Store / Location selector */}
        <Pressable
          disabled={locationsLoading || locations.length <= 1 || scanning}
          onPress={() => setLocationDialogOpen(true)}
          accessibilityRole="button"
          testID="url-import-location-selector"
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
            },
          ]}
        >
          <MaterialCommunityIcons
            name="map-marker-outline"
            size={20}
            color={colors.primary.main}
          />
          <View style={styles.flex}>
            <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
              {t('business.urlImport.paste.addToStore', 'Add to store')}
            </Text>
            {locationsLoading ? (
              <ActivityIndicator size="small" style={{ alignSelf: 'flex-start', marginTop: 4 }} />
            ) : (
              <Text
                variant="titleSmall"
                style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
                numberOfLines={1}
              >
                {selectedLocation?.name ??
                  t('business.urlImport.paste.noStoreSelected', 'Select a store')}
              </Text>
            )}
          </View>
          {locations.length > 1 ? (
            <MaterialCommunityIcons
              name="chevron-down"
              size={20}
              color={colors.text.secondary}
            />
          ) : null}
        </Pressable>

        {/* URL input card */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.md,
              padding: spacing.md,
            },
          ]}
        >
          <Text
            variant="labelMedium"
            style={{
              color: colors.text.primary,
              fontFamily: fontFamily.semibold,
              marginBottom: spacing.xs,
            }}
          >
            {t('business.urlImport.paste.urlLabel', 'Web page link')}
          </Text>
          <View style={styles.inputRow}>
            <TextInput
              mode="outlined"
              value={url}
              onChangeText={(text) => {
                onChangeUrl(text);
                if (errorMessage) onClearError();
              }}
              placeholder={t(
                'business.urlImport.paste.urlPlaceholder',
                'yourstore.com/collections/new-arrivals'
              )}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="go"
              editable={!scanning}
              onSubmitEditing={() => {
                if (urlValid && !scanning) onScan();
              }}
              left={<TextInput.Icon icon="link-variant" />}
              style={[styles.urlInput, { backgroundColor: colors.surface }]}
              error={showInvalidHint}
              testID="url-import-url-input"
            />
            <Button
              mode="contained-tonal"
              compact
              disabled={scanning}
              onPress={() => void handlePaste()}
              style={{ borderRadius: borderRadius.sm }}
              testID="url-import-paste-btn"
            >
              {t('business.urlImport.paste.pasteButton', 'Paste')}
            </Button>
          </View>
          <Text
            variant="bodySmall"
            style={{
              color: showInvalidHint ? colors.error.main : colors.text.secondary,
              marginTop: spacing.xs,
            }}
          >
            {showInvalidHint
              ? t(
                  'business.urlImport.errors.INVALID_URL',
                  'Enter a valid web page link starting with https://.'
                )
              : t(
                  'business.urlImport.paste.publicPageHint',
                  'Use a public page that opens without signing in.'
                )}
          </Text>
        </View>

        {/* Scanning progress state */}
        {scanning ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.primarySubtle,
                borderColor: colors.primary.main,
                borderRadius: borderRadius.md,
                padding: spacing.md,
                gap: spacing.sm,
              },
            ]}
            testID="url-import-scanning-card"
          >
            <View style={styles.scanHeader}>
              <ActivityIndicator size="small" color={colors.primary.main} />
              <Text
                variant="titleSmall"
                style={{
                  color: colors.text.primary,
                  fontFamily: fontFamily.semibold,
                  flex: 1,
                }}
              >
                {t('business.urlImport.paste.scanningTitle', 'Scanning web page…')}
              </Text>
              <Text variant="labelSmall" style={{ color: colors.primary.main }}>
                {Math.min(100, Math.max(0, Math.round(scanProgress)))}%
              </Text>
            </View>
            <ProgressBar
              progress={Math.min(1, Math.max(0.08, scanProgress / 100))}
              color={colors.primary.main}
              style={{ height: 6, borderRadius: 3 }}
            />
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {scanStageLabel}
            </Text>
            <Button
              mode="text"
              compact
              onPress={onCancelScan}
              style={{ alignSelf: 'flex-start' }}
              testID="url-import-cancel-scan"
            >
              {t('common.cancel', 'Cancel')}
            </Button>
          </View>
        ) : null}

        {/* Error card */}
        {errorMessage && !scanning ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.error.main,
                borderRadius: borderRadius.md,
                padding: spacing.md,
                gap: spacing.sm,
              },
            ]}
            testID="url-import-error-card"
          >
            <View style={styles.errorHeader}>
              <MaterialCommunityIcons
                name="alert-circle-outline"
                size={20}
                color={colors.error.main}
              />
              <Text
                variant="titleSmall"
                style={{
                  color: colors.error.main,
                  fontFamily: fontFamily.semibold,
                  flex: 1,
                }}
              >
                {t('business.urlImport.paste.scanFailedTitle', 'Couldn’t read this page')}
              </Text>
            </View>
            <Text variant="bodySmall" style={{ color: colors.text.primary }}>
              {errorMessage}
            </Text>
            <View style={styles.errorActions}>
              <Button
                mode="outlined"
                compact
                onPress={onClearError}
                testID="url-import-try-another"
              >
                {t('business.urlImport.paste.tryAnotherLink', 'Try another link')}
              </Button>
              <Button
                mode="contained-tonal"
                compact
                icon="camera-outline"
                onPress={onSwitchToPhotos}
                testID="url-import-switch-photos"
              >
                {t('business.urlImport.paste.addFromPhotosInstead', 'Add from photos')}
              </Button>
            </View>
          </View>
        ) : null}

        {/* Links that work */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <Text
            variant="labelMedium"
            style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
          >
            {t('business.urlImport.paste.linksThatWorkTitle', 'Links that work')}
          </Text>
          <View style={styles.exampleRow}>
            <MaterialCommunityIcons
              name="shopping-outline"
              size={18}
              color={colors.primary.main}
            />
            <View style={styles.flex}>
              <Text
                variant="bodyMedium"
                style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
              >
                {t('business.urlImport.paste.singleProductTitle', 'A single product')}
              </Text>
              <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                {t(
                  'business.urlImport.paste.singleProductExample',
                  'yourstore.com/products/leather-tote'
                )}
              </Text>
            </View>
          </View>
          <View style={styles.exampleRow}>
            <MaterialCommunityIcons
              name="web"
              size={18}
              color={colors.primary.main}
            />
            <View style={styles.flex}>
              <Text
                variant="bodyMedium"
                style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
              >
                {t(
                  'business.urlImport.paste.collectionTitle',
                  'A collection or store page'
                )}
              </Text>
              <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                {t(
                  'business.urlImport.paste.collectionExample',
                  'yourstore.com/collections/new-arrivals'
                )}
              </Text>
            </View>
          </View>
        </View>

        {/* Up to 40 products banner */}
        <View
          style={[
            styles.infoBanner,
            {
              backgroundColor: colors.primarySubtle,
              borderRadius: borderRadius.md,
              padding: spacing.md,
            },
          ]}
        >
          <MaterialCommunityIcons
            name="information-outline"
            size={18}
            color={colors.primary.main}
            style={{ marginTop: 2 }}
          />
          <View style={styles.flex}>
            <Text
              variant="labelMedium"
              style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
            >
              {t('business.urlImport.paste.capTitle', 'Up to {{max}} products per page', {
                max: MAX_URL_IMPORT_PRODUCTS,
              })}
            </Text>
            <Text
              variant="bodySmall"
              style={{ color: colors.text.secondary, marginTop: 2 }}
            >
              {t(
                'business.urlImport.paste.capSubtitle',
                'We’ll remove repeated products and show you anything already in your catalog.'
              )}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Bottom CTA */}
      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.divider,
            paddingHorizontal: spacing.md,
            paddingTop: spacing.sm,
            paddingBottom: Math.max(insets.bottom, spacing.md),
          },
        ]}
      >
        <Button
          mode="contained"
          icon="magnify"
          disabled={!urlValid || scanning}
          loading={scanning}
          onPress={onScan}
          contentStyle={{ height: 48 }}
          style={{ borderRadius: borderRadius.md }}
          testID="url-import-scan-cta"
        >
          {t('business.urlImport.paste.scanPageCta', 'Scan page')}
        </Button>
      </View>

      <ItemFormOptionDialog
        visible={locationDialogOpen}
        title={t('business.urlImport.paste.addToStore', 'Add to store')}
        options={locationOptions}
        selectedId={selectedLocationId || null}
        allowClear={false}
        onDismiss={() => setLocationDialogOpen(false)}
        onSelect={(id) => {
          onSelectLocation(id);
          setLocationDialogOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    borderWidth: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  urlInput: {
    flex: 1,
  },
  scanHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  exampleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
