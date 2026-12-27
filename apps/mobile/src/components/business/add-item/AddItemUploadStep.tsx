import React, { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import { Button, Icon, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ImageCleanupKindChips,
  ImageCleanupKindLegend,
} from '../images/ImageCleanupKindChips';
import { useTheme } from '../../../contexts/ThemeContext';
import { ProductPhotoTipsIllustration } from '../../illustrations/ProductPhotoTipsIllustration';
import { KeyboardAwareScrollView } from '../../layout/KeyboardAwareScrollView';
import { StatusPill } from '../../common/StatusPill';
import type { ImageCleanupKindSelection } from '../../../types/imageCleanup';
import type { ImageValidationResult } from '../../../types/imageValidation';
import {
  aiTokensRemainingAfterSelections,
  canSelectAiCleanup,
  type CleanupKindsByIndex,
} from '../../../utils/imageCleanupKinds';
import { PhotoAngleGuidelines } from './PhotoAngleGuidelines';
import {
  AddItemPhotoDetailsTip,
  type SavedPhotoDetails,
} from './AddItemPhotoDetailsTip';

export interface AddItemUploadStepProps {
  assets: ImagePickerAsset[];
  busy: boolean;
  profileLoading: boolean;
  canContinue: boolean;
  minPhotos?: number;
  /** Optional per-photo validation (used by rental wizard). */
  validationResults?: ImageValidationResult[];
  aiTokens?: number;
  cleanupKinds?: CleanupKindsByIndex;
  onCleanupKindChange?: (
    index: number,
    kind: ImageCleanupKindSelection
  ) => void;
  onBuyTokens?: () => void;
  onPick: () => void;
  onTakePhoto: () => void;
  onRemove: (index: number) => void;
  onSetMain: (index: number) => void;
  onContinue: () => void;
  /** Sale flow: photos upload as soon as they are added; true once a photo is on the server. */
  uploadedFlags?: boolean[];
  /** Overrides the intro line under the hero title. */
  intro?: string;
  /** Overrides the Continue label. */
  continueLabel?: string;
  /** Sale flow: open the extra-details form to help AI analysis. */
  onAddDetails?: () => void;
  savedDetails?: SavedPhotoDetails;
  /** Sale flow: switch to importing products from a catalog link. */
  onImportFromUrl?: () => void;
}

export function AddItemUploadStep({
  assets,
  busy,
  profileLoading,
  canContinue,
  minPhotos = 1,
  validationResults = [],
  aiTokens = 0,
  cleanupKinds = {},
  onCleanupKindChange,
  onBuyTokens,
  onPick,
  onTakePhoto,
  onRemove,
  onSetMain,
  onContinue,
  uploadedFlags,
  intro,
  continueLabel,
  onAddDetails,
  savedDetails,
  onImportFromUrl,
}: AddItemUploadStepProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const previewAsset = previewIndex !== null ? assets[previewIndex] : null;
  const showCleanupChips = !!onCleanupKindChange;
  const hasPhotos = assets.length > 0;
  const tokensLeft = aiTokensRemainingAfterSelections(aiTokens, cleanupKinds);
  const contentPad = 16;
  const gridInnerWidth = width - contentPad * 2;
  // One photo: full width so labels fit; multiple: two columns.
  const tileSize =
    assets.length <= 1
      ? gridInnerWidth
      : Math.floor((gridInnerWidth - TILE_GAP) / 2);
  // One photo is the default minimum: the tiles and buttons already say what to do,
  // so only flows that need several photos (rentals) show the requirement.
  const minPhotosLabel =
    minPhotos > 1
      ? t(
          'business.onboarding.firstSale.upload.minPhotosMany',
          'At least {{count}} photos are required to continue.',
          { count: minPhotos }
        )
      : null;

  return (
    <View style={styles.root}>
      <KeyboardAwareScrollView
        style={styles.root}
        avoidingViewStyle={styles.root}
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom:
              (hasPhotos ? spacing.md : Math.max(insets.bottom, spacing.lg)) +
              24,
          },
        ]}
      >
        {!hasPhotos ? (
          <View style={styles.hero}>
            <ProductPhotoTipsIllustration size={124} />
            <Text
              variant="headlineSmall"
              style={[styles.heroTitle, { color: colors.text.primary }]}
            >
              {t(
                'business.onboarding.firstSale.upload.heroTitle',
                'Add a photo'
              )}
            </Text>
            <Text
              variant="bodyMedium"
              style={{
                color: colors.text.secondary,
                textAlign: 'center',
                marginBottom: spacing.md,
              }}
            >
              {intro ??
                t(
                  'business.onboarding.firstSale.upload.hintAdditional',
                  'Take or choose clear photos of your product.'
                )}
            </Text>
          </View>
        ) : (
          <Text
            variant="bodyMedium"
            style={{ color: colors.text.secondary, marginBottom: spacing.sm }}
          >
            {t(
              'business.onboarding.firstSale.upload.hintWithPhotos',
              'Add more angles if you can. The main photo is used for your listing cover.'
            )}
          </Text>
        )}

        <PhotoAngleGuidelines compact={hasPhotos} />

        {!hasPhotos && minPhotosLabel ? (
          <Text
            variant="bodySmall"
            style={{
              color: colors.text.secondary,
              textAlign: 'center',
              marginBottom: spacing.md,
            }}
          >
            {minPhotosLabel}
          </Text>
        ) : null}

        {hasPhotos && showCleanupChips ? (
          <View
            style={[
              styles.cleanupBanner,
              {
                backgroundColor: colors.primaryTint,
                borderColor: colors.primary.main + '33',
                marginBottom: spacing.md,
                padding: spacing.md,
              },
            ]}
          >
            <Text
              variant="titleSmall"
              style={{ color: colors.text.primary, fontWeight: '700' }}
            >
              {t(
                'business.images.cleanupKinds.chooseTitle',
                'Improve each photo (optional)'
              )}
            </Text>
            <ImageCleanupKindLegend />
            <Text
              variant="bodySmall"
              style={{ color: colors.text.secondary, marginTop: spacing.sm }}
            >
              {t(
                'business.images.cleanupKinds.tokensRemaining',
                '{{count}} AI tokens remaining',
                { count: tokensLeft }
              )}
            </Text>
            {aiTokens <= 0 && onBuyTokens ? (
              <Button
                mode="text"
                compact
                onPress={onBuyTokens}
                style={{
                  alignSelf: 'flex-start',
                  marginLeft: -8,
                  marginTop: 4,
                }}
              >
                {t('business.images.asyncCleanup.buyTokens', 'Buy AI tokens')}
              </Button>
            ) : null}
          </View>
        ) : null}

        {hasPhotos ? (
          <>
            <View style={[styles.grid, { gap: TILE_GAP }]}>
              {assets.map((asset, index) => (
                <View key={`${asset.uri}-${index}`} style={{ width: tileSize }}>
                  <Pressable
                    style={{ width: tileSize, position: 'relative' }}
                    onPress={() => setPreviewIndex(index)}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      'business.onboarding.firstSale.upload.previewPhoto',
                      'Preview photo {{n}}',
                      { n: index + 1 }
                    )}
                  >
                    <Image
                      source={{ uri: asset.uri }}
                      style={{
                        width: tileSize,
                        height: tileSize,
                        borderRadius: 12,
                      }}
                    />
                    {validationResults[index]?.errors?.length ? (
                      <StatusPill
                        compact
                        label={t('common.error', 'Error')}
                        backgroundColor={colors.error.main + '22'}
                        textColor={colors.error.main}
                        icon="alert-circle-outline"
                        style={styles.mainChip}
                      />
                    ) : null}
                    {index === 0 ? (
                      <StatusPill
                        compact
                        label={t(
                          'business.onboarding.firstSale.upload.mainPhoto',
                          'Main'
                        )}
                        backgroundColor={colors.primaryTint}
                        textColor={colors.primary.main}
                        icon="star-outline"
                        style={styles.mainChip}
                      />
                    ) : (
                      <Pressable
                        onPress={() => onSetMain(index)}
                        style={styles.setMainBtn}
                      >
                        <Text
                          variant="labelSmall"
                          style={{ color: colors.primary.main }}
                        >
                          {t(
                            'business.onboarding.firstSale.upload.setAsMain',
                            'Set as main'
                          )}
                        </Text>
                      </Pressable>
                    )}
                    {uploadedFlags ? (
                      <StatusPill
                        compact
                        label={
                          uploadedFlags[index]
                            ? t('business.addItem.photos.uploaded', 'Uploaded')
                            : t(
                                'business.addItem.photos.uploading',
                                'Uploading…'
                              )
                        }
                        backgroundColor={
                          uploadedFlags[index]
                            ? colors.surface
                            : colors.accent.tint
                        }
                        textColor={
                          uploadedFlags[index]
                            ? colors.primary.main
                            : colors.accent.text
                        }
                        icon={
                          uploadedFlags[index]
                            ? 'check-circle-outline'
                            : 'cloud-upload-outline'
                        }
                        style={
                          index === 0
                            ? styles.uploadChipBottom
                            : styles.mainChip
                        }
                      />
                    ) : null}
                    <Pressable
                      onPress={() => onRemove(index)}
                      style={styles.removeBtn}
                    >
                      <Text
                        variant="labelSmall"
                        style={{ color: colors.primary.contrast }}
                      >
                        ×
                      </Text>
                    </Pressable>
                  </Pressable>
                  {showCleanupChips ? (
                    <ImageCleanupKindChips
                      value={cleanupKinds[index] ?? null}
                      disabled={busy}
                      aiDisabled={
                        !canSelectAiCleanup(aiTokens, cleanupKinds, index)
                      }
                      onChange={(kind) => onCleanupKindChange?.(index, kind)}
                    />
                  ) : null}
                </View>
              ))}
            </View>
            <Text
              variant="bodySmall"
              style={{ color: colors.text.secondary, marginBottom: spacing.md }}
            >
              {t(
                'business.onboarding.firstSale.upload.previewHint',
                'Tap a photo to preview it full size.'
              )}
            </Text>
          </>
        ) : null}

        {onAddDetails ? (
          <AddItemPhotoDetailsTip
            onAddDetails={onAddDetails}
            savedDetails={savedDetails}
            disabled={busy}
          />
        ) : null}

        <View style={styles.actionsColumn}>
          <Button
            mode={hasPhotos ? 'outlined' : 'contained'}
            icon="camera"
            onPress={onTakePhoto}
            disabled={busy}
            style={styles.actionBtn}
            contentStyle={styles.actionBtnContent}
          >
            {t(
              'business.onboarding.firstSale.upload.takePhoto',
              'Take a photo'
            )}
          </Button>
          <Button
            mode="outlined"
            icon="image-plus"
            onPress={onPick}
            disabled={busy}
            style={styles.actionBtn}
            contentStyle={styles.actionBtnContent}
          >
            {t(
              'business.onboarding.firstSale.upload.chooseFiles',
              'Choose images'
            )}
          </Button>
        </View>

        {onImportFromUrl ? (
          <View
            testID="add-item-import-from-url-section"
            style={{ marginTop: spacing.lg }}
          >
            <View style={[styles.orDivider, { gap: spacing.sm }]}>
              <View
                style={[styles.orLine, { backgroundColor: colors.divider }]}
              />
              <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
                {t('business.addItem.photos.or', 'or')}
              </Text>
              <View
                style={[styles.orLine, { backgroundColor: colors.divider }]}
              />
            </View>
            <Text
              variant="bodyMedium"
              style={{
                color: colors.text.secondary,
                textAlign: 'center',
                marginTop: spacing.md,
              }}
            >
              {t(
                'business.addItem.photos.catalogPrompt',
                'Already have an online catalog?'
              )}
            </Text>
            <Pressable
              testID="add-item-import-from-url"
              accessibilityRole="link"
              accessibilityLabel={t(
                'business.addItem.photos.importFromLink',
                'Import from a link'
              )}
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => onImportFromUrl()}
              style={({ pressed }) => [
                styles.importLink,
                { gap: spacing.xs, marginTop: spacing.xxs },
                (pressed || busy) && styles.dimmed,
              ]}
            >
              <Icon source="link-variant" size={20} color={colors.primary.main} />
              <Text
                variant="labelLarge"
                style={[styles.importLinkText, { color: colors.primary.main }]}
              >
                {t(
                  'business.addItem.photos.importFromLink',
                  'Import from a link'
                )}{' →'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <Modal
          visible={previewIndex !== null && !!previewAsset}
          transparent
          animationType="fade"
          onRequestClose={() => setPreviewIndex(null)}
          statusBarTranslucent
        >
          <View
            style={[
              styles.modalOverlay,
              { paddingTop: insets.top, paddingBottom: insets.bottom },
            ]}
          >
            <Pressable
              style={[styles.modalClose, { top: insets.top + 12 }]}
              onPress={() => setPreviewIndex(null)}
            >
              <Text style={styles.modalCloseText}>✕</Text>
            </Pressable>
            {previewAsset ? (
              <Image
                source={{ uri: previewAsset.uri }}
                style={{ width, height: height - insets.top - insets.bottom }}
                resizeMode="contain"
              />
            ) : null}
            {previewIndex !== null && assets[previewIndex] ? (
              <View style={styles.modalActions}>
                {previewIndex > 0 ? (
                  <Button
                    mode="contained"
                    onPress={() => {
                      onSetMain(previewIndex);
                      setPreviewIndex(null);
                    }}
                    style={{ marginRight: 8 }}
                  >
                    {t(
                      'business.onboarding.firstSale.upload.setAsMain',
                      'Set as main'
                    )}
                  </Button>
                ) : null}
                <Button
                  mode="outlined"
                  onPress={() => {
                    onRemove(previewIndex);
                    setPreviewIndex(null);
                  }}
                  textColor={colors.error?.main ?? '#f44336'}
                >
                  {t('common.remove', 'Remove')}
                </Button>
              </View>
            ) : null}
          </View>
        </Modal>
      </KeyboardAwareScrollView>
      {hasPhotos ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.divider,
              paddingBottom: Math.max(insets.bottom, spacing.sm) + spacing.sm,
            },
          ]}
        >
          <Button
            testID="add-item-photos-continue"
            mode="contained"
            icon={continueLabel ? 'star-four-points' : undefined}
            disabled={!canContinue}
            onPress={onContinue}
            style={styles.actionBtn}
            contentStyle={styles.actionBtnContent}
          >
            {profileLoading
              ? t('common.loading', 'Loading…')
              : continueLabel ?? t('common.continue', 'Continue')}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

