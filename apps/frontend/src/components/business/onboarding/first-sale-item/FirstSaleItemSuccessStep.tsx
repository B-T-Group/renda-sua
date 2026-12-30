import { CheckCircle as CheckIcon } from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../../../contexts/UserProfileContext';
import { isPublishApproved } from '../../../../utils/draftSuggestions';
import type { CreatedSaleItemSummary } from './FirstSaleItemCreateStep';
import ProductEnrichmentNudge from './ProductEnrichmentNudge';
import type { SaleItemFromImageIntent } from './saleItemFromImageIntent';

interface FirstSaleItemSuccessStepProps {
  item: CreatedSaleItemSummary;
  intent?: SaleItemFromImageIntent;
  locationName?: string;
  savedAsDraft?: boolean;
  initialLocationId?: string;
  photoCount?: number;
}

const scaleIn = {
  '@keyframes scaleIn': {
    from: { transform: 'scale(0.4)', opacity: 0 },
    to: { transform: 'scale(1)', opacity: 1 },
  },
};

const FirstSaleItemSuccessStep: React.FC<FirstSaleItemSuccessStepProps> = ({
  item,
  intent = 'first',
  locationName,
  savedAsDraft = false,
  initialLocationId,
  photoCount = 1,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { profile } = useUserProfileContext();
  const isFirst = intent === 'first';
  const itemsPath = initialLocationId
    ? `/business/items?location=${encodeURIComponent(initialLocationId)}`
    : '/business/items';
  const addAnotherPath = initialLocationId
    ? `/business/items/add-from-image?location=${encodeURIComponent(initialLocationId)}`
    : '/business/items/add-from-image';

  const isLiveNow = !savedAsDraft && isPublishApproved(item.moderationStatus);

  const displayPrice = item.buyerPrice ?? item.price;
  const formattedPrice =
    displayPrice != null && item.currency
      ? new Intl.NumberFormat(undefined, {
          style: 'currency',
          currency: item.currency,
          maximumFractionDigits:
            item.currency === 'XAF' || item.currency === 'XOF' ? 0 : 2,
        }).format(displayPrice)
      : null;

  const title = savedAsDraft
    ? t('business.onboarding.firstSale.success.draftTitle', 'Draft saved')
    : isLiveNow
      ? t('business.onboarding.firstSale.success.liveTitle', 'Live now')
      : t('business.onboarding.firstSale.success.inReviewTitle', 'In review');

  const bodyText = savedAsDraft
    ? locationName
      ? t(
          'business.onboarding.firstSale.success.draftBodyWithLocation',
          '{{name}} is saved as a draft at {{locationName}}. Open the product and publish when you are ready for review.',
          { name: item.name, locationName }
        )
      : t(
          'business.onboarding.firstSale.success.draftBody',
          '{{name}} is saved as a draft. Open the product and publish when you are ready for review.',
          { name: item.name }
        )
    : isLiveNow
      ? t(
          'business.onboarding.firstSale.success.liveBody',
          'Buyers can see and order it right away.'
        )
      : t(
          'business.onboarding.firstSale.success.inReviewBody',
          'We’ll email you when it’s approved.'
        );

  return (
    <Stack
      spacing={3}
      alignItems="center"
      sx={{ py: { xs: 1, sm: 2 }, px: { xs: 0.5, sm: 0 } }}
    >
      <Box
        sx={{
          ...scaleIn,
          animation: 'scaleIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both',
        }}
      >
        <CheckIcon color="success" sx={{ fontSize: 64 }} />
      </Box>
      <Typography variant="h5" textAlign="center" fontWeight={600}>
        {title}
      </Typography>
      <Typography variant="body1" color="text.secondary" textAlign="center">
        {bodyText}
      </Typography>
      <Box
        data-testid="success-item-summary"
        sx={{
          width: '100%',
          maxWidth: 400,
          p: 2,
          borderRadius: 2,
          border: 1,
          borderColor: 'divider',
          textAlign: 'center',
        }}
      >
        <Typography variant="subtitle1" fontWeight={600}>
          {item.name}
        </Typography>
        {formattedPrice ? (
          <Typography variant="h6" color="primary" fontWeight={700} sx={{ mt: 0.5 }}>
            {formattedPrice}
          </Typography>
        ) : null}
        {locationName ? (
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
            {locationName}
          </Typography>
        ) : null}
      </Box>
      <Stack spacing={1} sx={{ width: '100%', maxWidth: 400 }}>
        <Button
          variant="contained"
          onClick={() => navigate('/dashboard', { replace: true })}
          fullWidth
          size="large"
          sx={{ minHeight: 48 }}
        >
          {t(
            'business.onboarding.firstSale.success.dashboard',
            'Back to dashboard'
          )}
        </Button>
        <Button
          variant="outlined"
          component={RouterLink}
          to={`/business/items/${item.id}`}
          fullWidth
          size="large"
          sx={{ minHeight: 48 }}
        >
          {savedAsDraft
            ? t(
                'business.onboarding.firstSale.success.publishFromItem',
                'Open product to publish'
              )
            : t('business.onboarding.firstSale.success.viewItem', 'View product')}
        </Button>
        <Button
          variant="outlined"
          component={RouterLink}
          to={itemsPath}
          fullWidth
          size="large"
          sx={{ minHeight: 48 }}
        >
          {t(
            'business.onboarding.firstSale.success.backToItems',
            'Back to items'
          )}
        </Button>
        {!isFirst && !savedAsDraft ? (
          <Button
            variant="text"
            onClick={() => navigate(addAnotherPath)}
            fullWidth
            size="large"
            sx={{ minHeight: 48 }}
          >
            {t(
              'business.onboarding.firstSale.success.addAnother',
              'Add another product'
            )}
          </Button>
        ) : null}
      </Stack>
      {!savedAsDraft ? (
        <Box sx={{ width: '100%', maxWidth: 480 }}>
          <ProductEnrichmentNudge
            itemId={item.id}
            businessId={profile?.business?.id}
            photoCount={photoCount}
            onOpenItem={() => navigate(`/business/items/${item.id}`)}
          />
        </Box>
      ) : null}
    </Stack>
  );
};

export default FirstSaleItemSuccessStep;
