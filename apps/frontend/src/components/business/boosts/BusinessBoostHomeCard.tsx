import CampaignOutlined from '@mui/icons-material/CampaignOutlined';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { BOOST_ACCENT } from './BoostParts';

/** Business Home: "Boost your business". Static card, no request. */
export const BusinessBoostHomeCard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Paper
      variant="outlined"
      data-testid="home-boost-card"
      sx={{ p: 2, mb: 2, borderRadius: 3, borderWidth: 1.5, borderColor: BOOST_ACCENT.main, bgcolor: BOOST_ACCENT.tint }}
    >
      <Stack direction="row" spacing={1} alignItems="center">
        <CampaignOutlined sx={{ color: BOOST_ACCENT.text }} />
        <Typography variant="h6" component="h2" sx={{ color: BOOST_ACCENT.text }}>
          {t('business.boosts.home.title', 'Boost your business')}
        </Typography>
      </Stack>
      <Typography variant="body2" sx={{ mt: 0.5 }}>
        {t('business.boosts.home.body', 'Show your store to more people nearby on Facebook.')}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
        <Button variant="contained" data-testid="home-boost-start" onClick={() => navigate('/business/boosts/new')}>
          {t('business.boosts.home.start', 'Get started')}
        </Button>
        <Button variant="text" data-testid="home-boost-list" onClick={() => navigate('/business/boosts')}>
          {t('business.boosts.home.myBoosts', 'My boosts')}
        </Button>
      </Box>
    </Paper>
  );
};

export default BusinessBoostHomeCard;
