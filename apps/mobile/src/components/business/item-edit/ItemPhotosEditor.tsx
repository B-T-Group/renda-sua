import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { ImageActiveVersionPicker } from '@/components/business/images/ImageActiveVersionPicker';
import { useTheme } from '@/contexts/ThemeContext';
import { useBackgroundRemovalEnabled } from '@/hooks/useBackgroundRemovalEnabled';
import { useImageEnhancements } from '@/hooks/useImageEnhancements';
import { businessApi } from '@/services/businessApi';
import { uploadBusinessImages } from '@/services/businessImageUpload';
import type { BusinessCatalogItem, BusinessItemImage } from '@/types/business/items';
import type { ImageActiveVersion, ImageCleanupKind } from '@/types/imageCleanup';
import { isPrimaryItemImageType, orderedItemImages } from '@/utils/itemImages';
import { filterSupportedImageAssets, IMAGE_LIBRARY_PICKER_OPTIONS } from '@/utils/supportedImageFormats';
import { ItemEditorFrame } from './ItemEditorFrame';
import { planPhotoSave } from './photoSavePlan';

type Props = {
  item: BusinessCatalogItem;
  businessId: string;
  aiTokens: number;
  presentation?: 'screen' | 'pane';
  note?: string | null;
  onClose: () => void;
  /** Uploads and cleanups changed the item on the server: reload it. */
  onReload: () => void;
  onSaved: (message: string) => void;
  onMessage: (message: string) => void;
};

function activeVersionOf(img: BusinessItemImage): ImageActiveVersion {
  if (img.active_version === 'original' || img.active_version === 'rembg' || img.active_version === 'enhanced') {
    return img.active_version;
  }
  if (img.is_ai_cleaned || img.enhanced_image_url) return 'enhanced';
  if (img.is_rembg_cleaned || img.rembg_image_url) return 'rembg';
  return 'original';
}

/**
 * Photos editor. Uploads and cleanups start right away (they take time and
 * spend tokens). Cover and deletions are kept as a draft and applied on Save.
 */
