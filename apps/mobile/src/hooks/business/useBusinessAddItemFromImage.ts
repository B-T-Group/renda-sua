import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ImagePickerAsset } from 'expo-image-picker';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Alert } from 'react-native';
import { businessApi } from '../../services/businessApi';
import { useDraftSuggestions } from './useDraftSuggestions';
import { useSellerCommissionRate } from './useSellerCommissionRate';
import {
  computePriceEntryBreakdown,
  resolveLocationPricingMode,
} from '../../utils/buyerPrice';
import { swapDraftPhoto, type PhotoQualityWarning } from '../../utils/photoQuality';
import { uploadSingleBusinessImage } from '../../services/businessImageUpload';
import type { BusinessRootStackParamList } from '../../navigation/types';
import type { BusinessLocation } from '../../types/business/locations';
import { pickDefaultLocationId } from '../../utils/addItemLocationDefault';
import {
  readLastUsedLocationId,
  writeLastUsedLocationId,
} from '../../utils/addItemLastLocationStorage';
import type {
  CreatedSaleItemSummary,
  ImageItemSuggestionConfidence,
  ImageItemSuggestions,
  ListingQualityScore,
  DuplicateCandidate,
  UpdateBusinessItemPayload,
} from '../../types/business/items';
import type { AiReviewFormValues } from '../../components/business/add-item/addItemFormValues';
import {
  buildListingWizardDraft,
  clearListingWizardDraft,
  draftHasRestorableContent,
  readListingWizardDraft,
  writeListingWizardDraft,
} from '../../utils/listingWizardDraftStorage';
import {
  filterSupportedImageAssets,
  IMAGE_LIBRARY_PICKER_OPTIONS,
} from '../../utils/supportedImageFormats';
import { trackProductCreateEvent } from '../../utils/productCreateAnalytics';
import { resolveEnhancedPreviewUrl } from '../../utils/resolveEnhancedPreviewUrl';
import { isShippingPriceValid, parseShippingPrice } from '../../utils/itemFulfillment';
import {
  buildCleanupSelections,
  cleanupKindsFromDraft,
  hasAnyCleanupSelection,
  removeCleanupKindAt,
  reorderCleanupKindsToMain,
  stripBackgroundRemoval,
  toggleCleanupKindAt,
  type CleanupKindsByIndex,
} from '../../utils/imageCleanupKinds';
import type { ImageCleanupKindSelection } from '../../types/imageCleanup';
import {
  PROCESSING_TIMEOUTS_MS,
  initialProcessingStages,
  withTimeout,
  type ProcessingStageKey,
  type ProcessingStageState,
} from '../../utils/productCreateProcessing';
import {
  SALE_STEP,
  SALE_STEP_COUNT,
  SIMILAR_PRICE_LOOKUPS,
  buildAutofillHint,
  isDepositValid,
  looksRightProblem,
  needsExtraDetailsForAutofill,
  photoSetKey,
  restoreSaleWizardStep,
  similarPriceHint,
  type LooksRightProblem,
} from '../../utils/addItemPhotoFirst';
import {
  FOOD_CATEGORY_NAME,
  FOOD_SUB_CATEGORY_NAME,
  isFoodCategoryName,
} from '../../utils/foodAvailability';
import {
  EMPTY_PRESTEP,
  aiNameSuggestion,
  keptPill,
  isPriceKept,
  mergeSuggestionForm,
  saveSellerPhotoDetails,
  sellerAutofillHint,
  type PrestepEntry,
} from '../../utils/addItemPrestep';
import { useBackgroundRemovalEnabled } from '../useBackgroundRemovalEnabled';
import { useProfileMe } from '../useProfileMe';
import { useImageItemSuggestions } from './useImageItemSuggestions';
import { useSupportedCurrencies } from './useSupportedCurrencies';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

/** Photos → Building (upload + AI, with extra-details fallback) → "Looks right?" card → Done */
export { SALE_STEP, SALE_STEP_COUNT };

const EMPTY_FORM: AiReviewFormValues = {
  name: '',
  description: '',
  categoryName: '',
  subCategoryName: '',
  brandName: '',
  price: '',
  quantity: '1',
  locationId: '',
  isUsed: false,
  initialDepositEnabled: false,
  initialDepositPercent: '',
  payAtPickupEnabled: true,
  shippingEnabled: false,
  shippingPrice: '',
};

