import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { brandTokens } from '../../../../theme/brandTokens';
import { SUPPORTED_IMAGE_ACCEPT } from '../../../../constants/supportedImageFormats';
import type { DraftSuggestionsView } from '../../../../utils/draftSuggestions';
import {
  PHOTO_QUALITY_COPY,
  deriveUnifiedPhotoWarnings,
  type PhotoQualityWarning,
} from '../../../../utils/photoQuality';

export interface PhotoQualityWarningCardProps {
  view: DraftSuggestionsView | null;
  replacingId?: string | null;
  disabled?: boolean;
  onReplace: (warning: PhotoQualityWarning, file: File) => void;
}

/** Inline, non-blocking warnings from the server's photo check. */
const PhotoQualityWarningCard: React.FC<PhotoQualityWarningCardProps> = ({
  view,
  replacingId,
  disabled,
  onReplace,
}) => {
  const { t } = useTranslation();
  const [kept, setKept] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<PhotoQualityWarning | null>(null);
  const warnings = useMemo(() => deriveUnifiedPhotoWarnings(view, kept), [view, kept]);
  if (!warnings.length) return null;
  const locked = disabled || !!replacingId;

  return (
    <Stack spacing={1} data-testid="photo-quality-warnings">
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={SUPPORTED_IMAGE_ACCEPT}
        data-testid="photo-quality-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && targetRef.current) onReplace(targetRef.current, file);
        }}
      />
      {warnings.map((w) => {
        const isReplace = w.kind === 'replace_required';
        const title = isReplace
          ? t(
              'business.onboarding.firstSale.draftSuggestions.replacePhotoTitle',
              'Use a clearer photo to get approved faster'
            )
          : t('photoQuality.title', 'Check this photo');
        const body = isReplace
          ? t(
              'business.onboarding.firstSale.draftSuggestions.replacePhotoBody',
              'Show the whole product, well lit, on a plain background.'
            )
          : t(`photoQuality.${w.issue}`, PHOTO_QUALITY_COPY[w.issue]);
        const target: PhotoQualityWarning = {
          imageId: w.imageId,
          imageUrl: w.imageUrl,
          isMain: w.isMain,
          issue: isReplace ? 'blurry' : w.issue,
        };
        return (
          <Alert
            key={w.imageId}
            severity="warning"
            icon={false}
            data-testid={`photo-quality-${w.imageId}`}
            sx={{
              bgcolor: brandTokens.warning.soft,
              color: 'text.primary',
              borderLeftColor: brandTokens.warning.main,
            }}
          >
            <Stack direction="row" spacing={1.5} alignItems="flex-start">
              {w.imageUrl ? (
                <Box
                  component="img"
                  src={w.imageUrl}
                  alt=""
                  sx={{ width: 72, height: 72, borderRadius: 1, objectFit: 'cover', flexShrink: 0 }}
                />
              ) : null}
              <Box>
                <Typography variant="subtitle2" fontWeight={600} color="text.primary">
                  {title}
                </Typography>
                <Typography variant="body2" fontWeight={400} sx={{ color: brandTokens.text.secondary }}>
                  {body}
                </Typography>
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                  <Button
                    size="small"
                    variant="contained"
                    color="primary"
                    disabled={locked}
                    startIcon={replacingId === w.imageId ? <CircularProgress size={14} color="inherit" /> : undefined}
                    onClick={() => {
                      targetRef.current = target;
                      inputRef.current?.click();
                    }}
                  >
                    {t(
                      'business.onboarding.firstSale.draftSuggestions.replacePhoto',
                      'Replace photo'
                    )}
                  </Button>
                  <Button
                    size="small"
                    color="inherit"
                    disabled={locked}
                    onClick={() => setKept((prev) => [...prev, w.imageId])}
                  >
                    {t('photoQuality.useAnyway', 'Use anyway')}
                  </Button>
                </Stack>
              </Box>
            </Stack>
          </Alert>
        );
      })}
    </Stack>
  );
};

export default PhotoQualityWarningCard;
