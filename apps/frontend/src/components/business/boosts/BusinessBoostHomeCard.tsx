import CampaignOutlined from '@mui/icons-material/CampaignOutlined';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { shouldSuggestBoost, type BoostEligibility } from '../../../utils/boostEligibility';
import { BOOST_ACCENT } from './BoostParts';

/** Business Home: "Boost your business". Uses the eligibility already loaded with Home; no request. */
export const BusinessBoostHomeCard: React.FC<{ eligibility?: BoostEligibility | null }> = ({ eligibility }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  if (!eligibility) return null;

  // An ineligible business can still manage boosts it already has (pause, cancel, refund).
  if (!eligibility.eligible) {
    if (!eligibility.hasExistingBoosts) return null;
    return (
      <Box sx={{ mb: 2 }}>
        <Button variant="text" data-testid="home-boost-history" onClick={() => navigate('/business/boosts')}>
          {t('business.boosts.home.myBoosts', 'My boosts')}
        </Button>
      </Box>
    );
  }

  const suggest = shouldSuggestBoost(eligibility);
  return (
    <Paper
      variant="outlined"
      data-testid={suggest ? 'home-boost-nudge' : 'home-boost-card'}
      sx={{
        p: suggest ? 3 : 2,
        mb: 2,
        mt: suggest ? 1 : 0,
        borderRadius: 3,
        borderWidth: suggest ? 2 : 1.5,
        borderColor: BOOST_ACCENT.main,
        bgcolor: BOOST_ACCENT.tint,
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center">
        <CampaignOutlined sx={{ color: BOOST_ACCENT.text }} />
        <Typography variant={suggest ? 'h5' : 'h6'} component="h2" sx={{ color: BOOST_ACCENT.text }}>
          {suggest
            ? eligibility.lastSaleAt
              ? t('business.boosts.eligibility.nudgeTitle', 'No sales in the last 15 days')
              : t('business.boosts.eligibility.nudgeTitleNever', 'Help shoppers discover your store')
            : t('business.boosts.home.title', 'Boost your business')}
        </Typography>
      </Stack>
      <Typography variant="body2" sx={{ mt: suggest ? 1 : 0.5 }}>
        {suggest
          ? t('business.boosts.eligibility.nudgeBody', 'Promote your business to get more eyeballs on your store. Your ad shows your products to more shoppers near you on Facebook, which can bring more visits and more orders.')
          : t('business.boosts.home.body', 'Show your store to more people nearby on Facebook.')}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
        <Button variant="contained" size={suggest ? 'large' : 'medium'} data-testid="home-boost-start" onClick={() => navigate('/business/boosts/new')}>
          {suggest
            ? t('business.boosts.eligibility.nudgeCta', 'Promote my business')
            : t('business.boosts.home.start', 'Get started')}
        </Button>
        <Button variant="text" data-testid="home-boost-list" onClick={() => navigate('/business/boosts')}>
          {t('business.boosts.home.myBoosts', 'My boosts')}
        </Button>
      </Box>
    </Paper>
  );
};

export default BusinessBoostHomeCard;
