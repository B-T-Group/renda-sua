import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import { Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { BusinessVerificationStatus } from '../../../hooks/useBusinessVerification';
import { isOptionalIdVerificationDue } from '../../../utils/businessDashboardSetup';

export interface OptionalIdVerificationCardProps {
  status: BusinessVerificationStatus | null | undefined;
  onUploadId?: () => void;
  now?: Date;
}

const DISMISS_STORAGE_KEY = 'rendasua_optional_id_card_dismissed';

export const OptionalIdVerificationCard: React.FC<OptionalIdVerificationCardProps> = ({
  status,
  onUploadId,
  now,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed || !isOptionalIdVerificationDue(status, now)) {
    return null;
  }

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // ignore storage failures
    }
    setDismissed(true);
  };

  const handleUpload = () => {
    if (onUploadId) {
      onUploadId();
      return;
    }
    navigate('/documents');
  };

  return (
    <Card
      variant="outlined"
      data-testid="optional-id-verification-card"
      sx={{
        mb: 2.5,
        borderColor: '#F2D08A',
        borderWidth: 1.5,
        borderRadius: 2.5,
        bgcolor: '#FFFDF7',
      }}
    >
      <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
        <Stack direction="row" spacing={1.5} alignItems="flex-start">
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 2,
              bgcolor: '#EEF4FF',
              color: 'primary.main',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <BadgeOutlinedIcon fontSize="small" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              spacing={1}
            >
              <Typography variant="subtitle1" fontWeight={700}>
                {t('business.optionalId.title', 'Verify your ID')}
              </Typography>
              <Chip
                size="small"
                label={t('business.optionalId.badge', 'Optional')}
                sx={{
                  bgcolor: '#FEF3C7',
                  color: '#92400E',
                  fontWeight: 700,
                  fontSize: 11,
                }}
              />
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
              {t(
                'business.optionalId.description',
                'Upload your ID card to earn the Verified badge on your store.'
              )}
            </Typography>
            <Stack
              direction="row"
              spacing={0.75}
              alignItems="center"
              sx={{
                mt: 1.25,
                mb: 1.5,
                px: 1.25,
                py: 0.75,
                borderRadius: 1.5,
                bgcolor: '#E6F9F0',
                color: '#0B6B46',
              }}
            >
              <VerifiedOutlinedIcon sx={{ fontSize: 16, flexShrink: 0 }} />
              <Typography variant="caption" fontWeight={700} color="inherit">
                {t(
                  'business.optionalId.trustHint',
                  'Verified stores get more customer trust.'
                )}
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1.25} alignItems="center">
              <Button
                size="small"
                variant="contained"
                onClick={handleUpload}
                data-testid="optional-id-upload-cta"
                sx={{ textTransform: 'none', fontWeight: 700 }}
              >
                {t('business.optionalId.cta', 'Upload ID')}
              </Button>
              <Button
                size="small"
                variant="text"
                onClick={handleDismiss}
                data-testid="optional-id-later-cta"
                sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary' }}
              >
                {t('business.optionalId.later', 'Later')}
              </Button>
            </Stack>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
};
