import {
  ArrowBack as BackIcon,
  InfoOutlined as InfoIcon,
  WarningAmberOutlined as WarningIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  COMMISSION_PRICING_MODE_INCLUDED,
  type CommissionPricingMode,
  normalizeCommissionPricingMode,
  priceBreakdownForMode,
} from '../../../utils/buyerPrice';
import { formatCatalogMoney } from '../../../utils/rentalRequestDisplay';
import {
  countDuplicateCandidates,
  formatSourceUrlLabel,
  isCandidateSelectable,
  MAX_URL_IMPORT_PRODUCTS,
  resolveCandidatePrice,
  type UrlImportCandidate,
  type UrlImportSession,
} from '../../../utils/urlImport';
import CandidateThumbnail from './CandidateThumbnail';
import UrlImportStepBar from './UrlImportStepBar';

export interface UrlImportSelectStepProps {
  session: UrlImportSession;
  locationName?: string;
  pricingMode?: CommissionPricingMode | null;
  commissionPercent: number | null;
  businessId?: string;
  selectedIds: string[];
  priceOverrides: Record<string, string>;
  onToggleCandidate: (candidateId: string) => void;
  onToggleSelectAll: (selectAll: boolean) => void;
  onPriceOverrideChange: (candidateId: string, raw: string) => void;
  onBackToLink: () => void;
  onCancel: () => void;
  onContinue: () => void;
  submitting: boolean;
  enriching?: boolean;
}

