import {
  CheckCircle as CheckIcon,
  ErrorOutline as ErrorIcon,
  RadioButtonUnchecked as PendingIcon,
  RemoveCircleOutline as SkippedIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUserProfileContext } from '../../../../contexts/UserProfileContext';
import { useAiImageCleanup } from '../../../../hooks/useAiImageCleanup';
import { useAws } from '../../../../hooks/useAws';
import { useApiClient } from '../../../../hooks/useApiClient';
import { useBusinessImages } from '../../../../hooks/useBusinessImages';
import { useCreateItemFromImage } from '../../../../hooks/useCreateItemFromImage';
import { useImageValidation } from '../../../../hooks/useImageValidation';
import type { ImageItemSuggestions } from '../../../../hooks/useImageItemSuggestions';
import {
  PROCESSING_TIMEOUTS_MS,
  PACED_STAGE_MS,
  buildAutofillHint,
  delay,
  initialProcessingStages,
  needsExtraDetailsForAutofill,
  withTimeout,
  type ProcessingStageKey,
  type ProcessingStageState,
} from '../../../../utils/productCreateProcessing';
import { presignUploadLibraryImage } from '../onboardingPresignedUpload';

export interface ProcessingCompletePayload {
  imageIds: string[];
  itemId: string;
  suggestions: ImageItemSuggestions | null;
  cleanupQueued: boolean;
  /** Item name entered by the merchant in the extra-details fallback, if used. */
  merchantHint?: string;
}

export interface FirstSaleItemProcessingStepProps {
  files: File[];
  merchantHint: string;
  isFoodItem?: boolean;
  /** Location the item is being added to; lets the AI pick a restaurant menu section. */
  businessLocationId?: string;
  asyncCleanupRequested: boolean;
  initialImageIds?: string[];
  initialItemId?: string | null;
  initialSuggestions?: ImageItemSuggestions | null;
  /** True when cleanup was already queued for this draft in this session. */
  initialCleanupQueued?: boolean;
  onContinue: (payload: ProcessingCompletePayload) => void;
}

function stageLabel(
  key: ProcessingStageKey,
  t: (k: string, d: string) => string
): string {
  switch (key) {
    case 'upload':
      return t(
        'business.onboarding.firstSale.processing.upload',
        'Uploading photos'
      );
    case 'thumbnails':
      return t(
        'business.onboarding.firstSale.processing.thumbnails',
        'Creating thumbnails'
      );
    case 'draft':
      return t(
        'business.onboarding.firstSale.processing.draft',
        'Creating product draft'
      );
    case 'optimize':
      return t(
        'business.onboarding.firstSale.processing.optimize',
        'Optimizing images for catalog'
      );
    case 'cleanup':
      return t(
        'business.onboarding.firstSale.processing.cleanup',
        'Sending photos for AI cleanup'
      );
    case 'analyze':
      return t(
        'business.onboarding.firstSale.processing.analyze',
        'Analyzing photos with AI'
      );
    case 'details':
      return t(
        'business.onboarding.firstSale.processing.details',
        'Extracting title, category & price'
      );
    default:
      return key;
  }
}

function StageStatusIcon({ status }: { status: ProcessingStageState['status'] }) {
  if (status === 'done') return <CheckIcon color="success" fontSize="small" />;
  if (status === 'active') return <CircularProgress size={18} />;
  if (status === 'error') return <ErrorIcon color="error" fontSize="small" />;
  if (status === 'skipped')
    return <SkippedIcon color="disabled" fontSize="small" />;
  return <PendingIcon color="disabled" fontSize="small" />;
}

const FirstSaleItemProcessingStep: React.FC<
  FirstSaleItemProcessingStepProps