export function ItemPhotosEditor({
  item,
  businessId,
  aiTokens,
  presentation = 'screen',
  note,
  onClose,
  onReload,
  onSaved,
  onMessage,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const enhancements = useImageEnhancements();
  const backgroundRemovalEnabled = useBackgroundRemovalEnabled();
  const images = useMemo(() => orderedItemImages(item.item_images).filter((img) => img.id), [item.item_images]);
  const currentCoverId = images.find((img) => isPrimaryItemImageType(img.image_type))?.id ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(images[0]?.id ?? null);
  const [coverId, setCoverId] = useState<string | null>(currentCoverId);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [cleaning, setCleaning] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(0);

  useEffect(() => {
    const prev = inFlight.current;
    inFlight.current = enhancements.inFlightJobIds.length;
    if (prev > 0 && inFlight.current === 0) onReload();
  }, [enhancements.inFlightJobIds.length, onReload]);

  useEffect(() => {
    if (!selectedId && images[0]?.id) setSelectedId(images[0].id);
  }, [images, selectedId]);

  const kept = images.filter((img) => !deleteIds.includes(img.id!));
  const effectiveCover = coverId && !deleteIds.includes(coverId) ? coverId : kept[0]?.id ?? null;
  const selected = images.find((img) => img.id === selectedId) ?? null;
  const selectedIndex = selected ? images.indexOf(selected) + 1 : 0;
  const selectedDeleted = selected ? deleteIds.includes(selected.id!) : false;

  const pickAndUpload = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      onMessage(t('business.items.images.permissionDenied', 'Photo library permission is required'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ ...IMAGE_LIBRARY_PICKER_OPTIONS, allowsMultipleSelection: true });
    if (result.canceled || !result.assets.length) return;
    const { supported, rejectedCount } = filterSupportedImageAssets(result.assets);
    if (rejectedCount > 0) {
      onMessage(t('business.itemEdit.photos.unsupported', 'Some photos were skipped. Use JPEG, PNG or WebP.'));
    }
    if (!supported.length) return;
    setUploading(true);
    try {
      const ids = await uploadBusinessImages(supported, businessId);
      for (const imageId of ids) await businessApi.images.associateItem(imageId, item.id);
      onMessage(t('business.items.images.uploaded', 'Photos added'));
      onReload();
    } catch (e: unknown) {
      onMessage(e instanceof Error ? e.message : t('business.items.images.uploadError', 'Upload failed'));
    } finally {
      setUploading(false);
    }
  };

  const cleanup = useCallback(
    async (img: BusinessItemImage, kind: ImageCleanupKind) => {
      if (!img.id) return;
      if (kind === 'rembg' && !backgroundRemovalEnabled) return;
      if (kind === 'ai' && aiTokens <= 0) {
        onMessage(t('business.images.cleanupKinds.needTokens', 'Buy AI tokens to enhance with AI'));
        return;
      }
      setCleaning(img.id);
      try {
        const res = await businessApi.images.cleanup(img.id, { kind });
        const jobId = res.data?.jobId ?? res.data?.job?.id;
        if (!res.success || !jobId) throw new Error(res.error || t('business.items.images.cleanup.error', 'Cleanup failed'));
        enhancements.trackJob(jobId, [img.id]);
        onMessage(
          kind === 'rembg'
            ? t('business.images.cleanupKinds.rembgQueued', 'Background removal started — we’ll update this photo in the background.')
            : t('business.images.enhancement.queued', 'Enhancement started — we’ll update this photo in the background.')
        );
      } catch (e: unknown) {
        onMessage(e instanceof Error ? e.message : t('business.items.images.cleanup.error', 'Cleanup failed'));
      } finally {
        setCleaning(null);
      }
    },
    [aiTokens, backgroundRemovalEnabled, enhancements, onMessage, t]
  );

  const setVersion = async (img: BusinessItemImage, version: ImageActiveVersion) => {
    if (!img.id) return;
    try {
      await businessApi.images.setActiveVersion(img.id, version);
      onReload();
    } catch (e: unknown) {
      onMessage(e instanceof Error ? e.message : t('common.error', 'Something went wrong'));
    }
  };

  const toggleDelete = (id: string) =>
    setDeleteIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const save = async () => {
    const plan = planPhotoSave({ currentCoverId, nextCoverId: effectiveCover, deleteIds });
    if (!plan.setCoverId && plan.deleteIds.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (plan.setCoverId) await businessApi.images.setAsMain(plan.setCoverId);
      for (const id of plan.deleteIds) await businessApi.images.deleteImage(id);
      onSaved(t('business.itemEdit.photos.saved', 'Photos saved'));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('common.error', 'Something went wrong'));
    } finally {
      setSaving(false);
    }
  };

  const hasRembg = selected ? !!selected.is_rembg_cleaned || !!selected.rembg_image_url : false;
  const hasEnhanced = selected ? !!selected.is_ai_cleaned || !!selected.enhanced_image_url : false;
  const busySelected = selected?.id ? enhancements.isEnhancing(selected.id) || cleaning === selected.id : false;
  const openKinds = selected?.open_cleanup_kinds ?? [];

  return (
    <ItemEditorFrame
      title={t('business.itemEdit.sections.photos', 'Photos')}
      onClose={onClose}
      onSave={() => void save()}
      saving={saving}
      note={note}
      error={error}
      presentation={presentation}
      testID="item-photos-editor"
    >
      <View style={[styles.grid, { gap: spacing.sm }]}>
        {images.map((img) => {
          const id = img.id!;
          const deleted = deleteIds.includes(id);
          const isSelected = id === selectedId;
          return (
            <Pressable
              key={id}
              onPress={() => setSelectedId(id)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              testID={`item-photo-${id}`}
              style={[
                styles.tile,
                {
                  borderRadius: borderRadius.md,
                  borderColor: isSelected ? colors.primary.main : colors.divider,
                  borderWidth: isSelected ? 3 : StyleSheet.hairlineWidth,
                  opacity: deleted ? 0.35 : 1,
                  backgroundColor: colors.surfaceInput,
                },
              ]}
            >
              <Image source={{ uri: img.display_url || img.image_url }} style={styles.img} resizeMode="cover" />
              {id === effectiveCover ? (
                <View style={[styles.cover, { backgroundColor: colors.primary.main }]} testID="item-photo-cover">
                  <Text variant="labelSmall" style={{ color: colors.onDark, fontWeight: '700' }}>
                    {t('business.itemEdit.photos.cover', 'Cover')}
                  </Text>
                </View>
              ) : null}
              {enhancements.isEnhancing(id) ? (
                <View style={styles.spinner}>
                  <ActivityIndicator size="small" color={colors.onDark} />
                </View>
              ) : null}
              {deleted ? (
                <View style={styles.spinner}>
                  <MaterialCommunityIcons name="delete-outline" size={28} color={colors.error.main} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => void pickAndUpload()}
          disabled={uploading}
          accessibilityRole="button"
          testID="item-photo-add"
          style={[
            styles.tile,
            styles.addTile,
            { borderRadius: borderRadius.md, borderColor: colors.primary.main, backgroundColor: colors.primaryTint },
          ]}
        >
          {uploading ? (
            <ActivityIndicator />
          ) : (
            <MaterialCommunityIcons name="camera-plus-outline" size={28} color={colors.primary.main} />
          )}
          <Text variant="labelMedium" style={{ color: colors.primary.main, fontWeight: '700', textAlign: 'center' }}>
            {t('business.items.addPhotos', 'Add photos')}
          </Text>
        </Pressable>
      </View>

      {selected ? (
        <View style={{ marginTop: spacing.lg, gap: spacing.sm }} testID="item-photo-actions">
          <Text variant="labelMedium" style={{ color: colors.text.secondary, textTransform: 'uppercase' }}>
            {t('business.itemEdit.photos.selected', 'Selected photo ({{n}} of {{total}})', {
              n: selectedIndex,
              total: images.length,
            })}
          </Text>
          {selectedDeleted ? (
            <Button mode="outlined" icon="undo" onPress={() => toggleDelete(selected.id!)} testID="item-photo-restore">
              {t('business.itemEdit.photos.keep', 'Keep this photo')}
            </Button>
          ) : (
            <>
              <Button
                mode="outlined"
                icon="star-outline"
                disabled={selected.id === effectiveCover}
                onPress={() => setCoverId(selected.id!)}
                testID="item-photo-make-cover"
              >
                {selected.id === effectiveCover
                  ? t('business.itemEdit.photos.isCover', 'This is the cover')
                  : t('business.itemEdit.photos.makeCover', 'Make cover')}
              </Button>
              {selected.is_url_imported === true ? (
                <Text
                  variant="bodySmall"
                  style={{ color: colors.text.secondary }}
                  testID="item-photo-url-imported-note"
                >
                  {t(
                    'business.urlImport.aiCleanupUnavailableShort',
                    'Imported from URL — AI cleanup isn’t available.'
                  )}
                </Text>
              ) : (
                <View style={{ gap: spacing.sm }}>
                  {backgroundRemovalEnabled ? (
                    <Button
                      mode="outlined"
                      icon="image-off-outline"
                      disabled={busySelected || hasRembg || openKinds.includes('rembg')}
                      onPress={() => void cleanup(selected, 'rembg')}
                      testID="item-photo-rembg"
                    >
                      {t('business.itemEdit.photos.removeBg', 'Remove background · Free')}
                    </Button>
                  ) : null}
                  <Button
                    mode="outlined"
                    icon="auto-fix"
                    disabled={busySelected || hasEnhanced || openKinds.includes('ai') || aiTokens <= 0}
                    onPress={() => void cleanup(selected, 'ai')}
                    testID="item-photo-ai"
                  >
                    {t('business.itemEdit.photos.aiCleanup', 'AI cleanup · 1 token')}
                  </Button>
                </View>
              )}
              {hasRembg || hasEnhanced ? (
                <ImageActiveVersionPicker
                  value={activeVersionOf(selected)}
                  hasRembg={hasRembg}
                  hasEnhanced={hasEnhanced}
                  disabled={busySelected}
                  onChange={(version) => void setVersion(selected, version)}
                />
              ) : null}
              <Button
                mode="text"
                icon="delete-outline"
                textColor={colors.error.main}
                onPress={() => toggleDelete(selected.id!)}
                testID="item-photo-delete"
              >
                {t('business.itemEdit.photos.delete', 'Delete photo')}
              </Button>
            </>
          )}
        </View>
      ) : null}

      <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.md }} testID="item-photo-hint">
        {t('business.itemEdit.photos.hint', '{{count}} AI tokens left. New photos and cleanups start right away. Cover and deletions apply when you save.', {
          count: aiTokens,
        })}
      </Text>
    </ItemEditorFrame>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { width: '31%', aspectRatio: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  addTile: { borderWidth: 1.5, borderStyle: 'dashed', gap: 4, padding: 6 },
  img: { width: '100%', height: '100%' },
  cover: { position: 'absolute', left: 6, top: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  spinner: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.35)' },
});
