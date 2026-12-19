import { CheckCircleOutline, RestaurantOutlined, StorefrontOutlined } from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useMarket } from '../../hooks/useMarket';
import { usePublicBusinessPricing } from '../../hooks/usePublicBusinessPricing';
import SectionShell from './SectionShell';

const PricingSection: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { selectedMarket, hydrated } = useMarket();
  const { pricing, loading } = usePublicBusinessPricing(
    hydrated ? selectedMarket?.countryCode ?? null : null
  );

  const marketLabel = selectedMarket?.name || selectedMarket?.countryCode || '';
  const itemPercent =
    pricing?.itemCommissionPercent ??
    pricing?.plans.find((p) => p.id === 'STANDARD')?.commissionPercent ??
    null;
  const restaurantPercent = pricing?.restaurantCommissionPercent ?? 5;

  const cards = [
    {
      id: 'items',
      icon: <StorefrontOutlined sx={{ fontSize: 28, color: 'primary.main' }} />,
      title: t('forBusiness.plans.items.title', 'Shops & Retail Items'),
      rate: itemPercent,
      accent: 'primary.main',
      description: t(
        'forBusiness.plans.items.description',
        'Flat commission added to your listed item price across delivery, pickup, and in-store orders.'
      ),
      bullets: [
        t('forBusiness.plans.items.bullet1', 'No monthly subscription or setup fees'),
        t('forBusiness.plans.items.bullet2', 'You keep 100% of your listed business price'),
        t('forBusiness.plans.items.bullet3', 'Every business starts on Standard and grows automatically with sales'),
      ],
    },
    {
      id: 'restaurants',
      icon: <RestaurantOutlined sx={{ fontSize: 28, color: 'success.main' }} />,
      title: t('forBusiness.plans.restaurants.title', 'Restaurants & Food'),
      rate: restaurantPercent,
      accent: 'success.main',
      description: t(
        'forBusiness.plans.restaurants.description',
        'One low flat rate on every menu item sold from a restaurant location — delivery, pickup, or eat-in.'
      ),
      bullets: [
        t('forBusiness.plans.restaurants.bullet1', 'Applies to all menu items including drinks and sides'),
        t('forBusiness.plans.restaurants.bullet2', 'Same rate for delivery, pickup, and table orders'),
        t('forBusiness.plans.restaurants.bullet3', 'Automatic payouts and instant order notifications'),
      ],
    },
  ];

  return (
    <SectionShell
      id="pricing"
      title={t('forBusiness.plans.title', 'Simple, transparent commission')}
      subtitle={
        marketLabel
          ? t(
              'forBusiness.plans.subtitleForMarket',
              'Rates for {{market}}. Every business starts on Standard for free and grows automatically based on sales — no paid tiers or subscriptions.',
              { market: marketLabel }
            )
          : t(
              'forBusiness.plans.subtitle',
              'Every business starts on Standard for free and grows automatically based on sales — no paid tiers or subscriptions.'
            )
      }
      maxWidth="md"
    >
      <Grid container spacing={3} justifyContent="center">
        {cards.map((card) => (
          <Grid size={{ xs: 12, sm: 6 }} key={card.id}>
            <Card
              elevation={0}
              sx={{
                height: '100%',
                borderRadius: 3,
                border: '1.5px solid',
                borderColor: 'divider',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <CardContent sx={{ p: 3, flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between">
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                    {card.icon}
                    <Typography variant="h6" fontWeight={700}>
                      {card.title}
                    </Typography>
                  </Box>
                  <Chip
                    size="small"
                    label={t('forBusiness.plans.standardBadge', 'Standard')}
                    color="primary"
                    variant="outlined"
                  />
                </Stack>

                <Box>
                  {loading && card.rate == null ? (
                    <Skeleton width={120} height={48} />
                  ) : (
                    <Stack direction="row" alignItems="baseline" spacing={1}>
                      <Typography variant="h3" fontWeight={800} sx={{ color: card.accent }}>
                        {card.rate != null ? `${card.rate}%` : '—'}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {t('forBusiness.plans.perSale', 'commission per sale')}
                      </Typography>
                    </Stack>
                  )}
                </Box>

                <Typography variant="body2" color="text.secondary">
                  {card.description}
                </Typography>

                <Stack spacing={1} sx={{ mt: 'auto', pt: 1 }}>
                  {card.bullets.map((bullet, idx) => (
                    <Stack key={idx} direction="row" spacing={1} alignItems="flex-start">
                      <CheckCircleOutline sx={{ fontSize: 18, color: card.accent, mt: 0.25 }} />
                      <Typography variant="body2">{bullet}</Typography>
                    </Stack>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Box sx={{ textAlign: 'center', mt: 4 }}>
        <Button
          variant="contained"
          size="large"
          onClick={() => navigate('/signup?persona=business')}
          sx={{ fontWeight: 700, px: 4 }}
        >
          {t('forBusiness.plans.cta', 'Create your store for free')}
        </Button>
      </Box>
    </SectionShell>
  );
};

export default PricingSection;