export function useBusinessAddItemFromImage(options?: { initialLocationId?: string }) {
  const initialLocationId = options?.initialLocationId;
  const { t } = useTranslation();
  const commissionRate = useSellerCommissionRate();
  const navigation = useNavigation<Nav>();
  const { me, loading: profileLoading, refetch: refetchMe } = useProfileMe();
  const businessId = me?.business?.id;
  const businessName = me?.business?.name;
  const aiTokens = me?.business?.ai_tokens ?? 0;
  const { defaultCurrency } = useSupportedCurrencies();
  const currency = (
    defaultCurrency ||
    me?.currency ||
    'XAF'
  ).toUpperCase();

  const [step, setStep] = useState<number>(SALE_STEP.photos);
  const [assets, setAssets] = useState<ImagePickerAsset[]>([]);
  const [imageIds, setImageIds] = useState<(string | null)[]>([]);
  const [createdItem, setCreatedItem] = useState<CreatedSaleItemSummary | null>(
    null
  );
  const [locationName, setLocationName] = useState<string | undefined>();
  const [savedAsDraft, setSavedAsDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const [isFoodItem, setIsFoodItem] = useState(false);
  /** True when AI could not autofill from the photo alone and asks for extra details. */
  const [needsExtraDetails, setNeedsExtraDetails] = useState(false);
  /** True while retrying AI autofill with merchant-provided extra details. */
  const [retryingWithDetails, setRetryingWithDetails] = useState(false);
  /** The optional details form opened from the photo step. */
  const [editingPhotoDetails, setEditingPhotoDetails] = useState(false);
  /** Name entered during the extra-details fallback; preserved when AI merges suggestions. */
  const [prestep, setPrestep] = useState<PrestepEntry>(EMPTY_PRESTEP);
  /** Last name the AI proposed, offered as a chip when it differs from the seller's. */
  const [aiName, setAiName] = useState<string | null>(null);
  const [form, setForm] = useState<AiReviewFormValues>(EMPTY_FORM);
  const [confidence, setConfidence] =
    useState<ImageItemSuggestionConfidence | null>(null);
  const [listingQuality, setListingQuality] =
    useState<ListingQualityScore | null>(null);
  const [duplicateCandidates, setDuplicateCandidates] = useState<
    DuplicateCandidate[]
  >([]);
  const [categoryAlternates, setCategoryAlternates] = useState<string[]>([]);
  const [aiFilled, setAiFilled] = useState(false);
  const [aiFailed, setAiFailed] = useState(false);
  const [similarPrices, setSimilarPrices] = useState<number[]>([]);
  const [locations, setLocations] = useState<BusinessLocation[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [locationsLoaded, setLocationsLoaded] = useState(false);
  const [flowStartedAt, setFlowStartedAt] = useState(() => Date.now());
  const backgroundRemovalEnabled = useBackgroundRemovalEnabled();
  const [storedCleanupKinds, setCleanupKinds] = useState<CleanupKindsByIndex>({});
  // A saved draft can hold a background-removal pick; it is ignored while the option is off.
  const cleanupKinds = useMemo(
    () =>
      backgroundRemovalEnabled
        ? storedCleanupKinds
        : stripBackgroundRemoval(storedCleanupKinds),
    [backgroundRemovalEnabled, storedCleanupKinds]
  );
  const [processingStages, setProcessingStages] = useState<
    ProcessingStageState[]
  >(() => initialProcessingStages(false));
  const [processingComplete, setProcessingComplete] = useState(false);
  const [processingFailed, setProcessingFailed] = useState(false);
  const [processingTimedOut, setProcessingTimedOut] = useState(false);
  const [processingError, setProcessingError] = useState<string | null>(null);
  const [lastProcessedKey, setLastProcessedKey] = useState('');
  const [cleanupQueued, setCleanupQueued] = useState(false);
  const [, setCleanupJobId] = useState<string | null>(null);
  const [enhancedPreviewUrl, setEnhancedPreviewUrl] = useState<string | null>(
    null
  );

  const {
    suggestions,
    loading: aiLoading,
    error: aiError,
    fetchSuggestions,
    reset: resetSuggestions,
  } = useImageItemSuggestions();

  const createdItemIdRef = useRef<string | undefined>(undefined);
  const cleanupJobIdRef = useRef<string | null>(null);
  /** Legacy draft AI indexes — applied once profile token balance is known. */
  const pendingLegacyAiIndexesRef = useRef<number[] | null>(null);
  const stepRef = useRef(step);
  stepRef.current = step;
  const resetOnNextFocusRef = useRef(false);
  const suppressPersistRef = useRef(false);
  const processingRunRef = useRef(0);
  const replacingPhotoRef = useRef(false);
  /** Photos upload the moment they are added; the pipeline reuses these. */
  const uploadedByUriRef = useRef(new Map<string, string>());
  const uploadsInFlightRef = useRef(new Map<string, Promise<string>>());
  const pipelineCtxRef = useRef({
    assets,
    imageIds,
    isFoodItem,
    locationId: form.locationId || initialLocationId || '',
    businessId,
    cleanupKinds,
    cleanupQueued,
    aiError,
    prestep,
  });
  pipelineCtxRef.current = {
    assets,
    imageIds,
    isFoodItem,
    locationId: form.locationId || initialLocationId || '',
    businessId,
    cleanupKinds,
    cleanupQueued,
    aiError,
    prestep,
  };
  const minPhotos = 1;

  useEffect(() => {
    trackProductCreateEvent('product_create.flow_opened', {
      entry: 'BusinessAddItemFromImage',
    });
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      void refetchMe();
    });
    return unsubscribe;
  }, [navigation, refetchMe]);

  useEffect(() => {
    void restoreDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const pending = pendingLegacyAiIndexesRef.current;
    if (!pending || me == null) return;
    pendingLegacyAiIndexesRef.current = null;
    const legacy: CleanupKindsByIndex = {};
    const tokenCap = Math.max(0, me.business?.ai_tokens ?? 0);
    let aiUsed = 0;
    for (const i of pending) {
      if (aiUsed >= tokenCap) break;
      legacy[i] = 'ai';
      aiUsed += 1;
    }
    setCleanupKinds(legacy);
  }, [me]);

  useEffect(() => {
    createdItemIdRef.current = createdItem?.id;
  }, [createdItem?.id]);

  // Late AI results (after a timeout or a retry) fill only what is still empty.
  useEffect(() => {
    if (suggestions) applySuggestions(suggestions, true, isFoodItem);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestions, isFoodItem]);

  useEffect(() => {
    persistDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    step,
    imageIds,
    createdItem?.id,
    assets,
    form,
    isFoodItem,
    prestep,
    savedAsDraft,
    cleanupKinds,
  ]);

  const ensureUploaded = useCallback(
    (asset: ImagePickerAsset, bid: string): Promise<string> => {
      const done = uploadedByUriRef.current.get(asset.uri);
      if (done) return Promise.resolve(done);
      const inFlight = uploadsInFlightRef.current.get(asset.uri);
      if (inFlight) return inFlight;
      const promise = uploadSingleBusinessImage(asset, bid)
        .then((id) => {
          const stillThere = pipelineCtxRef.current.assets.some((a) => a.uri === asset.uri);
          if (!stillThere && !createdItemIdRef.current) {
            // Removed while it was uploading: don't leave a stray photo in the library.
            void businessApi.images.deleteImage(id).catch(() => undefined);
            return id;
          }
          uploadedByUriRef.current.set(asset.uri, id);
          trackProductCreateEvent('product_create.photo_upload_completed', {});
          setImageIds((prev) =>
            pipelineCtxRef.current.assets.map(
              (a, j) => prev[j] ?? uploadedByUriRef.current.get(a.uri) ?? null
            )
          );
          return id;
        })
        .finally(() => {
          uploadsInFlightRef.current.delete(asset.uri);
        });
      uploadsInFlightRef.current.set(asset.uri, promise);
      return promise;
    },
    []
  );

  // Start uploading as soon as a photo is added, while the merchant is still on the photos.
  useEffect(() => {
    if (!businessId || step !== SALE_STEP.photos) return;
    assets.forEach((asset, i) => {
      if (imageIds[i]) return;
      ensureUploaded(asset, businessId).catch(() => undefined);
    });
  }, [assets, imageIds, businessId, step, ensureUploaded]);

  const restoreDraft = async () => {
    const draft = await readListingWizardDraft('sale');
    if (!draft || !draftHasRestorableContent(draft)) return;
    // Nothing worth reopening (e.g. skipped the first step, then left): start fresh.
    const hasContent =
      !!draft.createdItemId ||
      (draft.assetUris?.length ?? 0) > 0 ||
      draft.imageIds.some((id) => !!id) ||
      !!draft.form?.name?.trim() ||
      !!draft.form?.price?.trim();
    if (!hasContent) {
      await clearListingWizardDraft('sale');
      return;
    }
    const restoredStep = restoreSaleWizardStep({
      step: draft.step,
      stepVersion: draft.stepVersion,
      hasCreatedItem: !!draft.createdItemId,
    });
    // Completed / draft-saved runs should not reopen as a filled form.
    if (draft.savedAsDraft || restoredStep >= SALE_STEP.done) {
      await clearListingWizardDraft('sale');
      return;
    }
    trackProductCreateEvent('product_create.draft_resumed', {
      ageHours: Math.round((Date.now() - draft.savedAt) / 3600000),
    });
    setStep(restoredStep);
    setSavedAsDraft(!!draft.savedAsDraft);
    setImageIds((draft.imageIds ?? []).map((id) => (id ? id : null)));
    if (draft.createdItemId) {
      setCreatedItem({ id: draft.createdItemId, name: draft.form?.name ?? '' });
      createdItemIdRef.current = draft.createdItemId;
    }
    if (draft.assetUris?.length) {
      setAssets(draft.assetUris.map((uri) => ({ uri, width: 0, height: 0 })));
    }
    if (restoredStep === SALE_STEP.looks) {
      setLastProcessedKey(photoSetKey(draft.imageIds ?? []));
    }
    applyDraftForm(draft.form);
    if (draft.cleanupKinds) {
      setCleanupKinds(cleanupKindsFromDraft(draft.cleanupKinds));
    } else if (draft.asyncCleanupRequested) {
      const indexes =
        draft.cleanupSelectedIndexes ??
        (draft.assetUris ?? []).map((_, i) => i);
      pendingLegacyAiIndexesRef.current = indexes;
      if (me != null) {
        const legacy: CleanupKindsByIndex = {};
        const tokenCap = Math.max(0, me.business?.ai_tokens ?? 0);
        let aiUsed = 0;
        for (const i of indexes) {
          if (aiUsed >= tokenCap) break;
          legacy[i] = 'ai';
          aiUsed += 1;
        }
        pendingLegacyAiIndexesRef.current = null;
        setCleanupKinds(legacy);
      }
    }
  };

  const applyDraftForm = (
    snap: {
      name?: string;
      description?: string;
      categoryName?: string;
      subCategoryName?: string;
      brandName?: string;
      price?: string;
      quantity?: string;
      locationId?: string;
      isFoodItem?: boolean;
      isUsed?: boolean;
      payAtPickupEnabled?: boolean;
      shippingEnabled?: boolean;
      shippingPrice?: string;
      sellerName?: string;
      sellerPrice?: string;
      sellerDetails?: string;
    } | undefined
  ) => {
    if (!snap) return;
    // Older drafts have no seller values: everything on them came from the AI.
    setPrestep({
      name: snap.sellerName?.trim() ?? '',
      price: snap.sellerPrice?.trim() ?? '',
      ...(snap.sellerDetails?.trim()
        ? { details: snap.sellerDetails.trim() }
        : {}),
    });
    setForm((prev) => ({
      ...prev,
      name: snap.name ?? '',
      description: snap.description ?? '',
      categoryName: snap.categoryName ?? '',
      subCategoryName: snap.subCategoryName ?? '',
      brandName: snap.brandName ?? '',
      price: snap.price ?? '',
      quantity: snap.quantity ?? '1',
      locationId: snap.locationId ?? '',
      isUsed: snap.isUsed === true,
      payAtPickupEnabled: snap.payAtPickupEnabled !== false,
      shippingEnabled: snap.shippingEnabled === true,
      shippingPrice: snap.shippingPrice ?? '',
    }));
    setIsFoodItem(snap.isFoodItem === true);
  };

  const persistDraft = () => {
    // Never re-write a draft from the success screen (would undo clear after publish).
    if (suppressPersistRef.current || step === SALE_STEP.done) return;
    const draft = buildListingWizardDraft({
      kind: 'sale',
      step,
      imageIds,
      createdItemId: createdItem?.id,
      savedAsDraft,
      assetUris: assets.map((a) => a.uri).filter(Boolean),
      cleanupKinds: Object.fromEntries(
        Object.entries(cleanupKinds).map(([k, v]) => [k, v])
      ),
      form: {
        name: form.name,
        description: form.description,
        categoryName: form.categoryName,
        subCategoryName: form.subCategoryName,
        brandName: form.brandName,
        price: form.price,
        isFoodItem,
        quantity: form.quantity,
        locationId: form.locationId,
        isUsed: form.isUsed,
        payAtPickupEnabled: form.payAtPickupEnabled,
        shippingEnabled: form.shippingEnabled,
        shippingPrice: form.shippingPrice,
        sellerName: prestep.name || undefined,
        sellerPrice: prestep.price || undefined,
        sellerDetails: prestep.details || undefined,
      },
    });
    if (draft) void writeListingWizardDraft(draft);
  };

  const applySuggestions = useCallback(
    (
      data: ImageItemSuggestions,
      preferEmptyOnly = true,
      foodItem = false
    ) => {
      setConfidence(data.confidence ?? null);
      setListingQuality(data.listingQuality ?? null);
      setDuplicateCandidates(data.duplicateCandidates ?? []);
      setCategoryAlternates(data.categoryAlternates ?? []);
      setAiFilled(true);
      setAiFailed(false);
      setAiName(data.name?.trim() || null);
      // The AI can still turn cooked food on, even if the seller left it off.
      if (data.isFoodItem === true) setIsFoodItem(true);
      const seller = pipelineCtxRef.current.prestep;
      setForm((prev) =>
        mergeSuggestionForm(prev, data, preferEmptyOnly, foodItem, seller)
      );
      if ((data.duplicateCandidates?.length ?? 0) > 0) {
        trackProductCreateEvent('product_create.duplicate_warning_shown', {
          count: data.duplicateCandidates!.length,
        });
      }
    },
    []
  );

  const patchStage = useCallback(
    (key: ProcessingStageKey, patch: Partial<ProcessingStageState>) => {
      setProcessingStages((prev) =>
        prev.map((s) => (s.key === key ? { ...s, ...patch } : s))
      );
    },
    []
  );

  const appendAssets = useCallback(
    (newAssets: ImagePickerAsset[], source: 'camera' | 'gallery') => {
      if (!newAssets.length) return;
      const { supported, rejectedCount } = filterSupportedImageAssets(newAssets);
      if (rejectedCount > 0) {
        setSnackbar(
          t(
            'business.images.upload.unsupportedFormat',
            'Some photos were skipped. Please use JPEG, PNG, or WebP.'
          )
        );
      }
      if (!supported.length) return;
      setLastProcessedKey('');
      setCleanupQueued(false);
      setCleanupJobId(null);
      cleanupJobIdRef.current = null;
      setEnhancedPreviewUrl(null);
      setAssets((prev) => {
        const start = prev.length;
        supported.forEach((_, i) => {
          trackProductCreateEvent('product_create.photo_captured', {
            index: start + i,
            source,
          });
        });
        return [...prev, ...supported];
      });
      setImageIds((ids) => [...ids, ...supported.map(() => null)]);
    },
    [t]
  );

  const pickImages = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      setSnackbar(
        t(
          'business.onboarding.firstSale.upload.photoPermissionDenied',
          'Photo library permission is required'
        )
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      ...IMAGE_LIBRARY_PICKER_OPTIONS,
      allowsMultipleSelection: true,
      base64: false,
    });
    if (!result.canceled && result.assets.length) {
      appendAssets(result.assets, 'gallery');
    }
  }, [appendAssets, t]);

  const takePhoto = useCallback(async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      setSnackbar(
        t(
          'business.onboarding.firstSale.upload.cameraPermissionDenied',
          'Camera permission is required'
        )
      );
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      ...IMAGE_LIBRARY_PICKER_OPTIONS,
      base64: false,
    });
    if (!result.canceled && result.assets.length) {
      appendAssets(result.assets, 'camera');
    }
  }, [appendAssets, t]);

  const removeAssetAt = useCallback((index: number) => {
    const removed = pipelineCtxRef.current.assets[index];
    const removedId = pipelineCtxRef.current.imageIds[index];
    if (removed) uploadedByUriRef.current.delete(removed.uri);
    // An early upload that never reached a product is just a stray library photo.
    if (removedId && !createdItemIdRef.current) {
      void businessApi.images.deleteImage(removedId).catch(() => undefined);
    }
    setLastProcessedKey('');
    setCleanupQueued(false);
    setCleanupJobId(null);
    cleanupJobIdRef.current = null;
    setEnhancedPreviewUrl(null);
    setAssets((prev) => prev.filter((_, i) => i !== index));
    setImageIds((prev) => prev.filter((_, i) => i !== index));
    setCleanupKinds((prev) => removeCleanupKindAt(prev, index));
  }, []);

  const setMainAt = useCallback((index: number) => {
    if (index <= 0) return;
    setLastProcessedKey('');
    const reorder = <T,>(arr: T[]) => {
      const next = [...arr];
      const [picked] = next.splice(index, 1);
      next.unshift(picked);
      return next;
    };
    setAssets(reorder);
    setImageIds((prev) => {
      const next = reorder(prev);
      const mainId = next[0];
      if (mainId && createdItemIdRef.current) {
        void businessApi.images.setAsMain(mainId).catch(() => undefined);
      }
      return next;
    });
    setCleanupKinds((prev) => reorderCleanupKindsToMain(prev, index));
  }, []);

  const setCleanupKindAt = useCallback(
    (index: number, kind: ImageCleanupKindSelection) => {
      setCleanupKinds((prev) => {
        if (kind === null) {
          return { ...prev, [index]: null };
        }
        return toggleCleanupKindAt(prev, index, kind, aiTokens);
      });
      if (kind === 'ai' || kind === 'rembg') {
        trackProductCreateEvent('product_create.cleanup_opted_in', {
          count: 1,
          kind,
        });
      } else {
        trackProductCreateEvent('product_create.cleanup_skipped');
      }
    },
    [aiTokens]
  );

  /** One tap from the photos: upload what is left, create the draft, read the photo. */
  const startProcessing = useCallback(async () => {
    if (assets.length < minPhotos) {
      setSnackbar(
        t(
          'business.images.validation.minPhotos',
          'Add at least {{count}} photos to continue.',
          { count: minPhotos }
        )
      );
      return;
    }
    if (!businessId) {
      setSnackbar(
        t(
          'business.onboarding.firstSale.upload.businessRequired',
          'Your business profile must be loaded before uploading photos.'
        )
      );
      return;
    }
    // Back on the photos with nothing changed: go straight back to the card.
    const { cleanupKinds: kinds } = pipelineCtxRef.current;
    const wantCleanup = hasAnyCleanupSelection(kinds);
    const readyIds = imageIds.filter((id): id is string => !!id);
    const canReuse =
      !!createdItemIdRef.current &&
      readyIds.length >= assets.length &&
      lastProcessedKey !== '' &&
      lastProcessedKey === photoSetKey(imageIds) &&
      (!wantCleanup || cleanupQueued);
    if (canReuse) {
      setStep(SALE_STEP.looks);
      return;
    }
    setStep(SALE_STEP.building);
    setNeedsExtraDetails(false);
    setRetryingWithDetails(false);
    setProcessingComplete(false);
    setProcessingFailed(false);
    setProcessingTimedOut(false);
    setProcessingError(null);
    setProcessingStages(initialProcessingStages(wantCleanup));
    const runId = ++processingRunRef.current;
    await runProcessingPipeline(runId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    assets.length,
    businessId,
    cleanupQueued,
    imageIds,
    lastProcessedKey,
    t,
  ]);

  const openLooksRightIfStillBuilding = (runId: number) => {
    if (processingRunRef.current !== runId) return;
    if (stepRef.current !== SALE_STEP.building) return;
    if (!createdItemIdRef.current) return;
    setStep(SALE_STEP.looks);
  };

  const runProcessingPipeline = async (runId: number) => {
    const rerun = !!createdItemIdRef.current;
    const overallTimer = setTimeout(() => {
      if (processingRunRef.current !== runId) return;
      setProcessingTimedOut(true);
      setProcessingComplete(true);
      if (createdItemIdRef.current) {
        // Draft exists but AI timed out: let the merchant add details or fill in manually.
        setNeedsExtraDetails(true);
      } else {
        setProcessingFailed(true);
      }
    }, PROCESSING_TIMEOUTS_MS.overall);

    try {
      const uploadedIds = await stageUpload(runId);
      if (processingRunRef.current !== runId) return;
      if (!uploadedIds?.length) {
        setProcessingFailed(true);
        setProcessingComplete(true);
        return;
      }

      const itemId = await stageDraft(runId, uploadedIds[0]);
      if (processingRunRef.current !== runId) return;
      if (!itemId) {
        setProcessingFailed(true);
        setProcessingComplete(true);
        return;
      }

      await stageAssociateExtras(itemId, uploadedIds);
      await stageCleanup(runId, itemId, uploadedIds);
      const analyzedData = await stageAnalyze(runId, uploadedIds, rerun);
      if (processingRunRef.current !== runId) return;

      setLastProcessedKey(photoSetKey(pipelineCtxRef.current.imageIds));
      if (hasAnyCleanupSelection(pipelineCtxRef.current.cleanupKinds)) {
        setCleanupQueued(true);
        void resolveEnhancedPreviewUrl({
          itemId,
          jobId: cleanupJobIdRef.current,
        }).then((url) => {
          if (url && processingRunRef.current === runId) {
            setEnhancedPreviewUrl(url);
          }
        });
      }
      setProcessingComplete(true);
      // The seller already gave details on the photo step: don't ask again.
      // The review card is editable and shows when AI could not fill it in.
      if (
        needsExtraDetailsForAutofill(analyzedData) &&
        !pipelineCtxRef.current.prestep.name.trim()
      ) {
        setNeedsExtraDetails(true);
      } else {
        openLooksRightIfStillBuilding(runId);
      }
    } catch (e: unknown) {
      if (processingRunRef.current !== runId) return;
      setProcessingError(e instanceof Error ? e.message : 'Processing failed');
      setProcessingFailed(true);
      setProcessingComplete(true);
    } finally {
      clearTimeout(overallTimer);
    }
  };

  const stageUpload = async (runId: number): Promise<string[] | null> => {
    patchStage('upload', { status: 'active' });
    try {
      const ids = await withTimeout(
        uploadAllAssets(),
        PROCESSING_TIMEOUTS_MS.uploadOverall,
        'Upload'
      );
      if (processingRunRef.current !== runId) return null;
      setImageIds(ids);
      pipelineCtxRef.current = { ...pipelineCtxRef.current, imageIds: ids };
      patchStage('upload', { status: 'done' });
      return ids.filter((id): id is string => !!id);
    } catch (e: unknown) {
      patchStage('upload', {
        status: 'error',
        detail: e instanceof Error ? e.message : 'Upload failed',
      });
      setProcessingError(e instanceof Error ? e.message : 'Upload failed');
      return null;
    }
  };

  const uploadAllAssets = async (): Promise<(string | null)[]> => {
    const { assets: currentAssets, imageIds: currentIds, businessId: bid } =
      pipelineCtxRef.current;
    if (!bid) throw new Error('Missing business');
    // Early uploads are usually done by now; this only waits for the rest.
    return Promise.all(
      currentAssets.map((asset, i) =>
        currentIds[i] ? Promise.resolve(currentIds[i]) : ensureUploaded(asset, bid)
      )
    );
  };

  const stageDraft = async (
    runId: number,
    primaryId: string
  ): Promise<string | undefined> => {
    patchStage('draft', { status: 'active' });
    try {
      if (createdItemIdRef.current) {
        try {
          await businessApi.images.setAsMain(primaryId);
        } catch {
          // non-fatal — draft already exists
        }
        patchStage('draft', { status: 'done' });
        return createdItemIdRef.current;
      }
      // A name typed before the photo names the draft; otherwise the AI names it next.
      const sellerName = pipelineCtxRef.current.prestep.name;
      const res = await withTimeout(
        businessApi.catalog.createFromImage({
          imageId: primaryId,
          ...(sellerName ? { name: sellerName } : {}),
        }),
        PROCESSING_TIMEOUTS_MS.draft,
        'Draft'
      );
      if (processingRunRef.current !== runId) return undefined;
      const itemId = res.data?.item?.id;
      if (!res.success || !itemId) {
        throw new Error(res.error || 'Could not create draft');
      }
      createdItemIdRef.current = itemId;
      setCreatedItem({ id: itemId, name: sellerName });
      patchStage('draft', { status: 'done' });
      return itemId;
    } catch (e: unknown) {
      patchStage('draft', {
        status: 'error',
        detail: e instanceof Error ? e.message : 'Draft failed',
      });
      setProcessingError(e instanceof Error ? e.message : 'Draft failed');
      return undefined;
    }
  };

  const stageAssociateExtras = async (
    itemId: string,
    readyIds: string[]
  ) => {
    for (const imageId of readyIds.slice(1)) {
      try {
        await businessApi.images.associateItem(imageId, itemId);
      } catch {
        // non-fatal
      }
    }
  };

  const stageCleanup = async (
    runId: number,
    itemId: string,
    readyIds: string[]
  ) => {
    const { cleanupKinds: kinds, cleanupQueued: alreadyQueued } =
      pipelineCtxRef.current;
    const selections = buildCleanupSelections(readyIds, kinds);
    if (!selections.length) {
      patchStage('cleanup', { status: 'skipped' });
      return;
    }
    if (alreadyQueued) {
      patchStage('cleanup', { status: 'done' });
      return;
    }
    patchStage('cleanup', { status: 'active' });
    try {
      const res = await withTimeout(
        businessApi.aiImageCleanup.request(itemId, { selections }),
        PROCESSING_TIMEOUTS_MS.cleanup,
        'Cleanup'
      );
      if (processingRunRef.current !== runId) return;
      const jobId = res.data?.job?.id ?? null;
      if (jobId) {
        cleanupJobIdRef.current = jobId;
        setCleanupJobId(jobId);
      }
      setCleanupQueued(true);
      patchStage('cleanup', { status: 'done' });
    } catch (e: unknown) {
      patchStage('cleanup', {
        status: 'error',
        detail: e instanceof Error ? e.message : 'Cleanup queue failed',
      });
    }
  };

  /** AI failure or low-confidence name triggers the extra-details fallback prompt. */
  const stageAnalyze = async (
    runId: number,
    readyIds: string[],
    rerun: boolean
  ): Promise<ImageItemSuggestions | null> => {
    const {
      isFoodItem: currentIsFoodItem,
      prestep: seller,
      locationId: currentLocationId,
    } = pipelineCtxRef.current;
    patchStage('analyze', { status: 'active' });
    try {
      const data = await withTimeout(
        fetchSuggestions(readyIds, {
          hint: sellerAutofillHint(seller),
          businessLocationId: currentLocationId || undefined,
        }),
        PROCESSING_TIMEOUTS_MS.analyze,
        'Analyze'
      );
      if (processingRunRef.current !== runId) return null;
      if (data) {
        // A second run (photos changed) or a late answer keeps what the merchant typed.
        applySuggestions(
          data,
          rerun || stepRef.current !== SALE_STEP.building,
          currentIsFoodItem
        );
        trackProductCreateEvent('product_create.ai_suggestions_returned', {
          hasName: !!data.name,
          hasPrice: data.price != null,
        });
        patchStage('analyze', { status: 'done' });
        return data;
      }
      setAiFailed(true);
      trackProductCreateEvent('product_create.ai_failed', {});
      patchStage('analyze', { status: 'error' });
      return null;
    } catch {
      if (processingRunRef.current === runId) setAiFailed(true);
      trackProductCreateEvent('product_create.ai_failed', {});
      patchStage('analyze', { status: 'error' });
      return null;
    }
  };

  const retryProcessing = useCallback(() => {
    const wantCleanup = hasAnyCleanupSelection(
      pipelineCtxRef.current.cleanupKinds
    );
    setNeedsExtraDetails(false);
    setRetryingWithDetails(false);
    setProcessingFailed(false);
    setProcessingTimedOut(false);
    setProcessingComplete(false);
    setProcessingError(null);
    setProcessingStages(initialProcessingStages(wantCleanup));
    const runId = ++processingRunRef.current;
    void runProcessingPipeline(runId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const backToPhotos = useCallback(() => {
    processingRunRef.current += 1;
    setNeedsExtraDetails(false);
    setRetryingWithDetails(false);
    setStep(SALE_STEP.photos);
  }, []);

  const retryWithExtraDetails = useCallback(
    async (input: { name: string; details?: string }) => {
      const cleanName = input.name.trim();
      const cleanDetails = (input.details ?? '').trim();
      if (!cleanName) return;
      const hint = buildAutofillHint(cleanName, cleanDetails);
      const nextPrestep: PrestepEntry = {
        name: cleanName,
        price: pipelineCtxRef.current.prestep.price,
        ...(cleanDetails ? { details: cleanDetails } : {}),
      };
      setPrestep(nextPrestep);
      pipelineCtxRef.current = {
        ...pipelineCtxRef.current,
        prestep: nextPrestep,
      };
      setForm((prev) => ({
        ...prev,
        name: cleanName,
        ...(cleanDetails && !prev.description.trim()
          ? { description: cleanDetails }
          : {}),
      }));
      setRetryingWithDetails(true);
      setAiFailed(false);
      trackProductCreateEvent('product_create.hint_submitted', {
        hasName: true,
        hasDetails: !!cleanDetails,
      });
      const readyIds = pipelineCtxRef.current.imageIds.filter(
        (id): id is string => !!id
      );
      try {
        const data = await withTimeout(
          fetchSuggestions(readyIds, {
            hint,
            businessLocationId:
              pipelineCtxRef.current.locationId || undefined,
          }),
          PROCESSING_TIMEOUTS_MS.analyze,
          'Analyze'
        );
        if (data) {
          applySuggestions(data, false, pipelineCtxRef.current.isFoodItem);
        } else {
          setAiFailed(true);
        }
      } catch {
        setAiFailed(true);
      } finally {
        setRetryingWithDetails(false);
        setNeedsExtraDetails(false);
        if (createdItemIdRef.current) {
          setStep(SALE_STEP.looks);
        }
      }
    },
    [applySuggestions, fetchSuggestions]
  );

  const continueManuallyFromDetails = useCallback(
    (input?: { name?: string; details?: string }) => {
      const cleanName = (input?.name ?? '').trim();
      const cleanDetails = (input?.details ?? '').trim();
      if (cleanName || cleanDetails) {
        if (cleanName) {
          setPrestep({
            name: cleanName,
            price: pipelineCtxRef.current.prestep.price,
            ...(cleanDetails ? { details: cleanDetails } : {}),
          });
        }
        setForm((prev) => ({
          ...prev,
          ...(cleanName ? { name: cleanName } : {}),
          ...(cleanDetails && !prev.description.trim()
            ? { description: cleanDetails }
            : {}),
        }));
      }
      setNeedsExtraDetails(false);
      setRetryingWithDetails(false);
      if (createdItemIdRef.current) {
        setStep(SALE_STEP.looks);
      }
    },
    []
  );

  const applyNameSuggestion = useCallback(() => {
    if (!aiName) return;
    trackProductCreateEvent('product_create.name_suggestion_used', {});
    setForm((prev) => ({ ...prev, name: aiName }));
  }, [aiName]);

  const formRef = useRef(form);
  formRef.current = form;
  const businessIdRef = useRef(businessId);
  businessIdRef.current = businessId;

  const openPhotoDetails = useCallback(() => {
    setEditingPhotoDetails(true);
  }, []);

  const closePhotoDetails = useCallback(() => {
    setEditingPhotoDetails(false);
  }, []);

  const savePhotoDetails = useCallback(
    (input: { name: string; details?: string }) => {
      const previous = pipelineCtxRef.current.prestep;
      const saved = saveSellerPhotoDetails(formRef.current, previous, input);
      if (!saved) return;
      const changed =
        saved.form.name !== formRef.current.name ||
        saved.seller.name !== previous.name ||
        (saved.seller.details ?? '') !== (previous.details ?? '');
      setPrestep(saved.seller);
      pipelineCtxRef.current = {
        ...pipelineCtxRef.current,
        prestep: saved.seller,
      };
      formRef.current = saved.form;
      setForm(saved.form);
      // Analyze again with the new details when the seller continues.
      if (changed) setLastProcessedKey('');
      setEditingPhotoDetails(false);
    },
    []
  );

  const onFormChange = useCallback((values: AiReviewFormValues) => {
    // Remember a location the merchant picks, so the next item starts there.
    if (
      values.locationId &&
      values.locationId !== formRef.current.locationId
    ) {
      void writeLastUsedLocationId(businessIdRef.current, values.locationId);
    }
    setForm(values);
  }, []);

  // Locations load once the card opens (not before), and again when the merchant comes back
  // from adding one.
  const loadLocations = useCallback(async () => {
    setLocationsLoading(true);
    try {
      const [res, lastUsedLocationId] = await Promise.all([
        businessApi.locations.list(),
        readLastUsedLocationId(businessIdRef.current),
      ]);
      const list = res.data?.business_locations ?? [];
      setLocations(list);
      setLocationsLoaded(true);
      // Keep a valid pick; otherwise the only location, the last one used, or the newest.
      setForm((prev) => {
        const preferred = pickDefaultLocationId({
          locations: list,
          currentLocationId: prev.locationId,
          initialLocationId,
          lastUsedLocationId,
        });
        return preferred && preferred !== prev.locationId
          ? { ...prev, locationId: preferred }
          : prev;
      });
    } catch {
      setLocationsLoaded(true);
    } finally {
      setLocationsLoading(false);
    }
  }, [initialLocationId]);

  useEffect(() => {
    if (step !== SALE_STEP.looks || locationsLoaded) return;
    void loadLocations();
  }, [step, locationsLoaded, loadLocations]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      if (stepRef.current === SALE_STEP.looks) void loadLocations();
    });
    return unsubscribe;
  }, [navigation, loadLocations]);

  // Price hint: the store's own similar items the AI already matched (top few only).
  useEffect(() => {
    const ids = duplicateCandidates
      .map((c) => c.itemId)
      .filter((id) => id && id !== createdItemIdRef.current)
      .slice(0, SIMILAR_PRICE_LOOKUPS);
    if (!ids.length) {
      setSimilarPrices([]);
      return;
    }
    let cancelled = false;
    void Promise.all(
      ids.map((id) =>
        businessApi.catalog
          .getItem(id)
          .then((res) => res.data?.item ?? null)
          .catch(() => null)
      )
    ).then((items) => {
      if (cancelled) return;
      setSimilarPrices(
        items
          .filter(
            (it) =>
              it &&
              (!it.currency || it.currency.toUpperCase() === currency)
          )
          .map((it) => Number(it!.price))
      );
    });
    return () => {
      cancelled = true;
    };
  }, [duplicateCandidates, currency]);

  const priceHint = similarPriceHint(similarPrices);

  const applySuggestedPrice = useCallback(() => {
    if (!priceHint) return;
    trackProductCreateEvent('product_create.price_hint_used', {
      count: priceHint.count,
    });
    setForm((prev) => ({ ...prev, price: String(priceHint.suggested) }));
  }, [priceHint]);

  const persistFormToServer = useCallback(
    async (values: AiReviewFormValues) => {
      const itemId = createdItemIdRef.current;
      if (!itemId) return;
      await businessApi.catalog.updateItem(
        itemId,
        saleItemUpdatePayload(values, currency, isFoodItem)
      );
    },
    [currency, isFoodItem]
  );

  const problemMessage = useCallback(
    (problem: LooksRightProblem): string => {
      switch (problem) {
        case 'name':
          return t(
            'business.addItem.looks.nameRequired',
            'Add a name for your product.'
          );
        case 'price':
          return t('business.addItem.looks.priceRequired', 'Add a price.');
        case 'location':
          return t(
            'business.addItem.looks.locationRequired',
            'Choose where this item is sold.'
          );
        case 'shippingPrice':
          return t(
            'business.items.fulfillment.shippingPriceRequired',
            'Enter a shipping price. Use 0 for free shipping.'
          );
        case 'deposit':
          return t(
            'business.addItem.looks.depositInvalid',
            'Set a deposit between 1 and 25 percent, or turn it off.'
          );
      }
    },
    [t]
  );

  const finishRun = () => {
    suppressPersistRef.current = true;
    setStep(SALE_STEP.done);
    setForm(EMPTY_FORM);
    setIsFoodItem(false);
    setPrestep(EMPTY_PRESTEP);
    setAiName(null);
    setConfidence(null);
    setListingQuality(null);
    setDuplicateCandidates([]);
    setCategoryAlternates([]);
    setSimilarPrices([]);
    setAiFilled(false);
    setAiFailed(false);
    resetSuggestions();
  };

  const publish = useCallback(async () => {
    if (replacingPhotoRef.current) return;
    const itemId = createdItemIdRef.current;
    if (!itemId) {
      setSnackbar(
        t(
          'business.onboarding.firstSale.review.createFailed',
          'Could not create product draft'
        )
      );
      return;
    }
    const problem = looksRightProblem({
      name: form.name,
      price: form.price,
      locationId: form.locationId,
      shippingOk: isShippingPriceValid(form.shippingEnabled, form.shippingPrice),
      depositOk:
        isFoodItem ||
        isDepositValid(form.initialDepositEnabled, form.initialDepositPercent),
    });
    if (problem) {
      setSnackbar(problemMessage(problem));
      return;
    }
    const price = Number.parseFloat(form.price.replace(',', '.'));
    setBusy(true);
    try {
      await persistFormToServer({ ...form, price: String(price) });
      const qty = Math.max(0, Number.parseInt(form.quantity, 10) || 0);
      const res = await businessApi.catalog.quickPublish(itemId, {
        locationId: form.locationId,
        quantity: qty,
        sellingPrice: price,
      });
      if (!res.success) throw new Error(res.error || 'Failed to publish');
      setLocationName(locations.find((l) => l.id === form.locationId)?.name);
      void writeLastUsedLocationId(businessId, form.locationId);
      setSavedAsDraft(false);
      const pricingMode = resolveLocationPricingMode(locations, form.locationId);
      const buyerPrice =
        computePriceEntryBreakdown(price, commissionRate, currency, pricingMode)
          ?.buyerPrice ?? price;
      setCreatedItem({
        id: itemId,
        name: form.name.trim(),
        price,
        buyerPrice,
        currency,
        locationId: form.locationId,
        isCookedFood: isFoodItem || isFoodCategoryName(form.categoryName),
        moderationStatus: res.data?.item?.moderation_status ?? null,
      });
      const wasAiFilled = aiFilled;
      finishRun();
      await clearListingWizardDraft('sale');
      trackProductCreateEvent('product_create.published', {
        msFromFirstPhoto: Date.now() - flowStartedAt,
        photoCount: assets.length,
        qualityScore: listingQuality?.score,
        aiFilled: wasAiFilled,
      });
    } catch (e: unknown) {
      suppressPersistRef.current = false;
      setSnackbar(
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    aiFilled,
    assets.length,
    currency,
    flowStartedAt,
    form,
    isFoodItem,
    listingQuality?.score,
    locations,
    persistFormToServer,
    problemMessage,
    t,
  ]);

  const saveForLater = useCallback(async () => {
    if (replacingPhotoRef.current) return;
    if (!isShippingPriceValid(form.shippingEnabled, form.shippingPrice)) {
      setSnackbar(problemMessage('shippingPrice'));
      return;
    }
    setBusy(true);
    try {
      const itemId = createdItemIdRef.current;
      if (!itemId) {
        throw new Error(
          t(
            'business.onboarding.firstSale.review.createFailed',
            'Could not create product draft'
          )
        );
      }
      await persistFormToServer(form);
      const price = Number.parseFloat(form.price.replace(',', '.'));
      setLocationName(locations.find((l) => l.id === form.locationId)?.name);
      const validPrice = !Number.isNaN(price) && price > 0 ? price : undefined;
      const pricingMode = resolveLocationPricingMode(locations, form.locationId);
      const buyerPrice =
        validPrice != null
          ? (computePriceEntryBreakdown(
              validPrice,
              commissionRate,
              currency,
              pricingMode
            )?.buyerPrice ?? validPrice)
          : undefined;
      // Keep the local draft resumable so Home shows "Finish your item · Resume"
      // consistently whether the seller tapped "Finish later" or left mid-flow.
      const resumableDraft = buildListingWizardDraft({
        kind: 'sale',
        step: SALE_STEP.looks,
        imageIds,
        createdItemId: itemId,
        savedAsDraft: false,
        assetUris: assets.map((a) => a.uri).filter(Boolean),
        cleanupKinds: Object.fromEntries(
          Object.entries(cleanupKinds).map(([k, v]) => [k, v])
        ),
        form: {
          name: form.name,
          description: form.description,
          categoryName: form.categoryName,
          subCategoryName: form.subCategoryName,
          brandName: form.brandName,
          price: form.price,
          isFoodItem,
          quantity: form.quantity,
          locationId: form.locationId,
          isUsed: form.isUsed,
          payAtPickupEnabled: form.payAtPickupEnabled,
          shippingEnabled: form.shippingEnabled,
          shippingPrice: form.shippingPrice,
          sellerName: prestep.name || undefined,
          sellerPrice: prestep.price || undefined,
          sellerDetails: prestep.details || undefined,
        },
      });
      setCreatedItem({
        id: itemId,
        name:
          form.name.trim() ||
          t('business.addItem.untitled', 'Untitled product'),
        price: validPrice,
        buyerPrice,
        currency,
      });
      setSavedAsDraft(true);
      finishRun();
      if (resumableDraft) {
        await writeListingWizardDraft(resumableDraft);
      }
      trackProductCreateEvent('product_create.saved_for_later', {
        step: SALE_STEP.looks,
      });
    } catch (e: unknown) {
      suppressPersistRef.current = false;
      setSnackbar(e instanceof Error ? e.message : 'Could not save draft');
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency, form, locations, persistFormToServer, problemMessage, t]);

  const goBack = useCallback(() => {
    if (step === SALE_STEP.photos && editingPhotoDetails) {
      setEditingPhotoDetails(false);
      return;
    }
    if (step === SALE_STEP.done) {
      navigation.goBack();
      return;
    }
    if (step === SALE_STEP.looks || step === SALE_STEP.building) {
      backToPhotos();
      return;
    }
    if (assets.length === 0) {
      void clearListingWizardDraft('sale');
      navigation.goBack();
      return;
    }
    Alert.alert(
      t('business.onboarding.firstSale.exitTitle', 'Leave?'),
      t(
        'business.onboarding.firstSale.exitBodyWithDraft',
        'Your photos are saved as a draft. Leave anyway?'
      ),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('business.onboarding.firstSale.exitLeave', 'Leave'),
          style: 'destructive',
          onPress: () => navigation.goBack(),
        },
      ]
    );
  }, [assets.length, backToPhotos, editingPhotoDetails, navigation, step, t]);

  const clearWizardState = useCallback(() => {
    processingRunRef.current += 1;
    suppressPersistRef.current = true;
    setStep(SALE_STEP.photos);
    setAssets([]);
    setImageIds([]);
    setCreatedItem(null);
    setLocationName(undefined);
    setSavedAsDraft(false);
    setBusy(false);
    setSnackbar(null);
    setIsFoodItem(false);
    setNeedsExtraDetails(false);
    setRetryingWithDetails(false);
    setEditingPhotoDetails(false);
    setPrestep(EMPTY_PRESTEP);
    setAiName(null);
    setForm(EMPTY_FORM);
    setConfidence(null);
    setListingQuality(null);
    setDuplicateCandidates([]);
    setCategoryAlternates([]);
    setSimilarPrices([]);
    setAiFilled(false);
    setAiFailed(false);
    setFlowStartedAt(Date.now());
    setCleanupKinds({});
    setProcessingStages(initialProcessingStages(false));
    setProcessingComplete(false);
    setProcessingFailed(false);
    setProcessingTimedOut(false);
    setProcessingError(null);
    setLastProcessedKey('');
    setCleanupQueued(false);
    setCleanupJobId(null);
    cleanupJobIdRef.current = null;
    setEnhancedPreviewUrl(null);
    createdItemIdRef.current = undefined;
    uploadedByUriRef.current.clear();
    resetSuggestions();
    void clearListingWizardDraft('sale');
    // Allow drafts again once the merchant starts a new run.
    queueMicrotask(() => {
      suppressPersistRef.current = false;
    });
  }, [resetSuggestions]);

  const resetWizard = useCallback(() => {
    clearWizardState();
    trackProductCreateEvent('product_create.add_another_tapped');
  }, [clearWizardState]);

  // On blur after success, flag a reset; apply it in useLayoutEffect before the next paint.
  const [screenFocused, setScreenFocused] = useState(true);
  useEffect(() => {
    const unsubFocus = navigation.addListener('focus', () => setScreenFocused(true));
    const unsubBlur = navigation.addListener('blur', () => {
      setScreenFocused(false);
      if (stepRef.current === SALE_STEP.done) {
        resetOnNextFocusRef.current = true;
      }
    });
    return () => {
      unsubFocus();
      unsubBlur();
    };
  }, [navigation]);

  useLayoutEffect(() => {
    if (!screenFocused || !resetOnNextFocusRef.current) return;
    resetOnNextFocusRef.current = false;
    clearWizardState();
  }, [screenFocused, clearWizardState]);

  const retryAi = useCallback(() => {
    const readyIds = imageIds.filter((id): id is string => !!id);
    setAiFailed(false);
    void fetchSuggestions(readyIds, {
      hint: sellerAutofillHint(prestep),
      isFoodItem: isFoodItem ? true : undefined,
      businessLocationId: form.locationId || initialLocationId || undefined,
    }).then((data) => {
      if (data) applySuggestions(data, true, isFoodItem);
      else setAiFailed(true);
    });
  }, [
    applySuggestions,
    fetchSuggestions,
    imageIds,
    isFoodItem,
    prestep,
    form.locationId,
    initialLocationId,
  ]);

  // Cleaned photos only replace the hero after the business reviews them.

  const draftItemId = createdItem?.id ?? createdItemIdRef.current;
  const cleanupImageIds = useMemo(
    () => buildCleanupSelections(imageIds, cleanupKinds).map((c) => c.imageId),
    [cleanupKinds, imageIds]
  );
  const draftPhotoUris = useMemo(() => {
    const uris: Record<string, string> = {};
    imageIds.forEach((id, i) => {
      if (id && assets[i]?.uri) uris[id] = assets[i].uri;
    });
    return uris;
  }, [assets, imageIds]);
  const draftSuggestions = useDraftSuggestions({
    itemId: draftItemId,
    navigation,
    initialCleanupImageIds: cleanupImageIds,
    photoUris: draftPhotoUris,
    enabled: step === SALE_STEP.looks && Boolean(draftItemId),
    refreshKey: lastProcessedKey,
    onAppliedField: (field, value) => {
      setForm((prev) =>
        field === 'title' ? { ...prev, name: value } : { ...prev, description: value }
      );
    },
    onAcceptedCleanedPhoto: (photo) => {
      if (photo.cleanedImageUrl) {
        setEnhancedPreviewUrl(photo.cleanedImageUrl);
      }
    },
  });

  const [keptPhotoIds, setKeptPhotoIds] = useState<string[]>([]);
  const [replacingPhotoId, setReplacingPhotoId] = useState<string | null>(null);
  const keepPhoto = useCallback(
    (imageId: string) => setKeptPhotoIds((prev) => [...prev, imageId]),
    []
  );
  const refreshDraftSuggestions = draftSuggestions.refresh;

  const replacePhoto = async (warning: Pick<PhotoQualityWarning, 'imageId' | 'isMain'>, source: 'camera' | 'gallery') => {
    const itemId = createdItemIdRef.current;
    const bid = pipelineCtxRef.current.businessId;
    if (!itemId || !bid || replacingPhotoRef.current) return;
    replacingPhotoRef.current = true;
    try {
      const camera = source === 'camera';
      const { status } = camera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        setSnackbar(
          camera
            ? t('business.onboarding.firstSale.upload.cameraPermissionDenied', 'Camera permission is required')
            : t('business.onboarding.firstSale.upload.photoPermissionDenied', 'Photo library permission is required')
        );
        return;
      }
      const options = { ...IMAGE_LIBRARY_PICKER_OPTIONS, allowsMultipleSelection: false, base64: false };
      const picked = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (picked.canceled || !picked.assets.length) return;
      const asset = filterSupportedImageAssets(picked.assets).supported[0];
      if (!asset) {
        setSnackbar(t('photoQuality.unsupported', 'This file type isn’t supported. Please use a JPEG, PNG or WebP photo.'));
        return;
      }
      setReplacingPhotoId(warning.imageId);
      const newId = await uploadSingleBusinessImage(asset, bid);
      const ok = async (call: Promise<{ success: boolean }>) => {
        if ((await call)?.success === false) throw new Error('swap failed');
      };
      const index = pipelineCtxRef.current.imageIds.indexOf(warning.imageId);
      await swapDraftPhoto(
        {
          associate: (id, item) => ok(businessApi.images.associateItem(id, item)),
          setAsMain: (id) => ok(businessApi.images.setAsMain(id)),
          disassociate: (id) => ok(businessApi.images.disassociateItem(id)),
        },
        itemId,
        warning.imageId,
        newId,
        warning.isMain || index === 0
      );
      if (createdItemIdRef.current !== itemId) return;
      if (index >= 0) {
        const { assets: prevAssets, imageIds: prevIds } = pipelineCtxRef.current;
        if (prevAssets[index]) uploadedByUriRef.current.delete(prevAssets[index].uri);
        uploadedByUriRef.current.set(asset.uri, newId);
        const nextAssets = prevAssets.map((a, i) => (i === index ? asset : a));
        const nextIds = prevIds.map((id, i) => (i === index ? newId : id));
        pipelineCtxRef.current = { ...pipelineCtxRef.current, assets: nextAssets, imageIds: nextIds };
        setAssets(nextAssets);
        setImageIds(nextIds);
        setCleanupKinds((prev) => ({ ...prev, [index]: null }));
        if (index === 0) setEnhancedPreviewUrl(null);
      }
      keepPhoto(warning.imageId);
      // The new photo is checked by the server now and reviewed by moderation on publish.
      await refreshDraftSuggestions();
    } catch {
      setSnackbar(t('photoQuality.replaceFailed', 'Couldn’t replace this photo. Please try again.'));
    } finally {
      replacingPhotoRef.current = false;
      setReplacingPhotoId(null);
    }
  };

  const retakePhoto = (warning: PhotoQualityWarning) => {
    Alert.alert(t('photoQuality.retake', 'Retake'), undefined, [
      { text: t('photoQuality.takePhoto', 'Take a photo'), onPress: () => void replacePhoto(warning, 'camera') },
      { text: t('photoQuality.chooseFromLibrary', 'Choose from library'), onPress: () => void replacePhoto(warning, 'gallery') },
      { text: t('common.cancel', 'Cancel'), style: 'cancel' },
    ]);
  };

  const previewImageUri = enhancedPreviewUrl || assets[0]?.uri || null;
  const previewIsEnhanced = !!enhancedPreviewUrl;

  const onAddStockToDuplicate = useCallback(
    (itemId: string) => {
      trackProductCreateEvent('product_create.duplicate_add_stock_chosen', {
        itemId,
      });
      navigation.replace('BusinessItemDetail', { itemId });
    },
    [navigation]
  );

  const openReelForItem = useCallback(() => {
    const itemId = createdItemIdRef.current ?? createdItem?.id;
    if (!itemId) return;
    trackProductCreateEvent('product_create.reel_tapped', { itemId });
    navigation.navigate('BusinessAddReel', {
      subjectType: 'item',
      subjectId: itemId,
    });
  }, [createdItem?.id, navigation]);

  const nameSuggestion = aiNameSuggestion({
    sellerName: prestep.name,
    currentName: form.name,
    aiName,
  });
  const sellerKept = keptPill({
    prestep,
    currentName: form.name,
    currentPrice: form.price,
  });
  const sellerPriceKept = isPriceKept(prestep, form.price);

  const canContinuePhotos =
    !profileLoading && !!businessId && assets.length >= minPhotos && !busy;
  const uploadedCount = imageIds.filter(Boolean).length;

  return {
    step,
    stepCount: SALE_STEP_COUNT,
    assets,
    imageIds: imageIds.filter((id): id is string => !!id),
    uploadedCount,
    createdItem,
    businessName,
    locationName,
    savedAsDraft,
    busy,
    snackbar,
    businessId,
    profileLoading,
    canContinuePhotos,
    minPhotos,
    isFoodItem,
    needsExtraDetails,
    retryingWithDetails,
    retryWithExtraDetails,
    continueManuallyFromDetails,
    editingPhotoDetails,
    openPhotoDetails,
    closePhotoDetails,
    savePhotoDetails,
    sellerDetails: prestep,
    nameSuggestion,
    applyNameSuggestion,
    sellerKept,
    sellerPriceKept,
    aiLoading,
    aiFilled,
    aiFailed,
    aiTokens,
    cleanupKinds,
    setCleanupKindAt,
    buyTokens: () => navigation.navigate('BusinessAiTokens'),
    form,
    confidence,
    listingQuality,
    duplicateCandidates,
    categoryAlternates,
    priceHint,
    applySuggestedPrice,
    locations,
    locationsLoading,
    currency,
    previewImageUri,
    previewIsEnhanced,
    draftSuggestions,
    photoQuality: { keptIds: keptPhotoIds, replacingId: replacingPhotoId, onRetake: retakePhoto, onKeep: keepPhoto },
    processingStages,
    processingComplete,
    processingFailed,
    processingTimedOut,
    processingError,
    pickImages,
    takePhoto,
    removeAssetAt,
    setMainAt,
    startProcessing,
    retryProcessing,
    backToPhotos,
    onFormChange,
    publish,
    saveForLater,
    goBack,
    dismissSnackbar: () => setSnackbar(null),
    setSnackbarMessage: (message: string) => setSnackbar(message),
    resetWizard,
    retryAi,
    onAddStockToDuplicate,
    openReelForItem,
    navigation,
  };
}

