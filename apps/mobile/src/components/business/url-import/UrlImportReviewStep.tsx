import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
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
import { useProfileMe } from '../../../hooks/useProfileMe';
import { businessApi } from '../../../services/businessApi';
import { uploadBusinessImages } from '../../../services/businessImageUpload';
import { fetchItemFormCategories } from '../../../services/businessItemFormService';
import { fontFamily } from '../../../theme/fonts';
import type { ItemFormCategory } from '../../../types/business/itemForm';
import type { BusinessLocation } from '../../../types/business/locations';
import type {
  UrlImportCandidate,
  UrlImportCreateStatusData,
  UrlImportCreatedItemResult,
} from '../../../types/business/urlImport';
import { normalizeCommissionPricingMode } from '../../../utils/buyerPrice';
import { isFoodCategoryName } from '../../../utils/foodAvailability';
import { isProductTitleBlocked } from '../../../utils/productTitle';
import {
  filterSupportedImageAssets,
  IMAGE_LIBRARY_PICKER_OPTIONS,
} from '../../../utils/supportedImageFormats';
import { extractHostname, localizeUrlImportError } from '../../../utils/urlImport';
import { ProductTitleInput } from '../../common/ProductTitleInput';
import { KeyboardAwareScrollView } from '../../layout/KeyboardAwareScrollView';
import { BuyerPriceHint } from '../BuyerPriceHint';
import {
  ItemFormOptionDialog,
  type FormOption,
} from '../item-form/ItemFormOptionDialog';
import { UrlImportPreviewImage } from './UrlImportPreviewImage';
import { UrlImportProductDetails } from './UrlImportProductDetails';
import {
  changedUrlImportAttributes,
  initialUrlImportAttributes,
  parseUrlImportWeight,
  urlImportCandidateForResult,
  type UrlImportAttributeForm,
} from '../../../utils/urlImportEnrichment';
import { useKeyboardFieldNavigation } from '../../../hooks/useKeyboardFieldNavigation';

export interface ImportedDraftForm {
  itemId: string;
  candidateId: string;
  name: string;
  brandName: string;
  categoryName: string;
  subCategoryName: string;
  description: string;
  price: string;
  quantity: string;
  locationId: string;
  previewPath: string | null;
  replacedPhotoUri: string | null;
  extractedPrice: number | null;
  extractedCurrency: string | null;
  currencyMatch: boolean;
  published: boolean;
  attributes?: UrlImportAttributeForm;
}

export interface UrlImportReviewStepProps {
  sourceUrl: string;
  businessCurrency: string;
  candidates: UrlImportCandidate[];
  selectedLocationId: string;
  locations: BusinessLocation[];
  createStatusData: UrlImportCreateStatusData | null;
  enrichmentFallback?: boolean;
  authHeaders: Record<string, string> | null;
  onImportAnother: () => void;
  onViewItems: () => void;
  onNotify: (message: string) => void;
}

