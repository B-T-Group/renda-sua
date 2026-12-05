import { Box, Button, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { brandTokens } from '../../theme/brandTokens';

type Props = {
  views: number;
  likes: number;
};

/** Compact Home card: live reel views/likes and a link to My reels. */
const BusinessReelsPerformanceCta: React.FC<Props> = ({ views, likes }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const accent = brandTokens.cta.dark;

  return (
    <Box
      data-testid="home-reels-performance"
      sx={{
        p: 2,
        mb: 2,
        borderRadius: 2,
        border: 1,
        borderColor: brandTokens.cta.soft,
        bgcolor: brandTokens.cta.soft,
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mb: 2 }}>
        <Box
          component="img"
          src="/icons/reels-tab-brand.png"
          alt=""
          sx={{ width: 40, height: 40, objectFit: 'contain' }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" fontWeight={700}>
            {t(
              'business.dashboard.reelsPerformance.title',
              'Your reels are being watched'
            )}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t(
              'business.dashboard.reelsPerformance.body',
              '{{views}} views · {{likes}} likes across your live reels',
              { views, likes }
            )}
          </Typography>
        </Box>
      </Stack>
      <Button
        fullWidth
        variant="contained"
        disableElevation
        onClick={() => navigate('/business/reels/mine')}
        sx={{
          bgcolor: accent,
          color: brandTokens.cta.contrastText,
          fontWeight: 700,
          textTransform: 'none',
          '&:hover': { bgcolor: brandTokens.cta.main },
        }}
      >
        {t('business.dashboard.reelsPerformance.cta', 'My reels')}
      </Button>
    </Box>
  );
};

export default BusinessReelsPerformanceCta;