function depositFields(
  values: AiReviewFormValues
): Pick<UpdateBusinessItemPayload, 'initial_deposit_enabled' | 'initial_deposit_percent'> {
  if (!values.initialDepositEnabled) {
    return { initial_deposit_enabled: false, initial_deposit_percent: null };
  }
  const percent = Number.parseInt(values.initialDepositPercent, 10);
  return { initial_deposit_enabled: true, initial_deposit_percent: percent };
}

function saleItemUpdatePayload(
  values: AiReviewFormValues,
  currency: string,
  isFoodItem = false
): UpdateBusinessItemPayload {
  const price = Number.parseFloat(values.price);
  const shippingPrice = parseShippingPrice(values.shippingPrice);
  const treatAsCookedFood =
    isFoodItem || isFoodCategoryName(values.categoryName);
  return {
    name: values.name.trim() || undefined,
    description: values.description.trim() || undefined,
    price: !Number.isNaN(price) && price > 0 ? price : undefined,
    categoryName: treatAsCookedFood
      ? FOOD_CATEGORY_NAME
      : values.categoryName.trim() || undefined,
    subCategoryName: treatAsCookedFood
      ? values.subCategoryName.trim() || FOOD_SUB_CATEGORY_NAME
      : values.subCategoryName.trim() || undefined,
    brandName: values.brandName.trim() || undefined,
    is_used: values.isUsed,
    ...(treatAsCookedFood
      ? {
          is_cooked_food: true,
          initial_deposit_enabled: false,
          initial_deposit_percent: null,
        }
      : depositFields(values)),
    pay_at_pickup_enabled: values.payAtPickupEnabled,
    shipping_enabled: values.shippingEnabled,
    ...(values.shippingEnabled && shippingPrice != null
      ? { shipping_price: shippingPrice, shipping_currency: currency }
      : {}),
  };
}

