import {
  CheckCircleOutline,
  PaymentsOutlined,
  VerifiedUserOutlined,
} from '@mui/icons-material';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderData } from '../../../hooks/useOrderById';
import { businessOrderItemsAmount } from '../../../utils/businessOrderAmount';
import {
  getBuyerReliabilityBadge,
  isCashAtPickupOrder,
} from '../../../utils/cashAtPickup';
import { MoneyDisplay } from '../shared';

export interface CashAtPickupMerchantCardProps {
  order: OrderData;
}

export const CashAtPickupMerchantCard: React.FC<
  CashAtPickupMerchantCardProps
> = ({ order }) => {
  const { t, i18n } = useTranslation();

  if (!isCashAtPickupOrder(order)) return null;

  // NEVER show client service_fee to merchants: always use businessOrderItemsAmount.
  const merchantCashAmount = businessOrderItemsAmount(order);
  const collected = Boolean(order.cash_collected_at) || order.current_status === 'complete';
  const reliabilityBadge = getBuyerReliabilityBadge(order.buyer_reliability, t);
  const collectedLabel = order.cash_collected_at
    ? new Date(order.cash_collected_at).toLocaleString(
        i18n.language?.startsWith('fr') ? 'fr-FR' : 'en-US',
        { dateStyle: 'medium', timeStyle: 'short' }
      )
    : null;

  return (
    <Card
      variant="outlined"
      sx={{
        mb: 2,
        borderColor: collected ? 'success.main' : 'warning.main',
        bgcolor: collected ? 'rgba(46,125,50,0.04)' : 'rgba(237,108,2,0.04)',
      }}
      data-testid="cash-at-pickup-merchant-card"
    >
      <CardContent>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          spacing={1}
          flexWrap="wrap"
          useFlexGap
          sx={{ mb: 1.5 }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            {collected ? (
              <CheckCircleOutline color="success" />
            ) : (
              <PaymentsOutlined color="warning" />
            )}
            <Typography variant="subtitle1" fontWeight={700}>
              {collected
                ? t('orders.cashAtPickup.merchant.collectedTitle', 'Cash collected')
                : t(
                    'orders.cashAtPickup.merchant.collectTitle',
                    'Collect cash at pickup'
                  )}
            </Typography>
          </Stack>

          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Chip
              size="small"
              color="success"
              label={t(
                'orders.cashAtPickup.merchant.zeroCommissionBadge',
                '0% commission'
              )}
            />
            {reliabilityBadge ? (
              <Chip
                size="small"
                variant="outlined"
                color={reliabilityBadge.color}
                icon={<VerifiedUserOutlined fontSize="small" />}
                label={reliabilityBadge.label}
                data-testid="buyer-reliability-badge"
              />
            ) : null}
          </Stack>
        </Stack>

        <Box
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            p: 1.5,
            borderRadius: 1.5,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box>
            <Typography variant="body2" fontWeight={600}>
              {collected
                ? t('orders.cashAtPickup.merchant.amountCollected', 'Cash received')
                : t('orders.cashAtPickup.merchant.amountToCollect', 'Cash to collect')}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t(
                'orders.cashAtPickup.merchant.keep100',
                '0% Rendasua commission — keep 100% of your listed price'
              )}
            </Typography>
          </Box>
          <MoneyDisplay
            amount={merchantCashAmount}
            currency={order.currency}
            variant="h6"
            color={collected ? 'success' : 'primary'}
          />
        </Box>

        {collectedLabel ? (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', mt: 1 }}
          >
            {t(
              'orders.cashAtPickup.merchant.collectedAt',
              'Marked paid on {{time}}',
              { time: collectedLabel }
            )}
          </Typography>
        ) : null}
      </CardContent>
    </Card>
  );
};

export default CashAtPickupMerchantCard;
