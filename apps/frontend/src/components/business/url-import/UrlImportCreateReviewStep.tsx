import {
  CheckCircleOutline as CheckIcon,
  ErrorOutline as ErrorIcon,
  InfoOutlined as InfoIcon,
  Schedule as PendingIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BusinessLocation } from '../../../hooks/useBusinessLocations';
import { useItems } from '../../../hooks/useItems';
import type { CommissionPricingMode } from '../../../utils/buyerPrice';
import { formatCatalogMoney } from '../../../utils/rentalRequestDisplay';
import {
  formatSourceUrlLabel,
  type UrlImportCandidate,
  type UrlImportCreatedItemResult,
  type UrlImportCreateStatusData,
  type UrlImportSession,
} from '../../../utils/urlImport';
import {
  changedUrlImportAttributes,
  initialUrlImportAttributes,
  parseUrlImportWeight,
  urlImportCandidateForResult,
  type UrlImportAttributeForm,
} from '../../../utils/urlImportEnrichment';
import { BuyerPriceHint } from '../BuyerPriceHint';
import UrlImportProductDetails from './UrlImportProductDetails';
import CandidateThumbnail from './CandidateThumbnail';
import { getUrlImportErrorMessage } from './UrlImportPasteStep';
import UrlImportStepBar from './UrlImportStepBar';

export interface UrlImportCreateReviewStepProps {
  session: UrlImportSession;
  selectedCandidates: UrlImportCandidate[];
  priceOverrides: Record<string, string>;
  createStatus: UrlImportCreateStatusData | null;
  locations: BusinessLocation[];
  initialLocationId: string;
  businessId?: string;
  enrichmentFallback?: boolean;
  onImportAnother: () => void;
  onViewMyItems: () => void;
}

interface DraftEditState {
  name: string;
  description: string;
  price: string;
  quantity: string;
  locationId: string;
  published: boolean;
  brand: string;
  categoryName: string;
  subCategoryName: string;
  attributes: UrlImportAttributeForm;
}

