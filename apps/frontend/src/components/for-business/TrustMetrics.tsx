import { CampaignOutlined, PaymentsOutlined, StorefrontOutlined, TimerOutlined } from '@mui/icons-material';
import { Box, Container, Grid, Typography, alpha } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { FB_ACCENT } from './forBusinessTheme';

/**
 * Honest value highlights under the hero. Replaces the old live-count strip
 * (small order counts) — no numbers, no customer names.
 */
const TrustMetrics: React.FC = () => {
  const { t } = useTranslation();
  const items = [
    {
      key: 'free',
      icon: <StorefrontOutlined />,
      title: t('forBusiness.highlights.free.title', 'Free to join'),
      desc: t('forBusiness.highlights.free.desc', 'No setup fee and no monthly subscription.'),
    },
    {
      key: 'price',
      icon: <PaymentsOutlined />,
      title: t('forBusiness.highlights.price.title', 'You set your price'),
      desc: t(
        'forBusiness.highlights.price.desc',
        'You keep 100% of the price you enter. Our commission is added on top for the customer.'
      ),
    },
    {
      key: 'setup',
      icon: <TimerOutlined />,
      title: t('forBusiness.highlights.setup.title', 'Online in minutes'),
      desc: t('forBusiness.highlights.setup.desc', 'Add a photo, let AI write the listing, and publish.'),
    },
    {
      key: 'promote',
      icon: <CampaignOutlined />,
      title: t('forBusiness.highlights.promote.title', 'Promote on Facebook & Instagram'),
      desc: t('forBusiness.highlights.promote.desc', 'Boost your store right from Rendasua.'),
    },
  ];

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 4, md: 5 } }}>
      <Grid container spacing={2}>
        {items.map((item) => (
          <Grid key={item.key} size={{ xs: 12, sm: 6, md: 3 }}>
            <Box
              sx={{
                height: '100%',
                p: 2.5,
                borderRadius: 3,
                border: '1.5px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                display: 'flex',
                gap: 1.5,
              }}
            >
              <Box
                aria-hidden
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: 2,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: alpha(FB_ACCENT, 0.1),
                  color: FB_ACCENT,
                }}
              >
                {item.icon}
              </Box>
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
                  {item.title}
                </Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                  {item.desc}
                </Typography>
              </Box>
            </Box>
          </Grid>
        ))}
      </Grid>
    </Container>
  );
};

export default TrustMetrics;
