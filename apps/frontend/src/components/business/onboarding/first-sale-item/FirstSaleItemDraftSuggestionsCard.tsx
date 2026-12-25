import { AutoFixHigh as AutoFixIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { UseDraftSuggestionsResult } from '../../../../hooks/useDraftSuggestions';
import { deriveDraftSuggestionItems } from '../../../../utils/draftSuggestions';

export interface FirstSaleItemDraftSuggestionsCardProps {
  draftSuggestions: UseDraftSuggestionsResult;
  /** Current draft title; a suggested title identical to it is hidden. */
  currentTitle?: string | null;
  /** Current draft description; a suggested description identical to it is hidden. */
  currentDescription?: string | null;
}

const FirstSaleItemDraftSuggestionsCard: React.FC<
  FirstSaleItemDraftSuggestionsCardProps
> = ({ draftSuggestions, currentTitle, currentDescription }) => {
  const { t } = useTranslation();
  const {
    view,
    busyKey,
    error,
    applyField,
    dismissSuggestion,
    startCleanup,
    acceptCleanedPhoto,
    rejectCleanedPhoto,
  } = draftSuggestions;
  const derived = useMemo(
    () =>
      deriveDraftSuggestionItems(view, {
        title: currentTitle,
        description: currentDescription,
      }),
    [view, currentTitle, currentDescription]
  );

  if (!derived.hasAnyContent) {
    return null;
  }

  const isBusy = Boolean(busyKey);

  return (
    <Paper
      variant="outlined"
      data-testid="draft-suggestions-card"
      sx={{ p: 2, borderRadius: 2 }}
    >
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} alignItems="center">
          <AutoFixIcon color="primary" fontSize="small" />
          <Typography variant="subtitle1" fontWeight={600}>
            {t(
              'business.onboarding.firstSale.draftSuggestions.title',
              'Suggestions before you publish'
            )}
          </Typography>
        </Stack>

        {error ? (
          <Alert severity="error" data-testid="draft-suggestions-error">
            {error}
          </Alert>
        ) : null}

        {derived.replaceRequiredActions.map((act) => (
          <Alert
            key={`replace-${act.imageId}`}
            severity="warning"
            data-testid={`draft-suggestion-replace-${act.imageId}`}
          >
            <Typography variant="subtitle2" fontWeight={600}>
              {t(
                'business.onboarding.firstSale.draftSuggestions.replacePhotoTitle',
                'Replace photo for instant approval'
              )}
            </Typography>
            <Typography variant="body2">
              {act.note?.trim() ||
                t(
                  'business.onboarding.firstSale.draftSuggestions.replacePhotoBody',
                  'This photo needs to be replaced before the listing can be approved automatically.'
                )}
            </Typography>
          </Alert>
        ))}

        {derived.pendingTitle ? (
          <Box
            data-testid="draft-suggestion-title"
            sx={{
              p: 1.5,
              borderRadius: 1.5,
              bgcolor: 'action.hover',
            }}
          >
            <Typography variant="caption" color="text.secondary">
              {t(
                'business.onboarding.firstSale.draftSuggestions.proposedTitle',
                'Suggested title'
              )}
            </Typography>
            <Typography variant="body1" fontWeight={600} sx={{ mt: 0.25 }}>
              {derived.pendingTitle}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <Button
                size="small"
                variant="contained"
                data-testid="draft-suggestion-apply-title"
                disabled={isBusy}
                onClick={() => void applyField('title')}
              >
                {t(
                  'business.onboarding.firstSale.draftSuggestions.apply',
                  'Apply'
                )}
              </Button>
              <Button
                size="small"
                variant="text"
                data-testid="draft-suggestion-dismiss-title"
                disabled={isBusy}
                onClick={() => void dismissSuggestion('title')}
              >
                {t(
                  'business.onboarding.firstSale.draftSuggestions.dismiss',
                  'Dismiss'
                )}
              </Button>
            </Stack>
          </Box>
        ) : null}

        {derived.pendingDescription ? (
          <Box
            data-testid="draft-suggestion-description"
            sx={{
              p: 1.5,
              borderRadius: 1.5,
              bgcolor: 'action.hover',
            }}
          >
            <Typography variant="caption" color="text.secondary">
              {t(
                'business.onboarding.firstSale.draftSuggestions.proposedDescription',
                'Suggested description'
              )}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.25 }}>
              {derived.pendingDescription}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <Button
                size="small"
                variant="contained"
                data-testid="draft-suggestion-apply-description"
                disabled={isBusy}
                onClick={() => void applyField('description')}
              >
                {t(
                  'business.onboarding.firstSale.draftSuggestions.apply',
                  'Apply'
                )}
              </Button>
              <Button
                size="small"
                variant="text"
                data-testid="draft-suggestion-dismiss-description"
                disabled={isBusy}
                onClick={() => void dismissSuggestion('description')}
              >
                {t(
                  'business.onboarding.firstSale.draftSuggestions.dismiss',
                  'Dismiss'
                )}
              </Button>
            </Stack>
          </Box>
        ) : null}

        {derived.pendingCleanupActions.map((act) => (
          <Box
            key={`cleanup-${act.imageId}`}
            data-testid={`draft-suggestion-cleanup-${act.imageId}`}
            sx={{
              p: 1.5,
              borderRadius: 1.5,
              bgcolor: 'action.hover',
            }}
          >
            <Typography variant="caption" color="text.secondary">
              {t(
                'business.onboarding.firstSale.draftSuggestions.cleanupPhotoTitle',
                'Optional photo cleanup'
              )}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.25 }}>
              {act.note?.trim() ||
                t(
                  'business.onboarding.firstSale.draftSuggestions.cleanupPhotoBody',
                  'Clean up the background and lighting on this photo (optional, uses an AI token).'
                )}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <Button
                size="small"
                variant="outlined"
                data-testid={`draft-suggestion-start-cleanup-${act.imageId}`}
                disabled={isBusy}
                onClick={() => void startCleanup(act.imageId)}
              >
                {t(
                  'business.onboarding.firstSale.draftSuggestions.cleanPhotoOptional',
                  'Clean photo (optional)'
                )}
              </Button>
              <Button
                size="small"
                variant="text"
                data-testid={`draft-suggestion-dismiss-cleanup-${act.imageId}`}
                disabled={isBusy}
                onClick={() => void dismissSuggestion('image', act.imageId)}
              >
                {t(
                  'business.onboarding.firstSale.draftSuggestions.dismiss',
                  'Dismiss'
                )}
              </Button>
            </Stack>
          </Box>
        ))}

        {derived.readyCleanedPhotos.map((photo) => (
          <Box
            key={photo.resultId}
            data-testid={`draft-ready-cleaned-${photo.resultId}`}
            sx={{
              p: 1.5,
              borderRadius: 1.5,
              bgcolor: 'action.hover',
            }}
          >
            <Typography variant="subtitle2" fontWeight={600}>
              {t(
                'business.onboarding.firstSale.draftSuggestions.cleanedPhotoReady',
                'Cleaned photo ready'
              )}
            </Typography>
            <Stack direction="row" spacing={1.5} sx={{ mt: 1 }}>
              {photo.originalImageUrl ? (
                <Box sx={{ flex: 1, textAlign: 'center' }}>
                  <Box
                    component="img"
                    src={photo.originalImageUrl}
                    alt={t(
                      'business.onboarding.firstSale.draftSuggestions.originalLabel',
                      'Original'
                    )}
                    sx={{
                      width: '100%',
                      maxHeight: 140,
                      objectFit: 'cover',
                      borderRadius: 1,
                    }}
                  />
                  <Typography variant="caption" color="text.secondary">
                    {t(
                      'business.onboarding.firstSale.draftSuggestions.originalLabel',
                      'Original'
                    )}
                  </Typography>
                </Box>
              ) : null}
              {photo.cleanedImageUrl ? (
                <Box sx={{ flex: 1, textAlign: 'center' }}>
                  <Box
                    component="img"
                    src={photo.cleanedImageUrl}
                    alt={t(
                      'business.onboarding.firstSale.draftSuggestions.cleanedLabel',
                      'Cleaned'
                    )}
                    sx={{
                      width: '100%',
                      maxHeight: 140,
                      objectFit: 'cover',
                      borderRadius: 1,
                    }}
                  />
                  <Typography variant="caption" color="primary.main">
                    {t(
                      'business.onboarding.firstSale.draftSuggestions.cleanedLabel',
                      'Cleaned'
                    )}
                  </Typography>
                </Box>
              ) : null}
            </Stack>
            <Stack direction="row" spacing={1} sx={{ mt: 1.25 }}>
              <Button
                size="small"
                variant="contained"
                data-testid={`draft-ready-accept-${photo.resultId}`}
                disabled={isBusy}
                onClick={() => void acceptCleanedPhoto(photo)}
              >
                {t(
                  'business.onboarding.firstSale.draftSuggestions.useCleanedPhoto',
                  'Use cleaned photo'
                )}
              </Button>
              <Button
                size="small"
                variant="outlined"
                data-testid={`draft-ready-reject-${photo.resultId}`}
                disabled={isBusy}
                onClick={() => void rejectCleanedPhoto(photo)}
              >
                {t(
                  'business.onboarding.firstSale.draftSuggestions.keepOriginal',
                  'Keep original'
                )}
              </Button>
            </Stack>
          </Box>
        ))}

        {derived.openCleanupJobStatus ? (
          <Stack
            direction="row"
            spacing={1.25}
            alignItems="center"
            data-testid="draft-cleanup-running-status"
            sx={{ p: 1.25, borderRadius: 1.5, bgcolor: 'action.hover' }}
          >
            <CircularProgress size={16} />
            <Typography variant="body2" color="text.secondary">
              {t(
                'business.onboarding.firstSale.draftSuggestions.cleanupRunning',
                'Photo cleanup is still running. You can publish now and your listing will finish automatically once it’s done.'
              )}
            </Typography>
          </Stack>
        ) : null}
      </Stack>
    </Paper>
  );
};

export default FirstSaleItemDraftSuggestionsCard;
