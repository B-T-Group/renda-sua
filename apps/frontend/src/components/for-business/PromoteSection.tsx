import {
  CampaignOutlined,
  InsightsOutlined,
  TrendingUpOutlined,
  VisibilityOutlined,
} from '@mui/icons-material';
import { Box, Chip, Grid, Stack, Typography, alpha } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import SectionCTA from './SectionCTA';
import SectionShell from './SectionShell';
import { FB_ACCENT } from './forBusinessTheme';

/** "Promote your business" highlight (Samuel, 2026-12-20). */
const PromoteSection: React.FC = () => {
  const { t } = useTranslation();
  const benefits = [
    {
      key: 'reach',
      icon: <VisibilityOutlined />,
      title: t('forBusiness.promote.reach.title', 'Get more eyes on your listings'),
      desc: t(
        'forBusiness.promote.reach.desc',
        'Reach local shoppers on Facebook and Instagram with ads that lead straight to your store.'
      ),
    },
    {
      key: 'sales',
      icon: <TrendingUpOutlined />,
      title: t('forBusiness.promote.sales.title', 'Bring in more customers and more sales'),
      desc: t(
        'forBusiness.promote.sales.desc',
        'Put your best products in front of new people near you, and turn that attention into orders.'
      ),
    },
    {
      key: 'insights',
      icon: <InsightsOutlined />,
      title: t('forBusiness.promote.insights.title', 'See which items attract customers most'),
      desc: t(
        'forBusiness.promote.insights.desc',
        'Boost insights show your views and your most-viewed items, so you know what to promote next.'
      ),
    },
  ];

  return (
    <SectionShell
      id="promote"
      title={t('forBusiness.promote.title', 'Promote your business')}
      subtitle={t(
        'forBusiness.promote.subtitle',
        'Advertise your store on Facebook and Instagram directly from Rendasua — no ads manager needed.'
      )}
    >
      <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
        <Chip
          icon={<CampaignOutlined />}
          label={t('forBusiness.promote.badge', 'Built-in advertising')}
          sx={{
            fontWeight: 700,
            color: FB_ACCENT,
            bgcolor: alpha(FB_ACCENT, 0.1),
            '& .MuiChip-icon': { color: FB_ACCENT },
          }}
        />
      </Box>
      <Grid container spacing={2.5}>
        {benefits.map((b) => (
          <Grid key={b.key} size={{ xs: 12, md: 4 }}>
            <Stack
              spacing={1.5}
              sx={{
                height: '100%',
                p: 3,
                borderRadius: 3,
                bgcolor: 'background.paper',
                border: '1.5px solid',
                borderColor: alpha(FB_ACCENT, 0.25),
              }}
            >
              <Box
                aria-hidden
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: FB_ACCENT,
                  color: '#fff',
                }}
              >
                {b.icon}
              </Box>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {b.title}
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
                {b.desc}
              </Typography>
            </Stack>
          </Grid>
        ))}
      </Grid>
      <SectionCTA
        ctaLocation="promote"
        primaryLabel={t('forBusiness.cta.primary', 'Create my store for free')}
      />
    </SectionShell>
  );
};

export default PromoteSection;