const TILE_GAP = 12;

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16 },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  hero: { alignItems: 'center', marginBottom: 4 },
  heroTitle: {
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 6,
  },
  cleanupBanner: {
    borderWidth: 1,
    borderRadius: 12,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  mainChip: { position: 'absolute', top: 4, left: 4 },
  uploadChipBottom: { position: 'absolute', bottom: 6, left: 6 },
  setMainBtn: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    right: 4,
    backgroundColor: 'rgba(255,255,255,0.9)',
    padding: 2,
    borderRadius: 4,
  },
  removeBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsColumn: { gap: 12, marginTop: 4 },
  actionBtn: { width: '100%', minHeight: 48 },
  // Paper's inner touchable area doesn't grow with the outer button's minHeight.
  // Give the content row the same minimum height so the icon and label are centered.
  actionBtnContent: { width: '100%', minHeight: 48, alignItems: 'center' },
  orDivider: { flexDirection: 'row', alignItems: 'center' },
  orLine: { flex: 1, height: 1 },
  importLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    minHeight: 44,
    maxWidth: '100%',
  },
  importLinkText: { fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  dimmed: { opacity: 0.6 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalClose: {
    position: 'absolute',
    right: 16,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  modalActions: {
    position: 'absolute',
    bottom: 24,
    flexDirection: 'row',
    justifyContent: 'center',
  },
});
