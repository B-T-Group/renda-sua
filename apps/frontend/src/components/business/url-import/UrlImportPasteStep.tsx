import {
  ContentPaste as PasteIcon,
  InfoOutlined as InfoIcon,
  Link as LinkIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputAdornment,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { BusinessLocation } from '../../../hooks/useBusinessLocations';
import {
  MAX_URL_IMPORT_PRODUCTS,
  type UrlImportErrorCode,
} from '../../../utils/urlImport';

export interface UrlImportPasteStepProps {
  locations: BusinessLocation[];
  locationsLoading: boolean;
  locationId: string;
  onLocationChange: (id: string) => void;
  urlInput: string;
  onUrlChange: (val: string) => void;
  onScan: () => void;
  scanning: boolean;
  scanProgress: number;
  scanStage: string;
  onCancelScan: () => void;
  errorCode: UrlImportErrorCode | null;
  errorFallbackMessage: string | null;
  retryAfterSeconds?: number | null;
}

export function getUrlImportErrorMessage(
  t: (key: string, defaultValue: string, options?: Record<string, unknown>) => string,
  code: UrlImportErrorCode | null,
  fallback?: string | null,
  retryAfterSeconds?: number | null
): string {
  switch (code) {
    case 'INVALID_URL':
      return t(
        'business.urlImport.errors.INVALID_URL',
        'Please enter a valid web address starting with http:// or https://.'
      );
    case 'BLOCKED_URL':
      return t(
        'business.urlImport.errors.BLOCKED_URL',
        'This address cannot be scanned. Please use a public store or product link.'
      );
    case 'SITE_BLOCKED_FETCH':
      return t(
        'business.urlImport.errors.SITE_BLOCKED_FETCH',
        'This website blocked automatic scanning. Try a direct product link or add the item from photos instead.'
      );
    case 'FETCH_TIMEOUT':
      return t(
        'business.urlImport.errors.FETCH_TIMEOUT',
        'The website took too long to respond. Please try again or use a direct product link.'
      );
    case 'FETCH_FAILED':
      return t(
        'business.urlImport.errors.FETCH_FAILED',
        'We could not load this page. Check the link and make sure it opens without signing in.'
      );
    case 'RESPONSE_TOO_LARGE':
      return t(
        'business.urlImport.errors.RESPONSE_TOO_LARGE',
        'This page is too large to scan. Try a smaller collection or a single product page.'
      );
    case 'UNSUPPORTED_CONTENT_TYPE':
      return t(
        'business.urlImport.errors.UNSUPPORTED_CONTENT_TYPE',
        'This link does not point to a web page. Please paste a store or product page URL.'
      );
    case 'NO_PRODUCTS_FOUND':
      return t(
        'business.urlImport.errors.NO_PRODUCTS_FOUND',
        'No products were found on this page. Try a direct product link or add the item from photos instead.'
      );
    case 'RATE_LIMITED':
      if (
        typeof retryAfterSeconds === 'number' &&
        Number.isFinite(retryAfterSeconds) &&
        retryAfterSeconds > 0
      ) {
        const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
        return t(
          'business.urlImport.errors.RATE_LIMITED_RETRY',
          'You’ve scanned several links recently. Try again in about {{minutes}} min.',
          { minutes }
        );
      }
      return t(
        'business.urlImport.errors.RATE_LIMITED',
        'You have scanned several pages recently. Please wait a moment and try again.'
      );
    case 'SESSION_NOT_FOUND':
      return t(
        'business.urlImport.errors.SESSION_NOT_FOUND',
        'This import session expired. Please scan the link again.'
      );
    case 'SESSION_NOT_READY':
      return t(
        'business.urlImport.errors.SESSION_NOT_READY',
        'The page scan is still running. Please wait until it finishes.'
      );
    case 'IMAGE_DOWNLOAD_FAILED':
      return t(
        'business.urlImport.errors.IMAGE_DOWNLOAD_FAILED',
        'We could not download the product photo from this site.'
      );
    case 'IMAGE_INVALID_FORMAT':
      return t(
        'business.urlImport.errors.IMAGE_INVALID_FORMAT',
        'The product photo format is not supported.'
      );
    case 'CREATE_FAILED':
      return t(
        'business.urlImport.errors.CREATE_FAILED',
        'Could not create this product draft. Please try again.'
      );
    default:
      return (
        fallback ||
        t(
          'business.urlImport.errors.generic',
          'Something went wrong while scanning this page. Please try again.'
        )
      );
  }
}

function getScanStageLabel(
  t: (key: string, defaultValue: string) => string,
  stage: string
): string {
  switch (stage) {
    case 'fetching':
      return t('business.urlImport.stages.fetching', 'Loading web page…');
    case 'extracting':
      return t(
        'business.urlImport.stages.extracting',
        'Finding products and details…'
      );
    case 'deduplicating':
      return t(
        'business.urlImport.stages.deduplicating',
        'Checking your catalog for duplicates…'
      );
    default:
      return t(
        'business.urlImport.stages.scanning',
        'Scanning page for products…'
      );
  }
}

const UrlImportPasteStep: React.FC<UrlImportPasteStepProps> = ({
  locations,
  locationsLoading,
  locationId,
  onLocationChange,
  urlInput,
  onUrlChange,
  onScan,
  scanning,
  scanProgress,
  scanStage,
  onCancelScan,
  errorCode,
  errorFallbackMessage,
  retryAfterSeconds,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handlePaste = async () => {
    try {
      if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text) onUrlChange(text.trim());
      }
    } catch {
      // Clipboard permission denied — user can paste manually via Ctrl/Cmd+V
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanning) onScan();
  };

  const showPhotoFallback =
    errorCode === 'SITE_BLOCKED_FETCH' || errorCode === 'NO_PRODUCTS_FOUND';

  return (
    <Paper
      component="form"
      onSubmit={handleSubmit}
      variant="outlined"
      sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 3 }}
    >
      <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>
        {t(
          'business.urlImport.pasteStep.cardTitle',
          'Import products from a web page'
        )}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t(
          'business.urlImport.pasteStep.cardSubtitle',
          'Paste a link below. Nothing is published until you review it.'
        )}
      </Typography>

      {locations.length > 0 && (
        <FormControl fullWidth size="small" sx={{ mb: 2.5 }}>
          <InputLabel id="url-import-location-label">
            {t('business.urlImport.pasteStep.addToStore', 'Add to store')}
          </InputLabel>
          <Select
            labelId="url-import-location-label"
            label={t('business.urlImport.pasteStep.addToStore', 'Add to store')}
            value={locationId}
            onChange={(e) => onLocationChange(e.target.value)}
            disabled={scanning || locationsLoading}
            data-testid="url-import-location-select"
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

      <Typography
        variant="subtitle2"
        component="label"
        htmlFor="url-import-input"
        sx={{ display: 'block', fontWeight: 600, mb: 1 }}
      >
        {t('business.urlImport.pasteStep.linkLabel', 'Web page link')}
      </Typography>

      <TextField
        id="url-import-input"
        fullWidth
        value={urlInput}
        onChange={(e) => onUrlChange(e.target.value)}
        placeholder={t(
          'business.urlImport.pasteStep.placeholder',
          'https://yourstore.com/collections/new-arrivals'
        )}
        disabled={scanning}
        autoComplete="off"
        inputProps={{
          'data-testid': 'url-import-input',
          inputMode: 'url',
        }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <LinkIcon color="action" fontSize="small" />
            </InputAdornment>
          ),
          endAdornment: (
            <InputAdornment position="end">
              <Button
                size="small"
                variant="text"
                onClick={() => void handlePaste()}
                disabled={scanning}
                startIcon={<PasteIcon fontSize="small" />}
                data-testid="url-import-paste-btn"
              >
                {t('business.urlImport.pasteStep.paste', 'Paste')}
              </Button>
            </InputAdornment>
          ),
        }}
        sx={{ mb: 2 }}
      />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          gap: 1.5,
          mb: 2.5,
        }}
      >
        <Box
          sx={{
            p: 1.5,
            borderRadius: 2,
            bgcolor: 'action.hover',
          }}
        >
          <Typography variant="caption" sx={{ fontWeight: 700, display: 'block' }}>
            {t(
              'business.urlImport.pasteStep.exampleSingleTitle',
              'Single product'
            )}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ wordBreak: 'break-all' }}
          >
            yourstore.com/products/leather-tote
          </Typography>
        </Box>
        <Box
          sx={{
            p: 1.5,
            borderRadius: 2,
            bgcolor: 'action.hover',
          }}
        >
          <Typography variant="caption" sx={{ fontWeight: 700, display: 'block' }}>
            {t(
              'business.urlImport.pasteStep.exampleCollectionTitle',
              'Collection or store page'
            )}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ wordBreak: 'break-all' }}
          >
            yourstore.com/collections/new-arrivals
          </Typography>
        </Box>
      </Box>

      <Stack
        direction="row"
        spacing={1}
        alignItems="flex-start"
        sx={{ mb: 2.5 }}
      >
        <InfoIcon
          fontSize="small"
          color="action"
          sx={{ mt: 0.2, flexShrink: 0 }}
        />
        <Typography variant="caption" color="text.secondary">
          {t(
            'business.urlImport.pasteStep.limitNote',
            'Up to {{max}} products per page. Use a public page and only import products you have permission to sell.',
            { max: MAX_URL_IMPORT_PRODUCTS }
          )}
        </Typography>
      </Stack>

      {(errorCode || errorFallbackMessage) && (
        <Alert
          severity="error"
          data-testid="url-import-error-alert"
          sx={{ mb: 2.5 }}
          action={
            showPhotoFallback ? (
              <Button
                color="inherit"
                size="small"
                onClick={() =>
                  navigate(
                    locationId
                      ? `/business/items/add-from-image?location=${encodeURIComponent(locationId)}`
                      : '/business/items/add-from-image'
                  )
                }
              >
                {t('business.urlImport.chooser.fromPhotos', 'Add from photos')}
              </Button>
            ) : undefined
          }
        >
          {getUrlImportErrorMessage(t, errorCode, errorFallbackMessage, retryAfterSeconds)}
        </Alert>
      )}

      {scanning ? (
        <Box
          data-testid="url-import-scanning-progress"
          sx={{
            p: 2,
            borderRadius: 2,
            bgcolor: 'rgba(10, 79, 181, 0.04)',
            border: 1,
            borderColor: 'divider',
          }}
        >
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mb: 1 }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {getScanStageLabel(t, scanStage)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {Math.max(5, Math.min(99, Math.round(scanProgress)))}%
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={Math.max(5, Math.min(99, scanProgress))}
            sx={{ height: 6, borderRadius: 3, mb: 1.5 }}
          />
          <Button size="small" variant="text" onClick={onCancelScan}>
            {t('common.cancel', 'Cancel')}
          </Button>
        </Box>
      ) : (
        <Button
          type="submit"
          variant="contained"
          size="large"
          fullWidth
          startIcon={<SearchIcon />}
          disabled={!urlInput.trim()}
          data-testid="url-import-scan-btn"
          sx={{ py: 1.25, fontWeight: 700, borderRadius: 2 }}
        >
          {t('business.urlImport.pasteStep.scanButton', 'Scan page')}
        </Button>
      )}
    </Paper>
  );
};

export default UrlImportPasteStep;