export function UrlImportReviewStep({
  sourceUrl,
  businessCurrency,
  candidates,
  selectedLocationId,
  locations,
  createStatusData,
  enrichmentFallback = false,
  authHeaders,
  onImportAnother,
  onViewItems,
  onNotify,
}: UrlImportReviewStepProps) {
  const keyboard = useKeyboardFieldNavigation([
    { name: 'name', multiline: true },
    { name: 'brand' },
    { name: 'description', multiline: true },
    { name: 'weight' },
    { name: 'dimensions' },
    { name: 'color' },
    { name: 'model' },
    { name: 'price' },
    { name: 'quantity' },
  ]);

  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { me } = useProfileMe();
  const businessId = me?.business?.id ?? '';

  const hostname = extractHostname(sourceUrl);
  const candidateMap = useMemo(() => {
    const m = new Map<string, UrlImportCandidate>();
    for (const c of candidates) m.set(c.candidateId, c);
    return m;
  }, [candidates]);

  const isCreating =
    !createStatusData ||
    createStatusData.createStatus === 'idle' ||
    createStatusData.createStatus === 'creating';

  const createdResults = useMemo(
    () =>
      (createStatusData?.createResults ?? []).filter(
        (r): r is UrlImportCreatedItemResult & { itemId: string } =>
          r.status === 'created' && Boolean(r.itemId)
      ),
    [createStatusData?.createResults]
  );

  const failedOrSkippedResults = useMemo(
    () =>
      (createStatusData?.createResults ?? []).filter(
        (r) => r.status !== 'created'
      ),
    [createStatusData?.createResults]
  );

  const [drafts, setDrafts] = useState<ImportedDraftForm[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [replacingPhoto, setReplacingPhoto] = useState(false);
  const [allDone, setAllDone] = useState(false);
  const [savedAsDraftsCount, setSavedAsDraftsCount] = useState(0);

  // Lazy-load categories only when review step becomes active
  const [categories, setCategories] = useState<ItemFormCategory[]>([]);
  const [picker, setPicker] = useState<'category' | 'subCategory' | 'location' | null>(null);

  useEffect(() => {
    if (isCreating || createdResults.length === 0) return;
    let cancelled = false;
    void fetchItemFormCategories()
      .then((list) => {
        if (!cancelled) setCategories(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isCreating, createdResults.length]);

  // Initialize editable forms once creation finishes
  useEffect(() => {
    if (isCreating) return;
    setDrafts((prev) => {
      if (prev.length > 0) return prev;
      return createdResults.map((res) => {
        const cand = urlImportCandidateForResult(
          candidateMap.get(res.candidateId),
          res
        );
        return {
          itemId: res.itemId,
          candidateId: res.candidateId,
          name: (res.name || cand?.name || '').trim(),
          brandName: cand?.brand ?? '',
          categoryName: cand?.categoryName ?? '',
          subCategoryName: cand?.subCategoryName ?? '',
          description: cand?.description ?? '',
          price:
            cand?.currencyMatch && cand.prefillPrice != null && cand.prefillPrice > 0
              ? String(cand.prefillPrice)
              : '',
          quantity: '1',
          locationId: selectedLocationId || locations[0]?.id || '',
          previewPath: cand?.previewPath ?? null,
          replacedPhotoUri: null,
          extractedPrice: cand?.extractedPrice ?? null,
          extractedCurrency: cand?.extractedCurrency ?? null,
          currencyMatch: cand?.currencyMatch ?? true,
          published: false,
          attributes: initialUrlImportAttributes(cand),
        };
      });
    });
  }, [isCreating, createdResults, candidateMap, selectedLocationId, locations]);

  const current = drafts[activeIndex] ?? null;

  const savedCandidate = useCallback(
    (candidateId: string) => {
      const res = createdResults.find((r) => r.candidateId === candidateId);
      const cand = candidateMap.get(candidateId);
      return res ? urlImportCandidateForResult(cand, res) : cand;
    },
    [candidateMap, createdResults]
  );

  const attributeUpdates = useCallback(
    (draft: ImportedDraftForm) => {
      if (!draft.attributes) return {};
      const saved = savedCandidate(draft.candidateId);
      const brandCleared =
        Boolean(saved?.brand?.trim()) && !draft.brandName.trim();
      return {
        ...changedUrlImportAttributes(draft.attributes, saved),
        ...(brandCleared ? { brand_id: null } : {}),
      };
    },
    [savedCandidate]
  );

  const currentLocation = useMemo(
    () =>
      locations.find((l) => l.id === current?.locationId) ??
      locations[0] ??
      null,
    [locations, current?.locationId]
  );

  const pricingMode = normalizeCommissionPricingMode(
    currentLocation?.commission_pricing_mode
  );

  const patchCurrent = useCallback(
    (patch: Partial<ImportedDraftForm>) => {
      setDrafts((prev) =>
        prev.map((d, idx) => (idx === activeIndex ? { ...d, ...patch } : d))
      );
    },
    [activeIndex]
  );

  const categoryOptions: FormOption[] = useMemo(
    () => categories.map((c) => ({ id: c.name, label: c.name })),
    [categories]
  );

  const subCategoryOptions: FormOption[] = useMemo(() => {
    if (!current?.categoryName) return [];
    const cat = categories.find(
      (c) => c.name.toLowerCase() === current.categoryName.toLowerCase()
    );
    return (cat?.item_sub_categories ?? []).map((s) => ({
      id: s.name,
      label: s.name,
    }));
  }, [categories, current?.categoryName]);

  const locationOptions: FormOption[] = useMemo(
    () => locations.map((l) => ({ id: l.id, label: l.name })),
    [locations]
  );

  const handleReplacePhoto = useCallback(async () => {
    if (!current || !businessId) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      onNotify(
        t(
          'business.items.images.permissionDenied',
          'Photo library permission is required'
        )
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      ...IMAGE_LIBRARY_PICKER_OPTIONS,
      allowsMultipleSelection: false,
    });
    if (result.canceled || !result.assets.length) return;
    const { supported } = filterSupportedImageAssets(result.assets);
    if (!supported.length) {
      onNotify(
        t(
          'business.images.upload.unsupportedFormat',
          'Some photos were skipped. Please use JPEG, PNG, or WebP.'
        )
      );
      return;
    }
    setReplacingPhoto(true);
    try {
      const ids = await uploadBusinessImages([supported[0]], businessId);
      if (ids[0]) {
        await businessApi.images.associateItem(ids[0], current.itemId);
        await businessApi.images.setAsMain(ids[0]);
        patchCurrent({ replacedPhotoUri: supported[0].uri });
        onNotify(t('business.urlImport.review.photoReplaced', 'Photo updated'));
      }
    } catch (e: unknown) {
      onNotify(
        e instanceof Error
          ? e.message
          : t('business.items.images.uploadError', 'Upload failed')
      );
    } finally {
      setReplacingPhoto(false);
    }
  }, [businessId, current, onNotify, patchCurrent, t]);

  const findNextUnpublishedIndex = (list: ImportedDraftForm[], afterIdx: number): number => {
    for (let i = afterIdx + 1; i < list.length; i += 1) {
      if (!list[i].published) return i;
    }
    for (let i = 0; i < afterIdx; i += 1) {
      if (!list[i].published) return i;
    }
    return -1;
  };

  const handlePublishCurrent = useCallback(async () => {
    if (!current) return;
    const trimmedName = current.name.trim();
    if (!trimmedName || isProductTitleBlocked(trimmedName)) {
      onNotify(
        t('business.addItem.looks.nameRequired', 'Add a name for your product.')
      );
      return;
    }
    const parsedPrice = Number.parseFloat(current.price.replace(',', '.'));
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      onNotify(
        t('business.addItem.looks.priceRequired', 'Add a price buyers will pay.')
      );
      return;
    }
    if (!current.locationId) {
      onNotify(
        t(
          'business.addItem.looks.locationRequired',
          'Choose where this item is sold.'
        )
      );
      return;
    }
    if (
      current.attributes &&
      parseUrlImportWeight(current.attributes.weight) === undefined
    ) {
      onNotify(
        t(
          'business.urlImport.autofill.invalidWeight',
          'Enter a weight greater than 0, or leave this empty.'
        )
      );
      return;
    }
    const saved = savedCandidate(current.candidateId);
    if (
      saved &&
      (current.categoryName !== saved.categoryName ||
        current.subCategoryName !== saved.subCategoryName) &&
      (!current.categoryName.trim() || !current.subCategoryName.trim())
    ) {
      onNotify(
        t(
          'business.urlImport.autofill.subcategoryRequired',
          'Choose a subcategory.'
        )
      );
      return;
    }
    const qty = Math.max(0, Number.parseInt(current.quantity, 10) || 1);

    setBusy(true);
    try {
      await businessApi.catalog.updateItem(current.itemId, {
        name: trimmedName,
        description: current.description.trim() || undefined,
        brandName: current.brandName.trim() || undefined,
        categoryName: current.categoryName.trim() || undefined,
        subCategoryName: current.subCategoryName.trim() || undefined,
        price: parsedPrice,
        currency: businessCurrency,
        is_cooked_food: isFoodCategoryName(current.categoryName),
        ...attributeUpdates(current),
      });

      const res = await businessApi.catalog.quickPublish(current.itemId, {
        locationId: current.locationId,
        quantity: qty,
        sellingPrice: parsedPrice,
      });
      if (!res.success) {
        throw new Error(res.error || 'Failed to publish');
      }

      const nextDrafts = drafts.map((d, idx) =>
        idx === activeIndex ? { ...d, published: true } : d
      );
      setDrafts(nextDrafts);
      const nextIdx = findNextUnpublishedIndex(nextDrafts, activeIndex);
      if (nextIdx >= 0) {
        setActiveIndex(nextIdx);
        onNotify(
          t('business.urlImport.review.publishedNext', 'Submitted! Reviewing next item.')
        );
      } else {
        setAllDone(true);
      }
    } catch (e: unknown) {
      onNotify(
        e instanceof Error
          ? e.message
          : t(
              'business.onboarding.firstSale.review.publishFailed',
              'Could not publish product'
            )
      );
    } finally {
      setBusy(false);
    }
  }, [
    activeIndex,
    attributeUpdates,
    businessCurrency,
    current,
    drafts,
    onNotify,
    savedCandidate,
    t,
  ]);

  const handleSaveAllAsDrafts = useCallback(async () => {
    const invalidIndex = drafts.findIndex(
      (d) =>
        !d.published &&
        d.attributes &&
        parseUrlImportWeight(d.attributes.weight) === undefined
    );
    if (invalidIndex >= 0) {
      setActiveIndex(invalidIndex);
      onNotify(
        t(
          'business.urlImport.autofill.invalidWeight',
          'Enter a weight greater than 0, or leave this empty.'
        )
      );
      return;
    }
    setBusy(true);
    try {
      const remaining = drafts.filter((d) => !d.published);
      for (const d of remaining) {
        const parsedPrice = Number.parseFloat(d.price.replace(',', '.'));
        const trimmedName = d.name.trim();
        if (trimmedName) {
          await businessApi.catalog
            .updateItem(d.itemId, {
              name: trimmedName,
              description: d.description.trim() || undefined,
              brandName: d.brandName.trim() || undefined,
              categoryName: d.categoryName.trim() || undefined,
              subCategoryName: d.subCategoryName.trim() || undefined,
              ...attributeUpdates(d),
              ...(Number.isFinite(parsedPrice) && parsedPrice > 0
                ? { price: parsedPrice, currency: businessCurrency }
                : {}),
            })
            .catch(() => undefined);
        }
      }
      setSavedAsDraftsCount(remaining.length);
      setAllDone(true);
    } finally {
      setBusy(false);
    }
  }, [attributeUpdates, businessCurrency, drafts, onNotify, t]);

  // Phase A: Creating drafts progress
  if (isCreating) {
    const total = createStatusData?.createTotalSelected ?? 0;
    const done = createStatusData?.createCompletedCount ?? 0;
    const progress = (createStatusData?.createProgress ?? 10) / 100;
    return (
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
      >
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
          testID="url-import-creating-card"
        >
          <View style={styles.rowBetween}>
            <Text
              variant="titleMedium"
              style={{ color: colors.text.primary, fontFamily: fontFamily.bold, flex: 1 }}
            >
              {t(
                'business.urlImport.review.preparingTitle',
                'Preparing your {{count}} selected products',
                { count: total }
              )}
            </Text>
            <Text variant="labelMedium" style={{ color: colors.primary.main }}>
              {t('business.urlImport.review.readyRatio', '{{done}} of {{total}} ready', {
                done,
                total,
              })}
            </Text>
          </View>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t(
              'business.urlImport.review.preparingSubtitle',
              'Saving original photos and filling in product details.'
            )}
          </Text>
          <ProgressBar
            progress={Math.min(1, Math.max(0.08, progress))}
            color={colors.primary.main}
            style={{ height: 6, borderRadius: 3 }}
          />
          <ActivityIndicator style={{ marginTop: spacing.xs }} color={colors.primary.main} />
        </View>
      </ScrollView>
    );
  }

  // Edge case: all selected failed or were skipped
  if (createdResults.length === 0) {
    return (
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
      >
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
          testID="url-import-create-empty"
        >
          <Text
            variant="titleMedium"
            style={{ color: colors.error.main, fontFamily: fontFamily.bold }}
          >
            {t(
              'business.urlImport.review.noneCreatedTitle',
              'No drafts could be created'
            )}
          </Text>
          {failedOrSkippedResults.map((r) => (
            <Text
              key={r.candidateId}
              variant="bodySmall"
              style={{ color: colors.text.secondary }}
            >
              • {r.name || candidateMap.get(r.candidateId)?.name || r.candidateId}:{' '}
              {r.status === 'skipped_duplicate'
                ? t('business.urlImport.select.alreadyInCatalog', 'Already in your catalog')
                : localizeUrlImportError(r.errorCode, r.error, t)}
            </Text>
          ))}
          <View style={styles.doneActions}>
            <Button mode="outlined" onPress={onImportAnother}>
              {t('business.urlImport.review.importAnother', 'Import another link')}
            </Button>
            <Button mode="contained" onPress={onViewItems}>
              {t('business.urlImport.review.viewMyItems', 'View my items')}
            </Button>
          </View>
        </View>
      </ScrollView>
    );
  }

  // Phase C: All done summary
  if (allDone) {
    const publishedCount = drafts.filter((d) => d.published).length;
    return (
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.md,
              padding: spacing.lg,
              gap: spacing.md,
              alignItems: 'center',
            },
          ]}
          testID="url-import-done-card"
        >
          <MaterialCommunityIcons
            name="check-circle-outline"
            size={48}
            color={colors.primary.main}
          />
          <Text
            variant="headlineSmall"
            style={{
              color: colors.text.primary,
              fontFamily: fontFamily.bold,
              textAlign: 'center',
            }}
          >
            {publishedCount > 0
              ? t(
                  'business.urlImport.review.submittedTitle',
                  '{{count}} products submitted',
                  { count: publishedCount }
                )
              : t(
                  'business.urlImport.review.savedDraftsTitle',
                  '{{count}} drafts saved',
                  { count: savedAsDraftsCount || drafts.length }
                )}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: colors.text.secondary, textAlign: 'center' }}
          >
            {publishedCount > 0
              ? t(
                  'business.urlImport.review.submittedSubtitle',
                  'They’ll appear in your store after the usual listing review.'
                )
              : t(
                  'business.urlImport.review.savedDraftsSubtitle',
                  'You can finish and publish them anytime from your Items list.'
                )}
          </Text>
          <Text
            variant="bodySmall"
            style={{ color: colors.text.secondary, textAlign: 'center' }}
          >
            {t(
              'business.urlImport.aiCleanupUnavailable',
              'Original product photos are kept as-is — AI cleanup isn’t available for URL imports'
            )}
          </Text>
          <View style={styles.doneActions}>
            <Button
              mode="outlined"
              onPress={onImportAnother}
              style={{ flex: 1, borderRadius: borderRadius.md }}
              testID="url-import-another-btn"
            >
              {t('business.urlImport.review.importAnother', 'Import another link')}
            </Button>
            <Button
              mode="contained"
              onPress={onViewItems}
              style={{ flex: 1, borderRadius: borderRadius.md }}
              testID="url-import-view-items-btn"
            >
              {t('business.urlImport.review.viewMyItems', 'View my items')}
            </Button>
          </View>
        </View>
      </ScrollView>
    );
  }

  if (!current) return null;

  const remainingUnpublished = drafts.filter((d) => !d.published).length;
  const hasMoreAfterCurrent = remainingUnpublished > 1;
  const parsedPrice = Number.parseFloat(current.price.replace(',', '.'));
  const hasValidPrice = Number.isFinite(parsedPrice) && parsedPrice > 0;

  return (
    <View style={styles.flex}>
      <KeyboardAwareScrollView
        style={styles.flex}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.xl,
          gap: spacing.md,
        }}
      >
        {/* Header + Draft pill */}
        <View style={styles.rowBetween}>
          <View style={styles.flex}>
            <Text
              variant="labelMedium"
              style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}
            >
              {t(
                'business.urlImport.review.itemCounter',
                'Imported from URL · Item {{current}} of {{total}}',
                { current: activeIndex + 1, total: drafts.length }
              )}
            </Text>
            <Text
              variant="headlineSmall"
              style={{ color: colors.text.primary, fontFamily: fontFamily.bold, marginTop: 2 }}
            >
              {t('business.urlImport.review.checkAndPublish', 'Check and publish')}
            </Text>
          </View>
          <View
            style={[
              styles.draftPill,
              {
                backgroundColor: current.published
                  ? colors.primarySubtle
                  : colors.divider,
                borderRadius: borderRadius.sm,
              },
            ]}
          >
            <Text
              variant="labelSmall"
              style={{
                color: current.published
                  ? colors.primary.main
                  : colors.text.secondary,
                fontFamily: fontFamily.semibold,
              }}
            >
              {current.published
                ? t('business.urlImport.review.submittedPill', 'Submitted')
                : t('business.urlImport.review.draftPill', 'Draft')}
            </Text>
          </View>
        </View>

        {enrichmentFallback ? (
          <Text
            variant="bodyMedium"
            accessibilityLiveRegion="polite"
            style={{ color: colors.text.secondary }}
            testID="url-import-enrichment-fallback"
          >
            {t(
              'business.urlImport.autofill.fallback',
              'Some product details could not be filled in automatically. Check the details below and add anything missing.'
            )}
          </Text>
        ) : null}

        {/* Horizontal item switcher pills when multiple items */}
        {drafts.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
            testID="url-import-item-pills"
          >
            {drafts.map((d, idx) => {
              const selected = idx === activeIndex;
              return (
                <Pressable
                  key={d.itemId}
                  onPress={() => setActiveIndex(idx)}
                  style={[
                    styles.itemPill,
                    {
                      backgroundColor: selected
                        ? colors.primarySubtle
                        : colors.surface,
                      borderColor: selected
                        ? colors.primary.main
                        : colors.divider,
                      borderRadius: borderRadius.sm,
                    },
                  ]}
                >
                  {d.published ? (
                    <MaterialCommunityIcons
                      name="check-circle"
                      size={14}
                      color={colors.primary.main}
                    />
                  ) : null}
                  <Text
                    variant="labelMedium"
                    numberOfLines={1}
                    style={{
                      color: selected ? colors.primary.main : colors.text.primary,
                      fontFamily: selected ? fontFamily.semibold : fontFamily.regular,
                      maxWidth: 120,
                    }}
                  >
                    {d.name || `#${idx + 1}`}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Partial-failure notice if some candidates failed/skipped */}
        {failedOrSkippedResults.length > 0 ? (
          <View
            style={[
              styles.noteRow,
              {
                backgroundColor: colors.primarySubtle,
                borderRadius: borderRadius.sm,
                padding: spacing.sm,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="information-outline"
              size={16}
              color={colors.primary.main}
            />
            <Text variant="bodySmall" style={{ color: colors.text.primary, flex: 1 }}>
              {t(
                'business.urlImport.review.partialNotice',
                '{{count}} selected product(s) were skipped because they are already in your catalog or could not be imported.',
                { count: failedOrSkippedResults.length }
              )}
            </Text>
          </View>
        ) : null}

        {/* Original product photo card — NO AI cleanup controls */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            },
          ]}
          testID="url-import-review-photo-card"
        >
          {current.replacedPhotoUri ? (
            <Image
              source={{ uri: current.replacedPhotoUri }}
              style={{
                width: 68,
                height: 68,
                borderRadius: borderRadius.sm,
              }}
              resizeMode="cover"
            />
          ) : (
            <UrlImportPreviewImage
              previewPath={current.previewPath}
              authHeaders={authHeaders}
              size={68}
            />
          )}
          <View style={styles.flex}>
            <Text
              variant="titleSmall"
              style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
            >
              {t('business.urlImport.review.originalPhoto', 'Original product photo')}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
              {t('business.urlImport.review.savedFromDomain', 'Saved from {{domain}}', {
                domain: hostname,
              })}
            </Text>
            <Pressable
              onPress={() => void handleReplacePhoto()}
              disabled={replacingPhoto || busy}
              style={{ marginTop: 6, alignSelf: 'flex-start' }}
              testID="url-import-replace-photo"
            >
              <Text
                variant="labelMedium"
                style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}
              >
                {replacingPhoto
                  ? t('common.loading', 'Loading…')
                  : t('business.urlImport.review.replacePhoto', 'Replace photo')}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.noteRow} testID="url-import-review-no-ai-cleanup">
          <MaterialCommunityIcons
            name="information-outline"
            size={16}
            color={colors.text.secondary}
          />
          <Text variant="bodySmall" style={{ color: colors.text.secondary, flex: 1 }}>
            {t(
              'business.urlImport.aiCleanupUnavailable',
              'Original product photos are kept as-is — AI cleanup isn’t available for URL imports'
            )}
          </Text>
        </View>

        {/* Prefilled editable fields */}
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
          <ProductTitleInput
            {...keyboard('name')}
            mode="outlined"
            multiline
            scrollEnabled={false}
            label={t('business.onboarding.firstSale.create.name', 'Product name')}
            value={current.name}
            onChangeText={(name) =>
              patchCurrent({ name: name.replace(/[\r\n]+/g, ' ') })
            }
            style={{ backgroundColor: colors.surface }}
            testID="url-import-review-name"
          />

          <View style={styles.twoCol}>
            <TextInput
              {...keyboard('brand')}
              mode="outlined"
              dense
              label={t('business.onboarding.firstSale.create.brand', 'Brand')}
              value={current.brandName}
              onChangeText={(brandName) => patchCurrent({ brandName })}
              style={[styles.flex, { backgroundColor: colors.surface }]}
              testID="url-import-review-brand"
            />
            <Pressable
              onPress={() => setPicker('category')}
              style={styles.flex}
              testID="url-import-review-category"
            >
              <TextInput
                mode="outlined"
                dense
                editable={false}
                pointerEvents="none"
                label={t('business.onboarding.firstSale.create.category', 'Category')}
                value={current.categoryName}
                right={<TextInput.Icon icon="chevron-down" />}
                style={{ backgroundColor: colors.surface }}
              />
            </Pressable>
          </View>

          {subCategoryOptions.length > 0 || current.subCategoryName ? (
            <Pressable
              onPress={() => setPicker('subCategory')}
              testID="url-import-review-subcategory"
            >
              <TextInput
                mode="outlined"
                dense
                editable={false}
                pointerEvents="none"
                label={t(
                  'business.onboarding.firstSale.create.subCategory',
                  'Subcategory'
                )}
                value={current.subCategoryName}
                right={<TextInput.Icon icon="chevron-down" />}
                style={{ backgroundColor: colors.surface }}
              />
            </Pressable>
          ) : null}

          <TextInput
            {...keyboard('description')}
            mode="outlined"
            multiline
            numberOfLines={3}
            label={t('business.onboarding.firstSale.create.description', 'Description')}
            value={current.description}
            onChangeText={(description) => patchCurrent({ description })}
            style={{ backgroundColor: colors.surface }}
            testID="url-import-review-description"
          />

          <UrlImportProductDetails
            key={current.itemId}
            keyboardNavigation={keyboard}
            value={
              current.attributes ??
              initialUrlImportAttributes(savedCandidate(current.candidateId))
            }
            candidate={savedCandidate(current.candidateId)}
            disabled={busy || current.published}
            onChange={(attributes) => patchCurrent({ attributes })}
          />

          {!current.currencyMatch &&
          current.extractedPrice != null &&
          current.extractedPrice > 0 ? (
            <Text
              variant="bodySmall"
              style={{ color: colors.primary.main }}
              testID="url-import-review-currency-ref"
            >
              {t(
                'business.urlImport.review.originalCurrencyRef',
                'Source page listed {{price}} {{sourceCurrency}}. Enter your local price in {{currency}} below.',
                {
                  price: current.extractedPrice,
                  sourceCurrency: current.extractedCurrency || '',
                  currency: businessCurrency,
                }
              )}
            </Text>
          ) : null}

          <TextInput
            {...keyboard('price')}
            mode="outlined"
            dense
            keyboardType="decimal-pad"
            label={t('business.onboarding.firstSale.create.price', 'Price')}
            value={current.price}
            onChangeText={(price) => patchCurrent({ price })}
            right={<TextInput.Affix text={businessCurrency} />}
            style={{ backgroundColor: colors.surface }}
            testID="url-import-review-price"
          />

          <BuyerPriceHint
            price={hasValidPrice ? current.price : ''}
            currency={businessCurrency}
            pricingMode={pricingMode}
            testID="url-import-review-buyer-price"
          />

          <View style={styles.twoCol}>
            <Pressable
              disabled={locations.length <= 1}
              onPress={() => setPicker('location')}
              style={[styles.flex, { flex: 2 }]}
            >
              <TextInput
                mode="outlined"
                dense
                editable={false}
                pointerEvents="none"
                label={t('business.urlImport.paste.addToStore', 'Add to store')}
                value={currentLocation?.name ?? ''}
                right={
                  locations.length > 1 ? (
                    <TextInput.Icon icon="chevron-down" />
                  ) : undefined
                }
                style={{ backgroundColor: colors.surface }}
              />
            </Pressable>
            <TextInput
              {...keyboard('quantity')}
              mode="outlined"
              dense
              keyboardType="number-pad"
              label={t('business.urlImport.review.stock', 'Stock')}
              value={current.quantity}
              onChangeText={(q) =>
                patchCurrent({ quantity: q.replace(/[^0-9]/g, '') })
              }
              style={[styles.flex, { backgroundColor: colors.surface }]}
              testID="url-import-review-stock"
            />
          </View>
        </View>
      </KeyboardAwareScrollView>

      {/* Bottom CTAs */}
      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.divider,
            paddingHorizontal: spacing.md,
            paddingTop: spacing.sm,
            paddingBottom: Math.max(insets.bottom, spacing.md),
            gap: spacing.xs,
          },
        ]}
      >
        <Button
          mode="contained"
          loading={busy}
          disabled={busy || current.published}
          onPress={() => void handlePublishCurrent()}
          contentStyle={{ height: 48 }}
          style={{ borderRadius: borderRadius.md }}
          testID="url-import-publish-cta"
        >
          {hasMoreAfterCurrent
            ? t(
                'business.urlImport.review.publishAndNext',
                'Publish and review next item'
              )
            : t('business.urlImport.review.publishItem', 'Publish item')}
        </Button>

        <View style={styles.secondaryActions}>
          <Button
            mode="text"
            compact
            disabled={busy}
            onPress={() => void handleSaveAllAsDrafts()}
            testID="url-import-save-drafts"
          >
            {t('business.urlImport.review.saveAllDrafts', 'Save all as drafts')}
          </Button>
          {drafts.length > 1 ? (
            <Button
              mode="text"
              compact
              disabled={busy}
              onPress={() =>
                setActiveIndex((prev) => (prev + 1) % drafts.length)
              }
              testID="url-import-next-item"
            >
              {t('business.urlImport.review.nextItem', 'Next item')}
            </Button>
          ) : null}
        </View>
      </View>

      <ItemFormOptionDialog
        visible={picker === 'category'}
        title={t('business.onboarding.firstSale.create.category', 'Category')}
        options={categoryOptions}
        selectedId={current.categoryName || null}
        allowClear={false}
        onDismiss={() => setPicker(null)}
        onSelect={(name) => {
          patchCurrent({ categoryName: name, subCategoryName: '' });
          setPicker(null);
        }}
        onCreateNew={(name) => {
          patchCurrent({ categoryName: name, subCategoryName: '' });
          setPicker(null);
        }}
      />

      <ItemFormOptionDialog
        visible={picker === 'subCategory'}
        title={t('business.onboarding.firstSale.create.subCategory', 'Subcategory')}
        options={subCategoryOptions}
        selectedId={current.subCategoryName || null}
        allowClear={false}
        onDismiss={() => setPicker(null)}
        onSelect={(name) => {
          patchCurrent({ subCategoryName: name });
          setPicker(null);
        }}
        onCreateNew={(name) => {
          patchCurrent({ subCategoryName: name });
          setPicker(null);
        }}
      />

      <ItemFormOptionDialog
        visible={picker === 'location'}
        title={t('business.urlImport.paste.addToStore', 'Add to store')}
        options={locationOptions}
        selectedId={current.locationId || null}
        allowClear={false}
        onDismiss={() => setPicker(null)}
        onSelect={(id) => {
          patchCurrent({ locationId: id });
          setPicker(null);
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  draftPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  itemPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  secondaryActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  doneActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 8,
  },
});
