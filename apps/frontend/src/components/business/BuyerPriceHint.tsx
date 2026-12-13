import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { parsePriceInput, useSellerCommissionRate } from '../../hooks/useSellerCommissionRate';
import { buyerPriceFromMerchant } from '../../utils/buyerPrice';
import { formatCatalogMoney } from '../../utils/rentalRequestDisplay';

/**
 * Under every price a business types: says the price is what the business receives before
 * Rendasua's commission, and shows live what buyers will see (same formula as client_price).
 * Same copy and look as the Price & options drawer (approved mockup 01).
 */
export function BuyerPriceHint({
  price,
  currency,
  testId = 'buyer-price-hint',
}: {
  price: string | number | null | undefined;
  currency: string | null | undefined;
  testId?: string;
}) {
  const { t, i18n } = useTranslation();
  const rate = useSellerCommissionRate();
  const amount = parsePriceInput(price);
  const buyer = amount != null && amount > 0 ? buyerPriceFromMerchant(amount, rate, currency) : null;
  return (
    <Box data-testid={testId} sx={{ mt: 1 }}>
      <Typography variant="body2" color="text.secondary">
        {t(
          'business.itemEdit.price.priceHint',
          "Enter your price, without Rendasua's commission. We add our commission at checkout."
        )}
      </Typography>
      {buyer != null ? (
        <Box
          data-testid={testId + '-buyers-will-see'}
          sx={{ mt: 1.5, p: 2, borderRadius: 2, bgcolor: 'rgba(10, 79, 181, 0.08)', display: 'flex', alignItems: 'center', gap: 2 }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ color: 'primary.main', fontWeight: 700 }}>
              {t('business.itemEdit.price.buyersWillSee', 'Buyers will see')}
            </Typography>
            <Typography variant="body2" sx={{ color: 'primary.main' }}>
              {t('business.itemEdit.price.buyersWillSeeSub', 'Your price + Rendasua commission')}
            </Typography>
          </Box>
          <Typography variant="h6" sx={{ color: 'primary.main', fontWeight: 800, whiteSpace: 'nowrap' }}>
            {formatCatalogMoney(buyer, currency || 'XAF', i18n.language)}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}

/** One-line "Buyers will see X" under a secondary price field (option or location price). */
export function BuyerPriceLine({
  price,
  currency,
  testId = 'buyer-price-line',
}: {
  price: string | number | null | undefined;
  currency: string | null | undefined;
  testId?: string;
}) {
  const { t, i18n } = useTranslation();
  const rate = useSellerCommissionRate();
  const amount = parsePriceInput(price);
  const buyer = amount != null && amount > 0 ? buyerPriceFromMerchant(amount, rate, currency) : null;
  if (buyer == null) return null;
  return (
    <Typography variant="body2" data-testid={testId} sx={{ color: 'primary.main', mt: 0.5 }}>
      {t('business.itemEdit.price.buyersWillSee', 'Buyers will see') + ' ' + formatCatalogMoney(buyer, currency || 'XAF', i18n.language)}
    </Typography>
  );
}
