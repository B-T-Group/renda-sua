import { Close, ShareOutlined } from '@mui/icons-material';
import { Button, Card, IconButton, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { swiftRadius } from '../../../theme/themeUtils';

export interface BusinessGoLiveCardProps {
  visible: boolean;
  mainInterest: 'sell_items' | 'rent_items' | 'both';
  onShare: () => void;
  onDismiss: () => void;
}

/** Small, dismissible Home notice once the store can accept orders. */
export const BusinessGoLiveCard: React.FC<BusinessGoLiveCardProps> = ({
  visible,
  mainInterest,
  onShare,
  onDismiss,
}) => {
  const { t } = useTranslation();
  if (!visible) return null;
  const isRental = mainInterest === 'rent_items';

  return (
    <Card
      variant="outlined"
      data-testid="home-go-live-card"
      sx={{ p: 2, mb: 1.5, borderRadius: swiftRadius.card, borderColor: 'success.main' }}
    >
      <Stack direction="row" alignItems="flex-start">
        <Typography variant="subtitle1" fontWeight={700} sx={{ flex: 1, pr: 1 }}>
          {t('business.goLive.title', 'Your store is live')}
        </Typography>
        <IconButton
          size="small"
          aria-label={t('common.dismiss', 'Dismiss')}
          data-testid="home-go-live-dismiss"
          onClick={onDismiss}
        >
          <Close fontSize="small" />
        </IconButton>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {isRental
          ? t(
              'business.goLive.bodyRental',
              'Customers can discover your rentals and request bookings.'
            )
          : t(
              'business.goLive.body',
              'Customers can discover your products and place orders.'
            )}
      </Typography>
      <Button
        variant="contained"
        size="small"
        startIcon={<ShareOutlined />}
        onClick={onShare}
        data-testid="home-go-live-share"
        sx={{ mt: 1.5, fontWeight: 700 }}
      >
        {t('business.goLive.ctaShare', 'Share my store')}
      </Button>
    </Card>
  );
};