> = ({
  files,
  merchantHint,
  isFoodItem = false,
  businessLocationId,
  asyncCleanupRequested,
  initialImageIds = [],
  initialItemId = null,
  initialSuggestions = null,
  initialCleanupQueued = false,
  onContinue,
}) => {
  const { t } = useTranslation();
  const { profile } = useUserProfileContext();
  const apiClient = useApiClient();
  const { generateImageUploadUrl } = useAws();
  const { bulkCreateImages, associateImageToItem } = useBusinessImages();
  const { createItemFromImage } = useCreateItemFromImage();
  const { requestCleanup } = useAiImageCleanup();
  const { validateFiles, metadataFromResults } = useImageValidation();

  const [stages, setStages] = useState(() =>
    initialProcessingStages(asyncCleanupRequested)
  );
  const [complete, setComplete] = useState(false);
  const [failed, setFailed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessingCompletePayload | null>(null);
  const [extraName, setExtraName] = useState(merchantHint);
  const [extraDetails, setExtraDetails] = useState('');
  const [retryingWithDetails, setRetryingWithDetails] = useState(false);
  const [retriedWithDetails, setRetriedWithDetails] = useState(false);

  const runIdRef = useRef(0);
  const imageIdsRef = useRef<string[]>(initialImageIds);
  const itemIdRef = useRef<string | null>(initialItemId);
  const suggestionsRef = useRef<ImageItemSuggestions | null>(initialSuggestions);
  const cleanupQueuedRef = useRef(initialCleanupQueued);

  const patchStage = useCallback(
    (key: ProcessingStageKey, patch: Partial<ProcessingStageState>) => {
      setStages((prev) =>
        prev.map((s) => (s.key === key ? { ...s, ...patch } : s))
      );
    },
    []
  );

  const uploadFiles = useCallback(async (): Promise<string[]> => {
    if (imageIdsRef.current.length >= files.length && imageIdsRef.current[0]) {
      return imageIdsRef.current;
    }
    const bid = profile?.business?.id;
    if (!bid) throw new Error('Missing business');
    const bucketName =
      process.env.REACT_APP_S3_BUCKET_NAME || 'rendasua-uploads';
    const prefix = `businesses/${bid}/images`;
    const errMsg = t(
      'business.onboarding.firstSale.upload.presignError',
      'Failed to prepare image upload'
    );
    const validation = await validateFiles(files);
    const meta = metadataFromResults(validation.results);
    const payloads = [];
    for (let i = 0; i < files.length; i++) {
      payloads.push({
        ...(await presignUploadLibraryImage(
          files[i],
          bucketName,
          prefix,
          generateImageUploadUrl,
          errMsg
        )),
        ...meta[i],
      });
    }
    const ids = await bulkCreateImages({ images: payloads }, { skipRefetch: true });
    if (!ids.length) {
      throw new Error(
        t(
          'business.onboarding.firstSale.upload.noIds',
          'Upload did not return image ids'
        )
      );
    }
    return ids.map((r) => r.id);
  }, [
    bulkCreateImages,
    files,
    generateImageUploadUrl,
    metadataFromResults,
    profile?.business?.id,
    t,
    validateFiles,
  ]);

  const fetchSuggestions = useCallback(
    async (
      ids: string[],
      hintOverride?: string
    ): Promise<ImageItemSuggestions | null> => {
      const resolvedHint = (hintOverride ?? merchantHint).trim();
      const response = await apiClient.post<{
        success: boolean;
        data?: ImageItemSuggestions;
        error?: string;
      }>('/ai/image-item-suggestions', {
        imageIds: ids,
        ...(resolvedHint ? { hint: resolvedHint } : {}),
        ...(isFoodItem ? { isFoodItem: true } : {}),
        // The server checks the location is ours and whether it is a restaurant.
        ...(businessLocationId ? { businessLocationId } : {}),
      });
      if (response.data.success && response.data.data) {
        return response.data.data;
      }
      throw new Error(response.data.error || 'Could not analyze photos');
    },
    [apiClient, isFoodItem, merchantHint, businessLocationId]
  );

  const runPipeline = useCallback(async () => {
    const runId = ++runIdRef.current;
    setComplete(false);
    setFailed(false);
    setTimedOut(false);
    setError(null);
    setStages(initialProcessingStages(asyncCleanupRequested));

    const overallTimer = setTimeout(() => {
      if (runIdRef.current !== runId) return;
      setTimedOut(true);
      setComplete(true);
      setResult({
        imageIds: imageIdsRef.current,
        itemId: itemIdRef.current || '',
        suggestions: suggestionsRef.current,
        cleanupQueued: cleanupQueuedRef.current,
      });
    }, PROCESSING_TIMEOUTS_MS.overall);

    try {
      patchStage('upload', { status: 'active' });
      const uploadedIds = await withTimeout(
        uploadFiles(),
        PROCESSING_TIMEOUTS_MS.uploadOverall,
        'Upload'
      );
      if (runIdRef.current !== runId) return;
      imageIdsRef.current = uploadedIds;
      patchStage('upload', { status: 'done' });

      patchStage('thumbnails', { status: 'active' });
      await delay(PACED_STAGE_MS.thumbnails ?? 1100);
      if (runIdRef.current !== runId) return;
      patchStage('thumbnails', { status: 'done' });

      patchStage('draft', { status: 'active' });
      let itemId = itemIdRef.current;
      if (!itemId) {
        const res = await withTimeout(
          createItemFromImage({
            imageId: uploadedIds[0],
            name: merchantHint.trim() || undefined,
            hint: merchantHint.trim() || undefined,
          }),
          PROCESSING_TIMEOUTS_MS.draft,
          'Draft'
        );
        if (runIdRef.current !== runId) return;
        itemId = (res as { item?: { id?: string } })?.item?.id ?? null;
        if (!itemId) throw new Error('Could not create draft');
        itemIdRef.current = itemId;
        for (const extra of uploadedIds.slice(1)) {
          try {
            await associateImageToItem(extra, itemId, { skipRefetch: true });
          } catch {
            // non-fatal
          }
        }
      }
      patchStage('draft', { status: 'done' });

      patchStage('optimize', { status: 'active' });
      await delay(PACED_STAGE_MS.optimize ?? 900);
      if (runIdRef.current !== runId) return;
      patchStage('optimize', { status: 'done' });

      if (asyncCleanupRequested && itemId) {
        patchStage('cleanup', { status: 'active' });
        try {
          if (!cleanupQueuedRef.current) {
            await withTimeout(
              requestCleanup(itemId, uploadedIds),
              PROCESSING_TIMEOUTS_MS.cleanup,
              'Cleanup'
            );
            cleanupQueuedRef.current = true;
          }
          if (runIdRef.current !== runId) return;
          patchStage('cleanup', { status: 'done' });
        } catch (e: any) {
          patchStage('cleanup', {
            status: 'error',
            detail: e?.message || 'Cleanup queue failed',
          });
        }
      } else {
        patchStage('cleanup', { status: 'skipped' });
      }

      patchStage('analyze', { status: 'active' });
      let analyzeOk = false;
      try {
        const data = await withTimeout(
          fetchSuggestions(uploadedIds),
          PROCESSING_TIMEOUTS_MS.analyze,
          'Analyze'
        );
        if (runIdRef.current !== runId) return;
        suggestionsRef.current = data;
        patchStage('analyze', { status: 'done' });
        analyzeOk = true;
      } catch (e: any) {
        patchStage('analyze', {
          status: 'error',
          detail: e?.message || 'Analyze failed',
        });
      }

      if (analyzeOk) {
        patchStage('details', { status: 'active' });
        await delay(PACED_STAGE_MS.details ?? 800);
        if (runIdRef.current !== runId) return;
        patchStage('details', { status: 'done' });
      } else {
        patchStage('details', { status: 'skipped' });
      }

      if (runIdRef.current === runId) {
        const payload: ProcessingCompletePayload = {
          imageIds: uploadedIds,
          itemId: itemIdRef.current || '',
          suggestions: suggestionsRef.current,
          cleanupQueued: cleanupQueuedRef.current,
        };
        setTimedOut(false);
        setResult(payload);
        setComplete(true);
      }
    } catch (e: any) {
      if (runIdRef.current !== runId) return;
      setError(e?.message || 'Processing failed');
      setFailed(true);
      setComplete(true);
      setResult({
        imageIds: imageIdsRef.current,
        itemId: itemIdRef.current || '',
        suggestions: suggestionsRef.current,
        cleanupQueued: cleanupQueuedRef.current,
      });
    } finally {
      clearTimeout(overallTimer);
    }
  }, [
    associateImageToItem,
    asyncCleanupRequested,
    createItemFromImage,
    fetchSuggestions,
    merchantHint,
    patchStage,
    requestCleanup,
    uploadFiles,
  ]);

  useEffect(() => {
    void runPipeline();
    return () => {
      runIdRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canContinue = !!result?.itemId && (complete || timedOut);
  const showRetry = failed || (complete && !result?.itemId);
  const showExtraDetailsPrompt =
    canContinue &&
    !failed &&
    !retriedWithDetails &&
    needsExtraDetailsForAutofill(result?.suggestions);

  const autoAdvancedRef = useRef(false);
  useEffect(() => {
    if (
      autoAdvancedRef.current ||
      !canContinue ||
      failed ||
      showExtraDetailsPrompt ||
      !result
    ) {
      return;
    }
    autoAdvancedRef.current = true;
    onContinue(result);
  }, [canContinue, failed, onContinue, result, showExtraDetailsPrompt]);

  const handleRetryWithDetails = async () => {
    if (!result?.itemId || !extraName.trim() || retryingWithDetails) return;
    const cleanName = extraName.trim();
    const hint = buildAutofillHint(cleanName, extraDetails);
    setRetryingWithDetails(true);
    patchStage('analyze', { status: 'active', detail: undefined });
    try {
      const nextSuggestions = await withTimeout(
        fetchSuggestions(result.imageIds, hint),
        PROCESSING_TIMEOUTS_MS.analyze,
        'Analyze'
      );
      suggestionsRef.current = nextSuggestions;
      patchStage('analyze', { status: 'done' });
      patchStage('details', { status: 'done' });
      const nextPayload: ProcessingCompletePayload = {
        ...result,
        suggestions: nextSuggestions,
        merchantHint: cleanName,
      };
      setResult(nextPayload);
      setRetriedWithDetails(true);
      onContinue(nextPayload);
    } catch (e: unknown) {
      patchStage('analyze', {
        status: 'error',
        detail: e instanceof Error ? e.message : 'Analyze failed',
      });
      setRetriedWithDetails(true);
      onContinue({
        ...result,
        merchantHint: cleanName,
      });
    } finally {
      setRetryingWithDetails(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography variant="h6" fontWeight={600}>
          {t(
            'business.onboarding.firstSale.processing.title',
            'Preparing your listing'
          )}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {complete
            ? timedOut
              ? t(
                  'business.onboarding.firstSale.processing.timeoutBody',
                  'Some steps took too long. You can continue and finish details on the next screen.'
                )
              : t(
                  'business.onboarding.firstSale.processing.doneBody',
                  'Ready — review the details we filled in.'
                )
            : t(
                'business.onboarding.firstSale.processing.body',
                'This usually takes a moment. Please keep this screen open.'
              )}
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
          {t(
            'business.onboarding.firstSale.processing.checklistTitle',
            'What we’re doing for you'
          )}
        </Typography>
        <Stack spacing={1.5}>
          {stages.map((stage) => (
            <Stack key={stage.key} direction="row" spacing={1.5} alignItems="flex-start">
              <Box sx={{ pt: 0.25 }}>
                <StageStatusIcon status={stage.status} />
              </Box>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography
                  variant="body2"
                  color={
                    stage.status === 'pending' ? 'text.secondary' : 'text.primary'
                  }
                >
                  {stageLabel(stage.key, t)}
                  {stage.status === 'skipped'
                    ? ` · ${t('common.skipped', 'Skipped')}`
                    : ''}
                  {stage.status === 'done' && stage.key === 'cleanup'
                    ? ` · ${t(
                        'business.onboarding.firstSale.processing.cleanupQueued',
                        'Queued'
                      )}`
                    : ''}
                </Typography>
                {stage.detail ? (
                  <Typography variant="caption" color="error">
                    {stage.detail}
                  </Typography>
                ) : null}
              </Box>
            </Stack>
          ))}
        </Stack>
      </Paper>

      {failed ? (
        <Alert severity="error" data-testid="processing-friendly-error">
          {t(
            'business.onboarding.firstSale.processing.failedBody',
            'Check your connection and try again. Your photos are still here.'
          )}
        </Alert>
      ) : null}

      {showExtraDetailsPrompt ? (
        <Paper variant="outlined" sx={{ p: 2.5 }} data-testid="autofill-extra-details-card">
          <Stack spacing={2}>
            <Box>
              <Typography variant="subtitle1" fontWeight={600}>
                {t(
                  'business.onboarding.firstSale.processing.needsDetailsTitle',
                  'Tell us a bit more'
                )}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {t(
                  'business.onboarding.firstSale.processing.needsDetailsSubtitle',
                  'We couldn’t identify everything from the photo alone. Add the item name so we can try again.'
                )}
              </Typography>
            </Box>

            <TextField
              fullWidth
              required
              label={t(
                'business.onboarding.firstSale.processing.itemNameLabel',
                'Item name'
              )}
              placeholder={t(
                'business.onboarding.firstSale.processing.itemNamePlaceholder',
                'e.g. Samsung Galaxy A15 128GB, Ndolé with fish'
              )}
              value={extraName}
              onChange={(e) => setExtraName(e.target.value)}
              disabled={retryingWithDetails}
              inputProps={{ 'data-testid': 'autofill-extra-name-input' }}
            />

            <TextField
              fullWidth
              multiline
              minRows={2}
              label={t(
                'business.onboarding.firstSale.processing.extraDetailsLabel',
                'Extra details (optional)'
              )}
              placeholder={t(
                'business.onboarding.firstSale.processing.extraDetailsPlaceholder',
                'Brand, size, flavor or condition'
              )}
              value={extraDetails}
              onChange={(e) => setExtraDetails(e.target.value)}
              disabled={retryingWithDetails}
              inputProps={{ 'data-testid': 'autofill-extra-details-input' }}
            />

            <Stack spacing={1}>
              <Button
                variant="contained"
                disabled={!extraName.trim() || retryingWithDetails}
                onClick={() => void handleRetryWithDetails()}
                sx={{ minHeight: 48 }}
                data-testid="autofill-retry-with-details-btn"
              >
                {retryingWithDetails
                  ? t(
                      'business.onboarding.firstSale.processing.retryingWithDetails',
                      'Trying again…'
                    )
                  : t(
                      'business.onboarding.firstSale.processing.retryWithDetails',
                      'Retry with details'
                    )}
              </Button>
              <Button
                variant="text"
                disabled={retryingWithDetails}
                onClick={() => {
                  if (!result?.itemId) return;
                  onContinue({
                    ...result,
                    merchantHint: extraName.trim() || merchantHint,
                  });
                }}
                sx={{ minHeight: 44 }}
                data-testid="autofill-fill-manually-btn"
              >
                {t(
                  'business.onboarding.firstSale.processing.fillManually',
                  'Fill in manually'
                )}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      ) : (
        <Stack spacing={1}>
          {showRetry ? (
            <Button variant="outlined" onClick={() => void runPipeline()} sx={{ minHeight: 48 }}>
              {t('common.retry', 'Retry')}
            </Button>
          ) : null}
          <Button
            variant="contained"
            disabled={!canContinue}
            onClick={() => {
              if (!result?.itemId) return;
              onContinue(result);
            }}
            sx={{ minHeight: 48 }}
          >
            {timedOut
              ? t(
                  'business.onboarding.firstSale.processing.timeoutContinue',
                  'Continue anyway'
                )
              : t(
                  'business.onboarding.firstSale.processing.continue',
                  'Continue to review'
                )}
          </Button>
        </Stack>
      )}
    </Stack>
  );
};

export default FirstSaleItemProcessingStep;