const UrlImportSelectStep: React.FC<UrlImportSelectStepProps> = ({
  session,
  locationName,
  pricingMode,
  commissionPercent,
  businessId,
  selectedIds,
  priceOverrides,
  onToggleCandidate,
  onToggleSelectAll,
  onPriceOverrideChange,
  onBackToLink,
  onCancel,
  onContinue,
  submitting,
  enriching = false,
}) => {
  const { t, i18n } = useTranslation();
  const mode = normalizeCommissionPricingMode(pricingMode);
  const isIncluded = mode === COMMISSION_PRICING_MODE_INCLUDED;

  const selectableCandidates = useMemo(
    () => session.candidates.filter(isCandidateSelectable),
    [session.candidates]
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const duplicateCount = useMemo(
    () => countDuplicateCandidates(session.candidates),
    [session.candidates]
  );

  const allSelectableChecked =
    selectableCandidates.length > 0 &&
    selectableCandidates.every((c) => selectedSet.has(c.candidateId));
  const someSelectableChecked =
    !allSelectableChecked &&
    selectableCandidates.some((c) => selectedSet.has(c.candidateId));

  const maxProducts = session.maxProducts || MAX_URL_IMPORT_PRODUCTS;
  const sourceLabel = formatSourceUrlLabel(session.finalUrl || session.sourceUrl);
  const businessCurrency = session.businessCurrency || 'XAF';
  const money = (amount: number, cur?: string | null) =>
    formatCatalogMoney(amount, cur || businessCurrency, i18n?.language);

  const renderPriceColumns = (c: UrlImportCandidate) => {
    const isExactDup = c.duplicateStatus === 'exact';
    const effectivePrice = resolveCandidatePrice(c, priceOverrides);
    const breakdown =
      !isExactDup && effectivePrice != null && commissionPercent != null
        ? priceBreakdownForMode(
            effectivePrice,
            commissionPercent,
            c.businessCurrency || businessCurrency,
            mode
          )
        : null;

    if (isExactDup) {
      return (
        <Stack
          direction="row"
          spacing={3}
          alignItems="center"
          sx={{ minWidth: { sm: 230 }, justifyContent: { sm: 'flex-end' } }}
        >
          <Typography
            variant="body2"
            color="text.disabled"
            sx={{ minWidth: 96, textAlign: { sm: 'right' } }}
          >
            {c.extractedPrice != null
              ? money(c.extractedPrice, c.extractedCurrency || businessCurrency)
              : '—'}
          </Typography>
          <Typography
            variant="body2"
            color="text.disabled"
            sx={{ minWidth: 96, textAlign: { sm: 'right' } }}
          >
            —
          </Typography>
        </Stack>
      );
    }

    if (!c.currencyMatch) {
      return (
        <Stack
          spacing={0.5}
          alignItems={{ xs: 'flex-start', sm: 'flex-end' }}
          sx={{ minWidth: { sm: 230 } }}
          data-testid={`candidate-currency-mismatch-${c.candidateId}`}
        >
          {c.extractedPrice != null && c.extractedCurrency && (
            <Typography variant="caption" color="warning.dark" sx={{ fontWeight: 600 }}>
              {t(
                'business.urlImport.selectStep.currencyMismatchRef',
                'Page price: {{amount}} (enter price in {{currency}})',
                {
                  amount: money(c.extractedPrice, c.extractedCurrency),
                  currency: c.businessCurrency || businessCurrency,
                }
              )}
            </Typography>
          )}
          <Stack direction="row" spacing={1.5} alignItems="center">
            <TextField
              size="small"
              type="number"
              value={priceOverrides[c.candidateId] ?? ''}
              onChange={(e) =>
                onPriceOverrideChange(c.candidateId, e.target.value)
              }
              disabled={submitting}
              placeholder={c.businessCurrency || businessCurrency}
              inputProps={{
                min: 0,
                step: 'any',
                'aria-label': t(
                  'business.urlImport.selectStep.localPriceAria',
                  'Price in {{currency}} for {{name}}',
                  { currency: c.businessCurrency || businessCurrency, name: c.name }
                ),
                'data-testid': `candidate-price-input-${c.candidateId}`,
              }}
              sx={{ width: 120 }}
            />
            <Typography
              variant="body2"
              sx={{
                fontWeight: 700,
                color: isIncluded ? 'success.dark' : 'primary.main',
                minWidth: 86,
                textAlign: 'right',
              }}
            >
              {breakdown
                ? money(
                    isIncluded ? breakdown.merchantNet : breakdown.buyerPrice,
                    c.businessCurrency
                  )
                : '—'}
            </Typography>
          </Stack>
        </Stack>
      );
    }

    return (
      <Stack
        direction="row"
        spacing={3}
        alignItems="center"
        sx={{ minWidth: { sm: 230 }, justifyContent: { sm: 'flex-end' } }}
      >
        <Typography
          variant="body2"
          sx={{ fontWeight: 600, minWidth: 96, textAlign: { sm: 'right' } }}
        >
          {effectivePrice != null
            ? money(effectivePrice, c.businessCurrency)
            : '—'}
        </Typography>
        <Typography
          variant="body2"
          sx={{
            fontWeight: 700,
            color: isIncluded ? 'success.dark' : 'primary.main',
            minWidth: 96,
            textAlign: { sm: 'right' },
          }}
        >
          {breakdown
            ? money(
                isIncluded ? breakdown.merchantNet : breakdown.buyerPrice,
                c.businessCurrency
              )
            : '—'}
        </Typography>
      </Stack>
    );
  };

  return (
    <Box>
      <Button
        startIcon={<BackIcon />}
        onClick={onBackToLink}
        disabled={submitting}
        sx={{ mb: 1.5, px: 1 }}
      >
        {t('business.urlImport.selectStep.backToLink', 'Back to link')}
      </Button>

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={1}
        sx={{ mb: 1.5 }}
      >
        <Box>
          <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
            {t(
              'business.urlImport.selectStep.title',
              'Choose products to add'
            )}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {locationName
              ? t(
                  'business.urlImport.selectStep.foundOnWithLocation',
                  'Found on {{host}} · {{location}}',
                  { host: sourceLabel, location: locationName }
                )
              : t(
                  'business.urlImport.selectStep.foundOn',
                  'Found on {{host}}',
                  { host: sourceLabel }
                )}
          </Typography>
        </Box>
        <Chip
          label={t(
            'business.urlImport.selectStep.countBadge',
            '{{count}} of {{max}} max',
            { count: session.candidates.length, max: maxProducts }
          )}
          color="primary"
          variant="outlined"
          size="small"
          data-testid="url-import-count-badge"
          sx={{ fontWeight: 600 }}
        />
      </Stack>

      <UrlImportStepBar currentStep={2} />

      {session.truncatedByCap && (
        <Alert
          severity="info"
          sx={{ mb: 2, borderRadius: 2 }}
          data-testid="url-import-cap-notice"
        >
          {t(
            'business.urlImport.selectStep.truncatedNotice',
            'Showing the first {{max}} products from {{total}} found on this page. To import others, paste a narrower collection or direct product link.',
            { max: maxProducts, total: session.totalFoundBeforeCap }
          )}
        </Alert>
      )}

      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', mb: 2 }}>
        {/* Select-all header row */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ px: 2, py: 1.25, bgcolor: 'background.paper' }}
        >
          <Stack direction="row" alignItems="center" spacing={1}>
            <Checkbox
              checked={allSelectableChecked}
              indeterminate={someSelectableChecked}
              disabled={selectableCandidates.length === 0 || submitting}
              onChange={(e) => onToggleSelectAll(e.target.checked)}
              inputProps={{
                'aria-label': t(
                  'business.urlImport.selectStep.selectAll',
                  'Select all new products'
                ),
                'data-testid': 'url-import-select-all',
              }}
            />
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {t(
                'business.urlImport.selectStep.selectAll',
                'Select all new products'
              )}
            </Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {duplicateCount > 0
              ? t(
                  'business.urlImport.selectStep.selectionSummaryWithDupes',
                  '{{selected}} selected · {{duplicates}} already in catalog',
                  { selected: selectedIds.length, duplicates: duplicateCount }
                )
              : t(
                  'business.urlImport.selectStep.selectionSummary',
                  '{{selected}} selected',
                  { selected: selectedIds.length }
                )}
          </Typography>
        </Stack>

        <Divider />

        {/* Column headers (desktop) */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{
            display: { xs: 'none', sm: 'flex' },
            px: 2.5,
            py: 1,
            bgcolor: 'action.hover',
          }}
        >
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, pl: 5 }}>
            {t('business.urlImport.selectStep.colProduct', 'Product')}
          </Typography>
          <Stack direction="row" spacing={3} sx={{ minWidth: 230, justifyContent: 'flex-end' }}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ fontWeight: 600, minWidth: 96, textAlign: 'right' }}
            >
              {isIncluded
                ? t('business.urlImport.selectStep.colBuyerPrice', 'Price buyers see')
                : t('business.urlImport.selectStep.colYourPrice', 'Your price')}
            </Typography>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ fontWeight: 600, minWidth: 96, textAlign: 'right' }}
            >
              {isIncluded
                ? t('business.urlImport.selectStep.colYouReceive', 'You receive')
                : t('business.urlImport.selectStep.colBuyersSee', 'Buyers will see')}
            </Typography>
          </Stack>
        </Stack>

        <Divider sx={{ display: { xs: 'none', sm: 'block' } }} />

        {/* Candidate rows */}
        {session.candidates.map((c, index) => {
          const isExactDup = c.duplicateStatus === 'exact';
          const isSimilar = c.duplicateStatus === 'similar';
          const isChecked = !isExactDup && selectedSet.has(c.candidateId);

          return (
            <React.Fragment key={c.candidateId}>
              {index > 0 && <Divider />}
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                alignItems={{ xs: 'stretch', sm: 'center' }}
                justifyContent="space-between"
                spacing={2}
                data-testid={`url-import-candidate-${c.candidateId}`}
                sx={{
                  px: 2,
                  py: 1.75,
                  bgcolor: isExactDup ? 'action.hover' : 'background.paper',
                  opacity: isExactDup ? 0.72 : 1,
                }}
              >
                <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ minWidth: 0, flex: 1 }}>
                  <Checkbox
                    checked={isChecked}
                    disabled={isExactDup || submitting}
                    onChange={() => onToggleCandidate(c.candidateId)}
                    sx={{ mt: 0.5 }}
                    inputProps={{
                      'aria-label': c.name,
                      'data-testid': `url-import-checkbox-${c.candidateId}`,
                    }}
                  />
                  <CandidateThumbnail
                    previewPath={c.previewPath}
                    alt={c.name}
                    businessId={businessId}
                    size={56}
                  />
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{
                        fontWeight: 700,
                        color: isExactDup ? 'text.secondary' : 'text.primary',
                      }}
                    >
                      {c.name}
                    </Typography>
                    {c.brand && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {c.brand}
                      </Typography>
                    )}
                    {c.description && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          mt: 0.25,
                        }}
                      >
                        {c.description}
                      </Typography>
                    )}
                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
                      {isExactDup && (
                        <Chip
                          size="small"
                          label={t(
                            'business.urlImport.selectStep.alreadyInCatalog',
                            'Already in your catalog'
                          )}
                          data-testid={`duplicate-exact-badge-${c.candidateId}`}
                          sx={{ height: 22, fontSize: '0.72rem', fontWeight: 600 }}
                        />
                      )}
                      {isSimilar && (
                        <Chip
                          size="small"
                          color="warning"
                          variant="outlined"
                          icon={<WarningIcon sx={{ fontSize: 14 }} />}
                          label={
                            c.existingItemName
                              ? t(
                                  'business.urlImport.selectStep.similarToItem',
                                  'Similar to "{{name}}"',
                                  { name: c.existingItemName }
                                )
                              : t(
                                  'business.urlImport.selectStep.similarItem',
                                  'Similar item in catalog'
                                )
                          }
                          data-testid={`duplicate-similar-badge-${c.candidateId}`}
                          sx={{ height: 22, fontSize: '0.72rem' }}
                        />
                      )}
                      {c.variantCount > 1 && (
                        <Chip
                          size="small"
                          variant="outlined"
                          label={t(
                            'business.urlImport.selectStep.variantsGrouped',
                            '{{count}} variants grouped',
                            { count: c.variantCount }
                          )}
                          sx={{ height: 22, fontSize: '0.72rem' }}
                        />
                      )}
                    </Stack>
                  </Box>
                </Stack>

                {renderPriceColumns(c)}
              </Stack>
            </React.Fragment>
          );
        })}
      </Paper>

      {/* Informational footnotes matching Mockup 2 */}
      <Stack spacing={0.75} sx={{ mb: 3 }}>
        {commissionPercent != null && (
          <Stack direction="row" spacing={1} alignItems="center">
            <InfoIcon fontSize="small" color="action" />
            <Typography variant="caption" color="text.secondary">
              {isIncluded
                ? t(
                    'business.urlImport.selectStep.commissionNoteIncluded',
                    "Imported prices are what buyers will see (Rendasua's {{pct}}% commission is deducted from your payout). You can edit them next.",
                    { pct: commissionPercent }
                  )
                : t(
                    'business.urlImport.selectStep.commissionNoteAdded',
                    "Imported prices are used as your prices, before Rendasua's {{pct}}% commission. You can edit them next.",
                    { pct: commissionPercent }
                  )}
            </Typography>
          </Stack>
        )}

        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          data-testid="url-import-no-ai-cleanup-note"
        >
          <InfoIcon fontSize="small" color="action" />
          <Typography variant="caption" color="text.secondary">
            {t(
              'business.urlImport.noAiCleanupNote',
              'Original product photos are kept as-is — AI cleanup isn’t available for URL imports'
            )}
          </Typography>
        </Stack>

        {session.removedIntraPageDuplicates > 0 && (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ pl: 3.5 }}
            data-testid="url-import-removed-dupes-note"
          >
            {t(
              'business.urlImport.selectStep.removedIntraPageDuplicates',
              '{{count}} repeated entries on this page were removed.',
              { count: session.removedIntraPageDuplicates }
            )}
          </Typography>
        )}
      </Stack>

      {enriching && (
        <Box
          role="status"
          aria-live="polite"
          data-testid="url-import-enriching"
          sx={{ mb: 2 }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
            {t(
              'business.urlImport.autofill.loading',
              'Filling in details for your selected products…'
            )}
          </Typography>
          <LinearProgress />
        </Box>
      )}

      <Stack
        direction={{ xs: 'column-reverse', sm: 'row' }}
        justifyContent="space-between"
        spacing={1.5}
      >
        <Button
          variant="outlined"
          onClick={onCancel}
          disabled={submitting}
          sx={{ minWidth: 120, borderRadius: 2 }}
        >
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button
          variant="contained"
          size="large"
          onClick={onContinue}
          disabled={selectedIds.length === 0 || submitting}
          data-testid="url-import-continue-btn"
          sx={{ minWidth: 220, fontWeight: 700, borderRadius: 2 }}
        >
          {t(
            'business.urlImport.selectStep.continueWithCount',
            'Continue with {{count}} selected',
            { count: selectedIds.length }
          )}
        </Button>
      </Stack>
    </Box>
  );
};

export default UrlImportSelectStep;
