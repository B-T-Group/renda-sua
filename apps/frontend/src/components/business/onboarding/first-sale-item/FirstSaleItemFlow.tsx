import {
  ArrowBack as BackIcon,
  ChevronLeft as ChevronLeftIcon,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Paper,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../../../contexts/UserProfileContext';
import type { ImageItemSuggestions } from '../../../../hooks/useImageItemSuggestions';
import type { CreatedSaleItemSummary } from './FirstSaleItemCreateStep';
import FirstSaleItemProcessingStep from './FirstSaleItemProcessingStep';
import FirstSaleItemPublishStep from './FirstSaleItemPublishStep';
import type { ReviewFormValues } from './FirstSaleItemReviewStep';
import { useBusinessLockedCurrency } from '../../../../hooks/useBusinessLockedCurrency';
import { FOOD_CATEGORY_NAME } from '../../../../constants/food';
import { cookedDishSubcategory } from '../../../../utils/restaurantMenuSections';
import FirstSaleItemSuccessStep from './FirstSaleItemSuccessStep';
import FirstSaleItemUploadStep from './FirstSaleItemUploadStep';
import AddItemMethodChooser from '../../url-import/AddItemMethodChooser';
import type { SaleItemFromImageIntent } from './saleItemFromImageIntent';

export type { SaleItemFromImageIntent } from './saleItemFromImageIntent';

const STEP = {
  photos: 0,
  processing: 1,
  checkAndPublish: 2,
  done: 3,
} as const;

const VISIBLE_STEP_COUNT = 2;

export interface FirstSaleItemFlowProps {
  intent?: SaleItemFromImageIntent;
  /** Prefer this location on the stock step when present in the list. */
  initialLocationId?: string;
}

const FirstSaleItemFlow: React.FC<FirstSaleItemFlowProps> = ({
  intent = 'first',
  initialLocationId,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const isNarrow = useMediaQuery(theme.breakpoints.down('sm'));
  const navigate = useNavigate();
  const { profile } = useUserProfileContext();
  const { lockedCurrency } = useBusinessLockedCurrency(profile?.business?.id);
  const isFirst = intent === 'first';
  const itemsPath = initialLocationId
    ? `/business/items?location=${encodeURIComponent(initialLocationId)}`
    : '/business/items';
  const exitPath = isFirst ? '/dashboard' : itemsPath;

  const [step, setStep] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [asyncCleanupRequested, setAsyncCleanupRequested] = useState(false);
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [imagePreviewUrls, setImagePreviewUrls] = useState<string[]>([]);
  const [merchantHint, setMerchantHint] = useState('');
  const [itemId, setItemId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<ImageItemSuggestions | null>(
    null
  );
  const [reviewForm, setReviewForm] = useState<ReviewFormValues | null>(null);
  const [processedCleanup, setProcessedCleanup] = useState(false);
  const [item, setItem] = useState<CreatedSaleItemSummary | null>(null);
  const [locationName, setLocationName] = useState<string | undefined>(
    undefined
  );
  const [savedAsDraft, setSavedAsDraft] = useState(false);
  const [exitDialogOpen, setExitDialogOpen] = useState(false);

  useEffect(() => {
    return () => {
      imagePreviewUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [imagePreviewUrls]);

  if (!profile?.business) {
    return <Navigate to="/dashboard" replace />;
  }

  const visibleStep =
    step === STEP.photos ? 1 : step === STEP.checkAndPublish ? 2 : null;
  const visibleStepLabel =
    step === STEP.photos
      ? t('business.onboarding.firstSale.steps.upload', 'Photos')
      : t('business.onboarding.firstSale.steps.checkAndPublish', 'Check and publish');
  const progressPct = visibleStep ? (visibleStep / VISIBLE_STEP_COUNT) * 100 : 0;
  const showChrome = step < STEP.done;
  const showStepProgress = visibleStep !== null;
  const canGoPrevious = step === STEP.checkAndPublish;
  const isFoodItem = suggestions?.isFoodItem === true;

  const filesMatch = (a: File[], b: File[]) =>
    a.length === b.length &&
    a.every(
      (f, i) => f.name === b[i]?.name && f.size === b[i]?.size && f.lastModified === b[i]?.lastModified
    );

  const handlePrevious = () => {
    if (step === STEP.checkAndPublish) {
      // Skip processing so we do not re-queue cleanup / re-analyze.
      setStep(STEP.photos);
    }
  };

  const handleBackClick = () => {
    if (step === STEP.photos) {
      navigate(exitPath);
    } else {
      setExitDialogOpen(true);
    }
  };

  return (
    <Container
      maxWidth="md"
      disableGutters={isNarrow}
      sx={{
        py: { xs: 1.5, sm: 4 },
        px: { xs: 2, sm: 3 },
        pb: { xs: 'max(16px, env(safe-area-inset-bottom))', sm: 4 },
      }}
    >
      {showChrome && (
        <Button
          startIcon={<BackIcon />}
          onClick={handleBackClick}
          sx={{ mb: { xs: 1.5, sm: 2 }, minHeight: 44, px: { xs: 1, sm: 2 } }}
        >
          {step === STEP.photos
            ? isFirst
              ? t('business.onboarding.firstSale.back', 'Back')
              : t('business.onboarding.firstSale.backToItems', 'Back to items')
            : t('business.onboarding.firstSale.exitFlow', 'Exit')}
        </Button>
      )}

      <Typography
        variant="h5"
        component="h1"
        gutterBottom
        sx={{
          fontWeight: 600,
          fontSize: { xs: '1.35rem', sm: '2rem' },
          lineHeight: 1.3,
          mb: 2,
        }}
      >
        {isFirst
          ? t('business.onboarding.firstSale.title', 'Add your first product')
          : t(
              'business.onboarding.firstSale.titleAdditional',
              'Add a product from photos'
            )}
      </Typography>

      {!isFirst && step === STEP.photos && (
        <AddItemMethodChooser active="photos" locationId={initialLocationId} />
      )}

      {showStepProgress && visibleStep !== null && (
        <Box sx={{ mb: { xs: 2, sm: 3 } }}>
          <Typography
            variant="caption"
            color="text.secondary"
            component="p"
            sx={{ mb: 0.5, letterSpacing: 0.3 }}
          >
            {t(
              'business.onboarding.firstSale.stepProgress',
              'Step {{current}} of {{total}}',
              { current: visibleStep, total: VISIBLE_STEP_COUNT }
            )}
          </Typography>
          <Typography
            variant="h6"
            component="h2"
            sx={{
              fontWeight: 600,
              mb: 1.5,
              fontSize: { xs: '1rem', sm: '1.25rem' },
            }}
          >
            {visibleStepLabel}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={progressPct}
            sx={{
              height: 8,
              borderRadius: 1,
              bgcolor: 'action.hover',
              '& .MuiLinearProgress-bar': { borderRadius: 1 },
            }}
            aria-label={t(
              'business.onboarding.firstSale.stepProgressLabel',
              'Step {{current}} of {{total}}: {{label}}',
              {
                current: visibleStep,
                total: VISIBLE_STEP_COUNT,
                label: visibleStepLabel,
              }
            )}
            aria-valuenow={visibleStep}
            aria-valuemin={1}
            aria-valuemax={VISIBLE_STEP_COUNT}
          />
        </Box>
      )}

      {canGoPrevious && (
        <Button
          type="button"
          startIcon={<ChevronLeftIcon />}
          variant="outlined"
          onClick={handlePrevious}
          fullWidth={isNarrow}
          sx={{ mb: { xs: 1.5, sm: 2 }, minHeight: 44 }}
        >
          {t('business.onboarding.firstSale.previousStep', 'Previous step')}
        </Button>
      )}

      <Paper
        elevation={isNarrow ? 0 : 1}
        sx={{
          p: { xs: 2, sm: 3 },
          borderRadius: { xs: 2, sm: 1 },
          border: { xs: 1, sm: 0 },
          borderColor: { xs: 'divider', sm: 'transparent' },
        }}
      >
        {step === STEP.photos && (
          <FirstSaleItemUploadStep
            intent={intent}
            initialFiles={files}
            onComplete={(_ids, uploadedFiles, cleanupRequested) => {
              const sameFiles = filesMatch(files, uploadedFiles);
              setImagePreviewUrls((prev) => {
                prev.forEach((u) => URL.revokeObjectURL(u));
                return uploadedFiles.map((f) => URL.createObjectURL(f));
              });
              setFiles(uploadedFiles);
              setAsyncCleanupRequested(!!cleanupRequested);
              if (!sameFiles) {
                setImageIds([]);
                setItemId(null);
                setSuggestions(null);
                setReviewForm(null);
                setProcessedCleanup(false);
                setMerchantHint('');
              }
              setStep(STEP.processing);
            }}
          />
        )}
        {step === STEP.processing && (
          <FirstSaleItemProcessingStep
            files={files}
            merchantHint={merchantHint}
            businessLocationId={initialLocationId}
            asyncCleanupRequested={asyncCleanupRequested}
            initialImageIds={imageIds}
            initialItemId={itemId}
            initialSuggestions={suggestions}
            initialCleanupQueued={processedCleanup}
            onContinue={(payload) => {
              setImageIds(payload.imageIds);
              setItemId(payload.itemId);
              setSuggestions(payload.suggestions);
              setProcessedCleanup(payload.cleanupQueued);
              const nextHint =
                payload.merchantHint !== undefined
                  ? payload.merchantHint
                  : merchantHint;
              if (payload.merchantHint !== undefined) {
                setMerchantHint(payload.merchantHint);
              }
              const s = payload.suggestions;
              const food = s?.isFoodItem === true;
              setReviewForm((prev) =>
                prev ?? {
                  name: s?.name?.trim() || nextHint.trim() || '',
                  description: s?.descriptionSuggestion?.trim() || '',
                  categoryName: food
                    ? FOOD_CATEGORY_NAME
                    : s?.categoryName?.trim() || '',
                  subCategoryName: food
                    ? cookedDishSubcategory(s?.subCategoryName)
                    : s?.subCategoryName?.trim() || '',
                  brandName: s?.brandName?.trim() || '',
                  price: s?.price != null ? String(s.price) : '',
                  currency: lockedCurrency || s?.currency || 'XAF',
                  isUsed: s?.isUsed === true,
                  dimensions: s?.dimensions?.trim() || '',
                  preparationMinutes: '',
                }
              );
              setStep(STEP.checkAndPublish);
            }}
          />
        )}
        {step === STEP.checkAndPublish && itemId && reviewForm && (
          <FirstSaleItemPublishStep
            itemId={itemId}
            imageIds={imageIds}
            imagePreviewUrls={imagePreviewUrls}
            form={reviewForm}
            onFormChange={setReviewForm}
            onPhotoReplaced={(oldId, newId, file) => {
              const index = imageIds.indexOf(oldId);
              if (index < 0) return;
              setImageIds((prev) => prev.map((id) => (id === oldId ? newId : id)));
              setFiles((prev) => prev.map((f, i) => (i === index ? file : f)));
              setImagePreviewUrls((prev) =>
                prev.map((u, i) => (i === index ? URL.createObjectURL(file) : u))
              );
            }}
            merchantHint={merchantHint}
            isFoodItem={isFoodItem}
            qualityScore={suggestions?.listingQuality?.score}
            initialLocationId={initialLocationId}
            onComplete={(summary, asDraft, locName) => {
              setItem(summary);
              setSavedAsDraft(asDraft);
              setLocationName(locName);
              setStep(STEP.done);
            }}
          />
        )}
        {step === STEP.done && item && (
          <FirstSaleItemSuccessStep
            item={item}
            intent={intent}
            locationName={locationName}
            savedAsDraft={savedAsDraft}
            initialLocationId={initialLocationId}
            photoCount={imageIds.length || files.length}
          />
        )}
      </Paper>

      <Dialog
        open={exitDialogOpen}
        onClose={() => setExitDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {t('business.onboarding.firstSale.exitTitle', 'Leave this flow?')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {t(
              'business.onboarding.firstSale.exitBody',
              'Photos stay on this device until processing finishes. Leave anyway?',
              { step: step + 1 }
            )}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExitDialogOpen(false)}>
            {t('business.onboarding.firstSale.exitStay', 'Stay')}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              setExitDialogOpen(false);
              navigate(exitPath);
            }}
          >
            {t('business.onboarding.firstSale.exitLeave', 'Leave')}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default FirstSaleItemFlow;
