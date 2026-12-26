import { Box, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { parsePriceInput, useSellerCommissionRate } from '../../hooks/useSellerCommissionRate';
import {
  COMMISSION_PRICING_MODE_INCLUDED,
  type CommissionPricingMode,
  normalizeCommissionPricingMode,
  priceBreakdownForMode,
} from '../../utils/buyerPrice';
import { formatCatalogMoney } from '../../utils/rentalRequestDisplay';

/**
 * Under every price a business types:
 * - added_to_price (default): says the price is what the business receives before
 *   Rendasua's commission, and shows live what buyers will see.
 * - included_in_price: says the price is what buyers will see (including Rendasua's
 *   commission), and shows the live commission deduction and merchant payout.
 * Never displays the client's service fee.
 */
export function BuyerPriceHint({
  price,
  currency,
  pricingMode,
  testId = 'buyer-price-hint',
}: {
  price: string | number | null | undefined;
  currency: string | null | undefined;
  pricingMode?: CommissionPricingMode | null;
  testId?: string;
}) {
  const { t, i18n } = useTranslation();
  const rate = useSellerCommissionRate();
  const mode = normalizeCommissionPricingMode(pricingMode);
  const amount = parsePriceInput(price);
  const breakdown =
    amount != null && amount > 0
      ? priceBreakdownForMode(amount, rate, currency, mode)
      : null;
  const cur = currency || 'XAF';
  const money = (n: number) => formatCatalogMoney(n, cur, i18n?.language);

  if (mode === COMMISSION_PRICING_MODE_INCLUDED) {
    return (
      <Box data-testid={testId} sx={{ mt: 1 }}>
        <Typography variant="body2" color="text.secondary">
          {rate != null
            ? t(
                'business.itemEdit.price.includedPriceHintWithPct',
                "Price buyers will see (includes Rendasua's {{pct}}% commission).",
                { pct: rate }
              )
            : t(
                'business.itemEdit.price.includedPriceHint',
                "Enter the price buyers will see. Rendasua's commission will be deducted from this price."
              )}
        </Typography>
        {breakdown != null && rate != null ? (
          <Box
            data-testid={testId + '-included-breakdown'}
            sx={{
              mt: 1.5,
              p: 2,
              borderRadius: 2,
              bgcolor: 'rgba(10, 79, 181, 0.06)',
              border: 1,
              borderColor: 'divider',
            }}
          >
            <Stack spacing={0.75}>
              <Stack direction="row" justifyContent="space-between" spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  {t('business.itemEdit.price.priceShownToBuyer', 'Price buyers see')}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {money(breakdown.buyerPrice)}
                </Typography>
              </Stack>
              <Stack direction="row" justifyContent="space-between" spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  {t('business.itemEdit.price.rendasuaCommission', 'Rendasua commission ({{pct}}%)', {
                    pct: rate,
                  })}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {breakdown.commissionAmount > 0 ? `−${money(breakdown.commissionAmount)}` : money(0)}
                </Typography>
              </Stack>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={2}
                sx={{ pt: 0.75, borderTop: 1, borderColor: 'divider' }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  {t('business.itemEdit.price.youReceive', 'You receive')}
                </Typography>
                <Typography
                  variant="h6"
                  data-testid={testId + '-you-receive'}
                  sx={{ color: 'success.dark', fontWeight: 800, whiteSpace: 'nowrap' }}
                >
                  {money(breakdown.merchantNet)}
                </Typography>
              </Stack>
            </Stack>
          </Box>
        ) : null}
      </Box>
    );
  }

  return (
    <Box data-testid={testId} sx={{ mt: 1 }}>
      <Typography variant="body2" color="text.secondary">
        {t(
          'business.itemEdit.price.priceHint',
          "Enter your price, without Rendasua's commission. We add our commission at checkout."
        )}
      </Typography>
      {breakdown != null ? (
        <Box
          data-testid={testId + '-buyers-will-see'}
          sx={{
            mt: 1.5,
            p: 2,
            borderRadius: 2,
            bgcolor: 'rgba(10, 79, 181, 0.08)',
            display: 'flex',
            alignItems: 'center',
            gap: 2,
          }}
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
            {money(breakdown.buyerPrice)}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}

/** One-line preview under a secondary price field (option or location price). */
export function BuyerPriceLine({
  price,
  currency,
  pricingMode,
  testId = 'buyer-price-line',
}: {
  price: string | number | null | undefined;
  currency: string | null | undefined;
  pricingMode?: CommissionPricingMode | null;
  testId?: string;
}) {
  const { t, i18n } = useTranslation();
  const rate = useSellerCommissionRate();
  const mode = normalizeCommissionPricingMode(pricingMode);
  const amount = parsePriceInput(price);
  const breakdown =
    amount != null && amount > 0
      ? priceBreakdownForMode(amount, rate, currency, mode)
      : null;
  if (breakdown == null) return null;
  const cur = currency || 'XAF';
  const money = (n: number) => formatCatalogMoney(n, cur, i18n?.language);

  if (mode === COMMISSION_PRICING_MODE_INCLUDED && rate != null) {
    return (
      <Typography variant="body2" data-testid={testId} sx={{ color: 'success.dark', mt: 0.5 }}>
        {t(
          'business.itemEdit.price.includedLine',
          'Buyers see {{buyer}} · You receive {{net}} ({{pct}}% commission)',
          {
            buyer: money(breakdown.buyerPrice),
            net: money(breakdown.merchantNet),
            pct: rate,
          }
        )}
      </Typography>
    );
  }

  return (
    <Typography variant="body2" data-testid={testId} sx={{ color: 'primary.main', mt: 0.5 }}>
      {t('business.itemEdit.price.buyersWillSee', 'Buyers will see') + ' ' + money(breakdown.buyerPrice)}
    </Typography>
  );
}