const UrlImportCreateReviewStep: React.FC<UrlImportCreateReviewStepProps> = ({
  session,
  selectedCandidates,
  priceOverrides,
  createStatus,
  locations,
  initialLocationId,
  businessId,
  enrichmentFallback = false,
  onImportAnother,
  onViewMyItems,
}) => {
  const { t, i18n } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const { updateItem, quickPublishItem } = useItems(businessId, {
    skipInitialItemsFetch: true,
  });

  const candidateById = useMemo(
    () => new Map(selectedCandidates.map((c) => [c.candidateId, c])),
    [selectedCandidates]
  );

  const resultByCandidateId = useMemo(() => {
    const map = new Map<string, UrlImportCreatedItemResult>();
    for (const r of createStatus?.createResults ?? []) {
      map.set(r.candidateId, r);
    }
    return map;
  }, [createStatus?.createResults]);

  const createdItems = useMemo(
    () =>
      (createStatus?.createResults ?? []).filter(
        (r): r is UrlImportCreatedItemResult & { itemId: string } =>
          r.status === 'created' && Boolean(r.itemId)
      ),
    [createStatus?.createResults]
  );

  const isCreating =
    !createStatus ||
    createStatus.createStatus === 'idle' ||
    createStatus.createStatus === 'creating';

  const [activeIndex, setActiveIndex] = useState(0);
  const [editsByItemId, setEditsByItemId] = useState<
    Record<string, DraftEditState>
  >({});
  const [publishingItemId, setPublishingItemId] = useState<string | null>(null);
  const [doneMode, setDoneMode] = useState<'none' | 'submitted' | 'drafts'>(
    'none'
  );

  const sourceHost = formatSourceUrlLabel(session.finalUrl || session.sourceUrl);
  const businessCurrency = session.businessCurrency || 'XAF';
  const money = (amount: number, cur?: string | null) =>
    formatCatalogMoney(amount, cur || businessCurrency, i18n?.language);

  const getDraftState = (
    item: UrlImportCreatedItemResult & { itemId: string }
  ): DraftEditState => {
    const existing = editsByItemId[item.itemId];
    if (existing) return existing;
    const candidate = urlImportCandidateForResult(
      candidateById.get(item.candidateId),
      item
    );
    const overridePrice = priceOverrides[item.candidateId];
    const initialPrice =
      overridePrice && overridePrice.trim()
        ? overridePrice.trim()
        : candidate?.prefillPrice != null
          ? String(candidate.prefillPrice)
          : '';
    return {
      name: item.name || candidate?.name || '',
      description: candidate?.description || '',
      price: initialPrice,
      quantity: '1',
      locationId: initialLocationId || locations[0]?.id || '',
      published: false,
      brand: candidate?.brand || '',
      categoryName: candidate?.categoryName || '',
      subCategoryName: candidate?.subCategoryName || '',
      attributes: initialUrlImportAttributes(candidate),
    };
  };

  const updateDraftField = (
    item: UrlImportCreatedItemResult & { itemId: string },
    patch: Partial<DraftEditState>
  ) => {
    const current = getDraftState(item);
    setEditsByItemId((prev) => ({
      ...prev,
      [item.itemId]: { ...current, ...patch },
    }));
  };

  const publishedCount = useMemo(
    () =>
      createdItems.filter((item) => editsByItemId[item.itemId]?.published)
        .length,
    [createdItems, editsByItemId]
  );

  const handlePublishCurrent = async (
    item: UrlImportCreatedItemResult & { itemId: string }
  ) => {
    const state = getDraftState(item);
    const priceNum = Number.parseFloat(state.price.replace(',', '.'));
    const qtyNum = Number.parseInt(state.quantity, 10);

    if (!state.name.trim()) {
      enqueueSnackbar(
        t('business.urlImport.reviewStep.nameRequired', 'Product name is required.'),
        { variant: 'warning' }
      );
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      enqueueSnackbar(
        t(
          'business.urlImport.reviewStep.priceRequired',
          'Please enter a valid price greater than 0.'
        ),
        { variant: 'warning' }
      );
      return;
    }
    if (!state.locationId) {
      enqueueSnackbar(
        t(
          'business.urlImport.reviewStep.locationRequired',
          'Please choose a store location.'
        ),
        { variant: 'warning' }
      );
      return;
    }

    if (parseUrlImportWeight(state.attributes.weight) === undefined) {
      enqueueSnackbar(
        t(
          'business.urlImport.autofill.invalidWeight',
          'Enter a weight greater than 0, or leave this empty.'
        ),
        { variant: 'warning' }
      );
      return;
    }
    const candidate = urlImportCandidateForResult(
      candidateById.get(item.candidateId),
      item
    );
    const categoryChanged =
      state.categoryName !== (candidate?.categoryName || '') ||
      state.subCategoryName !== (candidate?.subCategoryName || '');
    if (
      categoryChanged &&
      (!state.categoryName.trim() || !state.subCategoryName.trim())
    ) {
      enqueueSnackbar(
        t(
          'business.urlImport.autofill.subcategoryRequired',
          'Choose a subcategory.'
        ),
        { variant: 'warning' }
      );
      return;
    }
    const brand = state.brand.trim();
    const brandChanged = brand !== (candidate?.brand || '').trim();

    setPublishingItemId(item.itemId);
    try {
      await updateItem(item.itemId, {
        name: state.name.trim(),
        description: state.description.trim(),
        price: priceNum,
        ...(categoryChanged
          ? {
              categoryName: state.categoryName.trim(),
              subCategoryName: state.subCategoryName.trim(),
            }
          : {}),
        ...(brandChanged
          ? brand
            ? { brandName: brand }
            : { brand_id: null }
          : {}),
        ...changedUrlImportAttributes(state.attributes, candidate),
      });
      await quickPublishItem(item.itemId, {
        locationId: state.locationId,
        quantity: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1,
        sellingPrice: priceNum,
      });

      const nextEdits = {
        ...editsByItemId,
        [item.itemId]: { ...state, published: true },
      };
      setEditsByItemId(nextEdits);

      // Advance to the next unpublished draft, or show confirmation when all are done
      const nextUnpublishedIdx = createdItems.findIndex(
        (it, idx) => idx > activeIndex && !nextEdits[it.itemId]?.published
      );
      const anyUnpublishedIdx =
        nextUnpublishedIdx >= 0
          ? nextUnpublishedIdx
          : createdItems.findIndex((it) => !nextEdits[it.itemId]?.published);

      if (anyUnpublishedIdx >= 0) {
        setActiveIndex(anyUnpublishedIdx);
      } else {
        setDoneMode('submitted');
      }
    } catch (err) {
      enqueueSnackbar(
        err instanceof Error
          ? err.message
          : t(
              'business.urlImport.reviewStep.publishFailed',
              'Could not publish this product. Please try again.'
            ),
        { variant: 'error' }
      );
    } finally {
      setPublishingItemId(null);
    }
  };

  // Phase 1: Live preparation progress while backend downloads photos & creates drafts
  if (isCreating) {
    const total = createStatus?.createTotalSelected || selectedCandidates.length;
    const completed = createStatus?.createCompletedCount ?? 0;
    const progressPct =
      total > 0
        ? Math.max(8, Math.min(100, Math.round((completed / total) * 100)))
        : 10;

    return (
      <Box data-testid="url-import-preparing-card">
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 0.5 }}>
          {t(
            'business.urlImport.preparing.pageTitle',
            'Your imported products'
          )}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t(
            'business.urlImport.preparing.importedFrom',
            'Imported from {{host}}',
            { host: sourceHost }
          )}
        </Typography>

        <UrlImportStepBar currentStep={3} />

        <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 3 }}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mb: 0.5 }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {t(
                'business.urlImport.preparing.heading',
                'Preparing your {{count}} selected products',
                { count: total }
              )}
            </Typography>
            <Typography
              variant="body2"
              color="primary.main"
              sx={{ fontWeight: 700 }}
            >
              {t(
                'business.urlImport.preparing.readyCount',
                '{{completed}} of {{total}} ready',
                { completed, total }
              )}
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t(
              'business.urlImport.preparing.subtitle',
              'Saving original photos and filling in product details.'
            )}
          </Typography>

          <LinearProgress
            variant="determinate"
            value={progressPct}
            sx={{ height: 8, borderRadius: 4, mb: 2.5 }}
          />

          <Stack divider={<Divider />} spacing={0}>
            {selectedCandidates.map((c) => {
              const res = resultByCandidateId.get(c.candidateId);
              return (
                <Stack
                  key={c.candidateId}
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  spacing={2}
                  sx={{ py: 1.5 }}
                >
                  <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                    <CandidateThumbnail
                      previewPath={c.previewPath}
                      alt={c.name}
                      businessId={businessId}
                      size={44}
                    />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }} noWrap>
                        {c.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {[
                          c.brand,
                          c.prefillPrice != null
                            ? money(c.prefillPrice, c.businessCurrency)
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Typography>
                    </Box>
                  </Stack>

                  {res?.status === 'created' ? (
                    <Chip
                      size="small"
                      color="success"
                      variant="outlined"
                      icon={<CheckIcon fontSize="small" />}
                      label={t(
                        'business.urlImport.preparing.draftReady',
                        'Draft ready'
                      )}
                    />
                  ) : res?.status === 'skipped_duplicate' ? (
                    <Chip
                      size="small"
                      label={t(
                        'business.urlImport.selectStep.alreadyInCatalog',
                        'Already in your catalog'
                      )}
                    />
                  ) : res?.status === 'failed' ? (
                    <Chip
                      size="small"
                      color="error"
                      variant="outlined"
                      icon={<ErrorIcon fontSize="small" />}
                      label={getUrlImportErrorMessage(
                        t,
                        res.errorCode ?? 'CREATE_FAILED',
                        res.error
                      )}
                    />
                  ) : (
                    <Chip
                      size="small"
                      color="primary"
                      variant="outlined"
                      icon={<PendingIcon fontSize="small" />}
                      label={t(
                        'business.urlImport.preparing.savingPhoto',
                        'Saving photo…'
                      )}
                    />
                  )}
                </Stack>
              );
            })}
          </Stack>
        </Paper>
      </Box>
    );
  }

  // Phase 3: Final confirmation card (all published, saved as drafts, or 0 created)
  if (doneMode !== 'none' || createdItems.length === 0) {
    const failedCount = (createStatus?.createResults ?? []).filter(
      (r) => r.status === 'failed'
    ).length;

    return (
      <Box data-testid="url-import-confirmation-card">
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 0.5 }}>
          {t('business.urlImport.preparing.pageTitle', 'Your imported products')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t(
            'business.urlImport.preparing.importedFrom',
            'Imported from {{host}}',
            { host: sourceHost }
          )}
        </Typography>

        <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 3 }}>
          {createdItems.length === 0 ? (
            <Alert severity="error" sx={{ mb: 2.5 }}>
              {t(
                'business.urlImport.confirmation.noneCreated',
                'None of the selected products could be imported. Please check the link or add items from photos.'
              )}
            </Alert>
          ) : (
            <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mb: 2.5 }}>
              <CheckIcon color="success" sx={{ fontSize: 32, mt: 0.25 }} />
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  {publishedCount > 0
                    ? t(
                        'business.urlImport.confirmation.submittedCount',
                        '{{count}} products submitted',
                        { count: publishedCount }
                      )
                    : t(
                        'business.urlImport.confirmation.draftsSavedCount',
                        '{{count}} drafts saved',
                        { count: createdItems.length }
                      )}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {publishedCount > 0
                    ? t(
                        'business.urlImport.confirmation.submittedSubtitle',
                        'They’ll appear in your store after the usual listing review.'
                      )
                    : t(
                        'business.urlImport.confirmation.draftsSubtitle',
                        'You can finish and publish them anytime from your items list.'
                      )}
                </Typography>
              </Box>
            </Stack>
          )}

          {failedCount > 0 && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {t(
                'business.urlImport.confirmation.partialFailed',
                '{{count}} selected item(s) could not be created.',
                { count: failedCount }
              )}
            </Alert>
          )}

          {createdItems.length > 0 && (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(210px, 1fr))' },
                gap: 1.5,
                mb: 2.5,
              }}
            >
              {createdItems.map((item) => {
                const candidate = candidateById.get(item.candidateId);
                const state = getDraftState(item);
                const priceVal = Number.parseFloat(state.price);
                return (
                  <Stack
                    key={item.itemId}
                    direction="row"
                    spacing={1.25}
                    alignItems="center"
                    sx={{
                      p: 1.25,
                      borderRadius: 2,
                      bgcolor: 'action.hover',
                    }}
                  >
                    <CandidateThumbnail
                      previewPath={candidate?.previewPath ?? null}
                      alt={state.name}
                      businessId={businessId}
                      size={40}
                    />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, display: 'block' }} noWrap>
                        {state.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {Number.isFinite(priceVal) && priceVal > 0
                          ? money(priceVal, candidate?.businessCurrency)
                          : state.published
                            ? t('business.urlImport.reviewStep.publishedBadge', 'Published')
                            : t('business.urlImport.reviewStep.draftBadge', 'Draft')}
                      </Typography>
                    </Box>
                  </Stack>
                );
              })}
            </Box>
          )}

          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 3 }}>
            <InfoIcon fontSize="small" color="action" />
            <Typography variant="caption" color="text.secondary">
              {t(
                'business.urlImport.noAiCleanupNote',
                'Original product photos are kept as-is — AI cleanup isn’t available for URL imports'
              )}
            </Typography>
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              variant="outlined"
              size="large"
              fullWidth
              onClick={onImportAnother}
              data-testid="url-import-another-btn"
              sx={{ borderRadius: 2 }}
            >
              {t(
                'business.urlImport.confirmation.importAnother',
                'Import another link'
              )}
            </Button>
            <Button
              variant="contained"
              size="large"
              fullWidth
              onClick={onViewMyItems}
              data-testid="url-import-view-items-btn"
              sx={{ borderRadius: 2, fontWeight: 700 }}
            >
              {t('business.urlImport.confirmation.viewMyItems', 'View my items')}
            </Button>
          </Stack>
        </Paper>
      </Box>
    );
  }

  // Phase 2: Item-by-item prefilled review, edit & publish (AI photo analysis skipped & AI cleanup hidden)
  const safeIndex = Math.min(activeIndex, createdItems.length - 1);
  const activeItem = createdItems[safeIndex];
  const activeCandidate = candidateById.get(activeItem.candidateId);
  const activeState = getDraftState(activeItem);
  const activeLocation = locations.find((l) => l.id === activeState.locationId);
  const activePricingMode: CommissionPricingMode | null =
    activeLocation?.commission_pricing_mode ?? null;
  const isLastUnpublished =
    createdItems.filter((it) => !editsByItemId[it.itemId]?.published).length <= 1;

  const failedResults = (createStatus?.createResults ?? []).filter(
    (r) => r.status === 'failed' || r.status === 'skipped_duplicate'
  );

  return (
    <Box data-testid="url-import-review-step">
      <Typography variant="caption" color="primary.main" sx={{ fontWeight: 700 }}>
        {t(
          'business.urlImport.reviewStep.itemCounter',
          'Imported from URL · Item {{current}} of {{total}}',
          { current: safeIndex + 1, total: createdItems.length }
        )}
      </Typography>
      <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 1.5 }}>
        {t('business.urlImport.reviewStep.title', 'Check and publish')}
      </Typography>

      <UrlImportStepBar currentStep={3} />

      {enrichmentFallback && (
        <Alert
          severity="info"
          sx={{ mb: 2, borderRadius: 2 }}
          data-testid="url-import-enrichment-fallback"
        >
          {t(
            'business.urlImport.autofill.fallback',
            'Some product details could not be filled in automatically. Check the details below and add anything missing.'
          )}
        </Alert>
      )}

      {failedResults.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
          {t(
            'business.urlImport.reviewStep.someSkipped',
            '{{count}} selected product(s) were skipped or could not be created.',
            { count: failedResults.length }
          )}
        </Alert>
      )}

      {/* Horizontal item switcher */}
      {createdItems.length > 1 && (
        <Stack
          direction="row"
          spacing={1}
          sx={{ mb: 2, overflowX: 'auto', pb: 0.5 }}
        >
          {createdItems.map((it, idx) => {
            const cand = candidateById.get(it.candidateId);
            const st = getDraftState(it);
            const selected = idx === safeIndex;
            return (
              <Chip
                key={it.itemId}
                onClick={() => setActiveIndex(idx)}
                variant={selected ? 'filled' : 'outlined'}
                color={st.published ? 'success' : selected ? 'primary' : 'default'}
                icon={st.published ? <CheckIcon fontSize="small" /> : undefined}
                label={st.name || cand?.name || `Item ${idx + 1}`}
                sx={{ maxWidth: 200, fontWeight: selected ? 700 : 500 }}
              />
            );
          })}
        </Stack>
      )}

      <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 3 }}>
        {/* Original photo preview + explicit no AI cleanup notice */}
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          sx={{
            p: 1.5,
            mb: 2,
            borderRadius: 2,
            bgcolor: 'action.hover',
          }}
        >
          <CandidateThumbnail
            previewPath={activeCandidate?.previewPath ?? null}
            alt={activeState.name}
            businessId={businessId}
            size={64}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {t(
                'business.urlImport.reviewStep.originalPhotoTitle',
                'Original product photo'
              )}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              {t(
                'business.urlImport.reviewStep.savedFromHost',
                'Saved from {{host}}',
                { host: sourceHost }
              )}
            </Typography>
          </Box>
        </Stack>

        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          sx={{ mb: 2.5 }}
          data-testid="url-import-review-no-ai-cleanup"
        >
          <InfoIcon fontSize="small" color="action" />
          <Typography variant="caption" color="text.secondary">
            {t(
              'business.urlImport.noAiCleanupNote',
              'Original product photos are kept as-is — AI cleanup isn’t available for URL imports'
            )}
          </Typography>
        </Stack>

        <Stack spacing={2.25}>
          <TextField
            label={t('business.urlImport.reviewStep.productName', 'Product name')}
            value={activeState.name}
            onChange={(e) =>
              updateDraftField(activeItem, { name: e.target.value })
            }
            fullWidth
            required
            disabled={activeState.published || publishingItemId === activeItem.itemId}
            inputProps={{ 'data-testid': 'url-import-review-name' }}
          />

          <TextField
            label={t('business.urlImport.reviewStep.description', 'Description')}
            value={activeState.description}
            onChange={(e) =>
              updateDraftField(activeItem, { description: e.target.value })
            }
            fullWidth
            multiline
            minRows={3}
            disabled={activeState.published || publishingItemId === activeItem.itemId}
            inputProps={{ 'data-testid': 'url-import-review-description' }}
          />

          <UrlImportProductDetails
            key={activeItem.itemId}
            value={activeState}
            candidate={urlImportCandidateForResult(activeCandidate, activeItem)}
            disabled={
              activeState.published || publishingItemId === activeItem.itemId
            }
            onChange={(patch) => updateDraftField(activeItem, patch)}
          />

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Box sx={{ flex: 1 }}>
              <TextField
                label={t('business.urlImport.reviewStep.price', 'Price ({{currency}})', {
                  currency: activeCandidate?.businessCurrency || businessCurrency,
                })}
                type="number"
                value={activeState.price}
                onChange={(e) =>
                  updateDraftField(activeItem, { price: e.target.value })
                }
                fullWidth
                required
                disabled={activeState.published || publishingItemId === activeItem.itemId}
                inputProps={{
                  min: 0,
                  step: 'any',
                  'data-testid': 'url-import-review-price',
                }}
              />
              {activeCandidate && !activeCandidate.currencyMatch && activeCandidate.extractedPrice != null && (
                <Typography variant="caption" color="warning.dark" sx={{ display: 'block', mt: 0.5 }}>
                  {t(
                    'business.urlImport.selectStep.currencyMismatchRef',
                    'Page price: {{amount}} (enter price in {{currency}})',
                    {
                      amount: money(
                        activeCandidate.extractedPrice,
                        activeCandidate.extractedCurrency
                      ),
                      currency: activeCandidate.businessCurrency || businessCurrency,
                    }
                  )}
                </Typography>
              )}
              <BuyerPriceHint
                price={activeState.price}
                currency={activeCandidate?.businessCurrency || businessCurrency}
                pricingMode={activePricingMode}
                testId="url-import-review-buyer-price"
              />
            </Box>

            <TextField
              label={t('business.urlImport.reviewStep.stock', 'Stock')}
              type="number"
              value={activeState.quantity}
              onChange={(e) =>
                updateDraftField(activeItem, { quantity: e.target.value })
              }
              disabled={activeState.published || publishingItemId === activeItem.itemId}
              inputProps={{ min: 1, step: 1, 'data-testid': 'url-import-review-stock' }}
              sx={{ width: { xs: '100%', sm: 130 } }}
            />
          </Stack>

          {locations.length > 0 && (
            <FormControl fullWidth size="small">
              <InputLabel id="url-import-review-location-label">
                {t('business.urlImport.pasteStep.addToStore', 'Add to store')}
              </InputLabel>
              <Select
                labelId="url-import-review-location-label"
                label={t('business.urlImport.pasteStep.addToStore', 'Add to store')}
                value={activeState.locationId}
                onChange={(e) =>
                  updateDraftField(activeItem, { locationId: e.target.value })
                }
                disabled={activeState.published || publishingItemId === activeItem.itemId}
              >
                {locations.map((loc) => (
                  <MenuItem key={loc.id} value={loc.id}>
                    {loc.name}
                    {loc.address?.city ? ` · ${loc.address.city}` : ''}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
        </Stack>

        <Stack spacing={1.5} sx={{ mt: 3 }}>
          <Button
            variant="contained"
            size="large"
            fullWidth
            disabled={activeState.published || publishingItemId === activeItem.itemId}
            onClick={() => void handlePublishCurrent(activeItem)}
            data-testid="url-import-publish-btn"
            sx={{ py: 1.25, fontWeight: 700, borderRadius: 2 }}
          >
            {activeState.published
              ? t('business.urlImport.reviewStep.publishedBadge', 'Published')
              : isLastUnpublished
                ? t('business.urlImport.reviewStep.publishItem', 'Publish item')
                : t(
                    'business.urlImport.reviewStep.publishAndNext',
                    'Publish and review next item'
                  )}
          </Button>

          <Stack direction="row" justifyContent="space-between" spacing={1}>
            <Button
              variant="text"
              onClick={() => setDoneMode('drafts')}
              disabled={Boolean(publishingItemId)}
              data-testid="url-import-save-drafts-btn"
            >
              {t(
                'business.urlImport.reviewStep.saveAllAsDrafts',
                'Save all as drafts'
              )}
            </Button>
            {createdItems.length > 1 && (
              <Button
                variant="text"
                onClick={() =>
                  setActiveIndex((prev) => (prev + 1) % createdItems.length)
                }
                disabled={Boolean(publishingItemId)}
              >
                {t('business.urlImport.reviewStep.nextItem', 'Next item')}
              </Button>
            )}
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
};

export default UrlImportCreateReviewStep;
