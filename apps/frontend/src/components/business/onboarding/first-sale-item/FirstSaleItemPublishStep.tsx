import { maybePromptRestaurantAfterCookedFoodAdd } from '../../../../utils/restaurantPrompt';
import useGraphQLClient from '../../../../hooks/useGraphQLClient';
import { useBusinessCatalogScope } from '../../../../hooks/useBusinessCatalogScope';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { ContentCopy as DuplicateIcon } from '@mui/icons-material';
import type { ImageItemSuggestions } from '../../../../hooks/useImageItemSuggestions';
import { useSupportedCountries } from '../../../../hooks/useSupportedCountries';
import { resolveCurrencyForCountry } from '../../../../utils/resolveCurrencyForCountry';
import { BuyerPriceHint } from '../../BuyerPriceHint';
import ItemCategoryNamePickers from '../../ItemCategoryNamePickers';
import { ProductTitleField } from '../../../common/ProductTitleField';
import { isProductTitleBlocked } from '../../../../utils/items/productTitle';
import { deriveDraftSuggestionItems } from '../../../../utils/draftSuggestions';
import {
  priceBreakdownForMode,
  normalizeCommissionPricingMode,
  COMMISSION_PRICING_MODE_INCLUDED,
} from '../../../../utils/buyerPrice';
import { useSellerCommissionRate } from '../../../../hooks/useSellerCommissionRate';
import { useSnackbar } from 'notistack';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../../../contexts/UserProfileContext';
import { useApiClient } from '../../../../hooks/useApiClient';
import { useBusinessImages } from '../../../../hooks/useBusinessImages';
import { useBusinessLocations } from '../../../../hooks/useBusinessLocations';
import { useDraftSuggestions } from '../../../../hooks/useDraftSuggestions';
import { useItems } from '../../../../hooks/useItems';
import { isPublishApproved } from '../../../../utils/draftSuggestions';
import FirstSaleItemDraftSuggestionsCard from './FirstSaleItemDraftSuggestionsCard';
import PhotoQualityWarningCard from './PhotoQualityWarningCard';
import { useAws } from '../../../../hooks/useAws';
import { isSupportedImageFile } from '../../../../constants/supportedImageFormats';
import { swapDraftPhoto, type PhotoQualityWarning } from '../../../../utils/photoQuality';
import { presignUploadLibraryImage } from '../onboardingPresignedUpload';
import { FOOD_CATEGORY_NAME, isFoodCategoryName } from '../../../../constants/food';
import { cookedDishSubcategory } from '../../../../utils/restaurantMenuSections';
import { trackProductCreateEvent } from '../../../../utils/productCreateAnalytics';
import type { CreatedSaleItemSummary } from './FirstSaleItemCreateStep';
import type { ReviewFormValues } from './FirstSaleItemReviewStep';
import { pickDefaultLocationId } from '../../../../utils/addItemLocationDefault';
import {
  readLastUsedLocationId,
  writeLastUsedLocationId,
} from '../../../../utils/addItemLastLocationStorage';

function depositPatch(enabled: boolean, percentText: string): Record<string, unknown> {
  if (!enabled) {
    return { initial_deposit_enabled: false, initial_deposit_percent: null };
  }
  const percent = Number.parseInt(percentText, 10);
  return { initial_deposit_enabled: true, initial_deposit_percent: percent };
}

export interface FirstSaleItemPublishStepProps {
  itemId: string;
  imageIds: string[];
  imagePreviewUrls?: string[];
  form: ReviewFormValues;
  onFormChange?: (next: ReviewFormValues) => void;
  onPhotoReplaced?: (oldId: string, newId: string, file: File) => void;
  merchantHint: string;
  /** Merchant toggled "This is a cooked food item" on the description step. */
  isFoodItem?: boolean;
  suggestions?: ImageItemSuggestions | null;
  initialDepositEnabled?: boolean;
  initialDepositPercent?: string;
  qualityScore?: number;
  initialLocationId?: string;
  onComplete: (
    summary: CreatedSaleItemSummary,
    savedAsDraft: boolean,
    locationName?: string
  ) => void;
}

const FirstSaleItemPublishStep: React.FC<FirstSaleItemPublishStepProps> = ({
  itemId,
  imageIds,
  imagePreviewUrls = [],
  form,
  onFormChange,
  onPhotoReplaced,
  merchantHint,
  isFoodItem = false,
  suggestions = null,
  initialDepositEnabled = false,
  initialDepositPercent = '',
  qualityScore,
  initialLocationId,
  onComplete,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const isNarrow = useMediaQuery(theme.breakpoints.down('sm'));
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const { profile } = useUserProfileContext();
  const apiClient = useApiClient();
  const { updateItem, quickPublishItem } = useItems(profile?.business?.id, {
    skipInitialItemsFetch: true,
  });
  const { associateImageToItem, bulkCreateImages } = useBusinessImages();
  const { generateImageUploadUrl } = useAws();
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [replacedIds, setReplacedIds] = useState<Record<string, string>>({});
  const {
    locations,
    primaryAddressCountry,
    loading: locationsLoading,
    fetchLocations,
  } = useBusinessLocations(profile?.business?.id);

  const [currentForm, setCurrentForm] = useState<ReviewFormValues>(form);
  const [quantity, setQuantity] = useState('1');
  const [locationId, setLocationId] = useState(initialLocationId ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCurrentForm(form);
  }, [form]);

  const draftSuggestions = useDraftSuggestions({
    itemId,
    businessId: profile?.business?.id,
    onAppliedField: (field, value) => {
      setCurrentForm((prev) => {
        const next =
          field === 'title'
            ? { ...prev, name: value }
            : { ...prev, description: value };
        onFormChange?.(next);
        return next;
      });
    },
  });

  useEffect(() => {
    if (profile?.business?.id) void fetchLocations();
  }, [fetchLocations, profile?.business?.id]);

  const businessId = profile?.business?.id;
  useEffect(() => {
    if (!locations?.length) return;
    const lastUsedLocationId = readLastUsedLocationId(businessId);
    // Keep a valid pick; otherwise the only location, the last one used, or the newest.
    setLocationId((prev) =>
      pickDefaultLocationId({
        locations,
        currentLocationId: prev,
        initialLocationId,
        lastUsedLocationId,
      })
    );
  }, [businessId, initialLocationId, locations]);

  const selectedLocation = useMemo(
    () => locations?.find((l) => l.id === locationId),
    [locationId, locations]
  );
  const commissionRate = useSellerCommissionRate();
  // Reuse the locations response already loaded for this step to lock the currency.
  const { countries } = useSupportedCountries();
  const currency = resolveCurrencyForCountry(primaryAddressCountry, countries);
  const pricingMode = normalizeCommissionPricingMode(
    selectedLocation?.commission_pricing_mode
  );
  const inlineSuggestions = useMemo(
    () =>
      deriveDraftSuggestionItems(draftSuggestions.view, {
        title: currentForm.name,
        description: currentForm.description,
      }),
    [draftSuggestions.view, currentForm.name, currentForm.description]
  );
  const draftBusy = Boolean(draftSuggestions.busyKey);
  const patchForm = (patch: Partial<ReviewFormValues>) => {
    setCurrentForm((prev) => {
      const next = { ...prev, ...patch };
      onFormChange?.(next);
      return next;
    });
  };

  const { client: gqlClient } = useGraphQLClient();
  const { isViewingOtherBusiness } = useBusinessCatalogScope();
  const priceNum = Number.parseFloat(currentForm.price);
  const canPublish =
    !!currentForm.name.trim() &&
    !isProductTitleBlocked(currentForm.name) &&
    !Number.isNaN(priceNum) &&
    priceNum > 0 &&
    (!suggestions?.isSizeRequired || !!currentForm.dimensions.trim()) &&
    !!locationId &&
    !busy &&
    !replacingId;

  const replacePhoto = async (
    warning: Pick<PhotoQualityWarning, 'imageId' | 'isMain'>,
    file: File
  ) => {
    if (!businessId || replacingId) return;
    const failed = t('photoQuality.replaceFailed', 'Couldn’t replace this photo. Please try again.');
    if (!isSupportedImageFile(file)) {
      enqueueSnackbar(
        t('photoQuality.unsupported', 'This file type isn’t supported. Please use a JPEG, PNG or WebP photo.'),
        { variant: 'error' }
      );
      return;
    }
    setReplacingId(warning.imageId);
    try {
      const payload = await presignUploadLibraryImage(
        file,
        process.env.REACT_APP_S3_BUCKET_NAME || 'rendasua-uploads',
        `businesses/${businessId}/images`,
        generateImageUploadUrl,
        failed
      );
      const newId = (await bulkCreateImages({ images: [payload] }, { skipRefetch: true }))[0]?.id;
      if (!newId) throw new Error(failed);
      await swapDraftPhoto(
        {
          associate: (id, item) => associateImageToItem(id, item, { skipRefetch: true }),
          setAsMain: (id) => apiClient.post(`/business-images/${id}/set-as-main`),
          disassociate: (id) => apiClient.post(`/business-images/${id}/disassociate-item`),
        },
        itemId,
        warning.imageId,
        newId,
        warning.isMain
      );
      setReplacedIds((prev) => ({ ...prev, [warning.imageId]: newId }));
      onPhotoReplaced?.(warning.imageId, newId, file);
      // The new photo is checked by the server now and reviewed by moderation on publish.
      await draftSuggestions.refresh();
    } catch {
      enqueueSnackbar(failed, { variant: 'error' });
    } finally {
      setReplacingId(null);
    }
  };
  const currentImageIds = imageIds.map((id) => {
    let next = id;
    while (replacedIds[next]) next = replacedIds[next];
    return next;
  });

  const persistAndFinish = async (asDraft: boolean) => {
    if (!canPublish && !asDraft) return;
    if (asDraft && !currentForm.name.trim()) return;
    if (replacingId) return;
    setBusy(true);
    try {
      const treatAsCookedFood =
        isFoodItem || isFoodCategoryName(currentForm.categoryName);
      const patch: Record<string, unknown> = {
        name: currentForm.name.trim(),
        price: priceNum > 0 ? priceNum : undefined,
        currency,
        categoryName: treatAsCookedFood
          ? FOOD_CATEGORY_NAME
          : currentForm.categoryName.trim() || undefined,
        subCategoryName: treatAsCookedFood
          ? cookedDishSubcategory(currentForm.subCategoryName)
          : currentForm.subCategoryName.trim() || undefined,
        brandName: currentForm.brandName.trim() || undefined,
        is_used: currentForm.isUsed,
        dimensions: currentForm.dimensions.trim() || undefined,
        ...(treatAsCookedFood
          ? {
              is_cooked_food: true,
              initial_deposit_enabled: false,
              initial_deposit_percent: null,
            }
          : depositPatch(initialDepositEnabled, initialDepositPercent)),
      };
      const prepMinutes = Number.parseInt(currentForm.preparationMinutes ?? '', 10);
      if (Number.isFinite(prepMinutes) && prepMinutes >= 0) {
        patch.preparation_minutes = prepMinutes;
      }
      if (currentForm.description.trim()) {
        patch.description = currentForm.description.trim();
      }
      await updateItem(itemId, patch as any);

      for (const extra of currentImageIds.slice(1)) {
        try {
          await associateImageToItem(extra, itemId, { skipRefetch: true });
        } catch {
          // non-fatal — may already be linked
        }
      }

      const validPrice = priceNum > 0 ? priceNum : undefined;
      const buyerPrice =
        validPrice != null
          ? (priceBreakdownForMode(
              validPrice,
              commissionRate,
              currency,
              pricingMode
            )?.buyerPrice ??
                (pricingMode === COMMISSION_PRICING_MODE_INCLUDED
                  ? validPrice
                  : undefined))
          : undefined;
      const summary: CreatedSaleItemSummary = {
        id: itemId,
        name: currentForm.name.trim(),
        price: validPrice,
        buyerPrice,
        currency,
      };

      if (asDraft) {
        onComplete(summary, true, selectedLocation?.name);
        return;
      }

      const quickPublishResult = await quickPublishItem(itemId, {
        locationId,
        quantity: Math.max(0, Number.parseInt(quantity, 10) || 0),
        sellingPrice: priceNum,
      });
      const moderationStatus = quickPublishResult?.item?.moderation_status ?? null;
      writeLastUsedLocationId(businessId, locationId);
      summary.moderationStatus = moderationStatus;
      enqueueSnackbar(
        isPublishApproved(moderationStatus)
          ? t(
              'business.onboarding.firstSale.review.publishedLive',
              'Product is live now'
            )
          : t(
              'business.onboarding.firstSale.review.submitted',
              'Product submitted for approval'
            ),
        { variant: 'success' }
      );
      trackProductCreateEvent(apiClient, 'product_create.published', {
        photoCount: imageIds.length,
        hintUsed: !!merchantHint.trim(),
        qualityScore,
      });
      if (treatAsCookedFood) {
        // Owner-only, once per location: offer to mark it as a restaurant after a cooked dish is added.
        void maybePromptRestaurantAfterCookedFoodAdd({
          client: gqlClient,
          locationId,
          locationName: selectedLocation?.name,
          item: { is_cooked_food: true },
          isOwner: !isViewingOtherBusiness,
        });
      }
      onComplete(summary, false, selectedLocation?.name);
    } catch (e: any) {
      enqueueSnackbar(
        e?.message ||
          t(
            'business.onboarding.firstSale.review.publishFailed',
            'Could not publish product'
          ),
        { variant: 'error' }
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography variant="h6" fontWeight={600}>
          {t('business.onboarding.firstSale.steps.checkAndPublish', 'Check and publish')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t(
            'business.onboarding.firstSale.review.body',
            'We filled this in from your photo. Change anything that’s off.'
          )}
        </Typography>
      </Box>

      {imagePreviewUrls.length > 0 ? (
        <Stack direction="row" spacing={1.5} sx={{ overflowX: 'auto', pb: 0.5 }}>
          {imagePreviewUrls.map((url, idx) => (
            <Box
              key={`preview-${idx}`}
              component="img"
              src={url}
              alt={currentForm.name || t('business.onboarding.firstSale.steps.upload', 'Photos')}
              sx={{
                width: 84,
                height: 84,
                borderRadius: 1.5,
                objectFit: 'cover',
                border: idx === 0 ? 2 : 1,
                borderColor: idx === 0 ? 'primary.main' : 'divider',
                flexShrink: 0,
              }}
            />
          ))}
        </Stack>
      ) : null}

      {suggestions?.duplicateCandidates?.[0] ? (
        <Alert
          severity="info"
          icon={<DuplicateIcon fontSize="small" />}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                const duplicate = suggestions.duplicateCandidates?.[0];
                if (duplicate) navigate('/business/items/' + duplicate.itemId);
              }}
            >
              {t('business.onboarding.firstSale.review.addStockInstead', 'Add stock instead')}
            </Button>
          }
        >
          {t(
            'business.onboarding.firstSale.review.duplicateBody',
            '"{{name}}" may already be in your store.',
            { name: suggestions.duplicateCandidates[0].name }
          )}
        </Alert>
      ) : null}

      <PhotoQualityWarningCard
        view={draftSuggestions.view}
        replacingId={replacingId}
        disabled={busy}
        onReplace={(warning, file) => void replacePhoto(warning, file)}
      />

      <FirstSaleItemDraftSuggestionsCard
        draftSuggestions={draftSuggestions}
        currentTitle={currentForm.name}
        currentDescription={currentForm.description}
        hideReplaceActions
        hideFieldSuggestions
        onReplacePhoto={(photo, file) => void replacePhoto(photo, file)}
        replacingPhotoId={replacingId}
        disabled={busy}
      />

      <Box>
        <ProductTitleField
          label={t('business.onboarding.firstSale.create.name', 'Product name')}
          value={currentForm.name}
          onChange={(name) => patchForm({ name })}
          required
          fullWidth
          InputProps={{
            endAdornment:
              suggestions?.confidence?.name === 'low' ? (
                <Chip
                  size="small"
                  color="warning"
                  label={t('business.onboarding.firstSale.review.confirm', 'Confirm')}
                />
              ) : null,
          }}
        />
        {inlineSuggestions.pendingTitle ? (
          <Paper
            variant="outlined"
            data-testid="inline-title-suggestion"
            sx={{ mt: 1, p: 1.25, borderRadius: 1.5, bgcolor: 'action.hover' }}
          >
            <Typography variant="caption" color="text.secondary" display="block">
              {t('business.onboarding.firstSale.draftSuggestions.proposedTitle', 'Suggested title')}
            </Typography>
            <Typography variant="body2" fontWeight={500} sx={{ mt: 0.25 }}>
              {inlineSuggestions.pendingTitle}
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
              <Chip
                data-testid="inline-title-suggestion-apply"
                label={t('business.onboarding.firstSale.draftSuggestions.apply', 'Apply')}
                color="primary"
                size="small"
                disabled={busy || draftBusy}
                onClick={() => void draftSuggestions.applyField('title')}
              />
              <Button
                data-testid="inline-title-suggestion-dismiss"
                size="small"
                color="inherit"
                disabled={busy || draftBusy}
                onClick={() => void draftSuggestions.dismissSuggestion('title')}
              >
                {t('business.onboarding.firstSale.draftSuggestions.dismiss', 'Dismiss')}
              </Button>
            </Stack>
          </Paper>
        ) : null}
      </Box>

      <Box>
        <TextField
          label={t('business.onboarding.firstSale.create.price', 'Price ({{currency}})', {
            currency,
          })}
          value={currentForm.price}
          onChange={(e) => patchForm({ price: e.target.value })}
          type="number"
          inputProps={{ min: 0, step: 'any' }}
          InputProps={{
            startAdornment: <Typography sx={{ mr: 1 }}>{currency}</Typography>,
          }}
          required
          fullWidth
        />
        <BuyerPriceHint
          price={currentForm.price}
          currency={currency}
          pricingMode={pricingMode}
        />
      </Box>

      {isFoodItem ? (
        <TextField
          label={t('business.items.preparationMinutes', 'Preparation time (minutes)')}
          value={currentForm.preparationMinutes ?? ''}
          onChange={(e) => patchForm({ preparationMinutes: e.target.value })}
          type="number"
          fullWidth
          inputProps={{ min: 0, max: 1440, step: 5 }}
        />
      ) : null}
      <ItemCategoryNamePickers
        categoryName={currentForm.categoryName}
        subCategoryName={currentForm.subCategoryName}
        onCategoryNameChange={(categoryName) => patchForm({ categoryName })}
        onSubCategoryNameChange={(subCategoryName) => patchForm({ subCategoryName })}
      />

      <TextField
        label={t('business.onboarding.firstSale.create.brand', 'Brand')}
        value={currentForm.brandName}
        onChange={(e) => patchForm({ brandName: e.target.value })}
        fullWidth
      />

      {suggestions?.isSizeRequired ? (
        <TextField
          required
          label={t('business.onboarding.firstSale.review.size', 'Size')}
          value={currentForm.dimensions ?? ''}
          onChange={(e) => patchForm({ dimensions: e.target.value })}
          fullWidth
          helperText={t('business.onboarding.firstSale.review.sizeHelper', 'e.g. M, 42, 50ml')}
          placeholder="M, 42, 50ml"
        />
      ) : null}

      <Box>
        <TextField
          label={t('business.onboarding.firstSale.create.description', 'Description')}
          value={currentForm.description}
          onChange={(e) => patchForm({ description: e.target.value })}
          multiline
          minRows={3}
          fullWidth
        />
        {inlineSuggestions.pendingDescription ? (
          <Paper
            variant="outlined"
            data-testid="inline-description-suggestion"
            sx={{ mt: 1, p: 1.25, borderRadius: 1.5, bgcolor: 'action.hover' }}
          >
            <Typography variant="caption" color="text.secondary" display="block">
              {t(
                'business.onboarding.firstSale.draftSuggestions.proposedDescription',
                'Suggested description'
              )}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.25 }}>
              {inlineSuggestions.pendingDescription}
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
              <Chip
                data-testid="inline-description-suggestion-apply"
                label={t('business.onboarding.firstSale.draftSuggestions.apply', 'Apply')}
                color="primary"
                size="small"
                disabled={busy || draftBusy}
                onClick={() => void draftSuggestions.applyField('description')}
              />
              <Button
                data-testid="inline-description-suggestion-dismiss"
                size="small"
                color="inherit"
                disabled={busy || draftBusy}
                onClick={() => void draftSuggestions.dismissSuggestion('description')}
              >
                {t('business.onboarding.firstSale.draftSuggestions.dismiss', 'Dismiss')}
              </Button>
            </Stack>
          </Paper>
        ) : null}
      </Box>

      <FormControlLabel
        control={
          <Switch
            checked={currentForm.isUsed}
            onChange={(e) => patchForm({ isUsed: e.target.checked })}
          />
        }
        label={t('business.onboarding.firstSale.review.isUsed', 'This item is used')}
      />

      <Divider />

      <Typography variant="subtitle1" fontWeight={600}>
        {t('business.onboarding.firstSale.publish.title', 'Stock & location')}
      </Typography>

      <TextField
        label={t('business.onboarding.firstSale.location.quantity', 'Quantity')}
        value={quantity}
        onChange={(e) => setQuantity(e.target.value)}
        type="number"
        fullWidth
      />
      <FormControl fullWidth disabled={locationsLoading}>
        <InputLabel>
          {t('business.onboarding.firstSale.location.select', 'Location')}
        </InputLabel>
        <Select
          label={t('business.onboarding.firstSale.location.select', 'Location')}
          value={locationId}
          onChange={(e) => {
            setLocationId(e.target.value);
            writeLastUsedLocationId(businessId, e.target.value);
          }}
        >
          {(locations ?? []).map((loc) => (
            <MenuItem key={loc.id} value={loc.id}>
              {loc.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <Button variant="outlined" onClick={() => navigate('/business/locations')}>
        {t('business.onboarding.firstSale.location.addLocation', 'New location')}
      </Button>

      <Stack spacing={1} sx={{ pt: 1 }}>
        <Button
          variant="contained"
          size="large"
          disabled={!canPublish}
          onClick={() => void persistAndFinish(false)}
          fullWidth={isNarrow}
          sx={{ minHeight: 48 }}
          startIcon={
            busy ? <CircularProgress size={18} color="inherit" /> : undefined
          }
        >
          {t('business.onboarding.firstSale.review.publish', 'Publish product')}
        </Button>
        <Button
          variant="text"
          disabled={busy || !currentForm.name.trim()}
          onClick={() => void persistAndFinish(true)}
          fullWidth={isNarrow}
        >
          {t('business.onboarding.firstSale.review.finishLater', 'Finish later')}
        </Button>
      </Stack>
    </Stack>
  );
};

export default FirstSaleItemPublishStep;
