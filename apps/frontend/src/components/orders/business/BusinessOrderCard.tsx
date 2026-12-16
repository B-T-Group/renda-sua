import { ArrowForward, Person } from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { OrderData } from '../../../hooks/useOrderById';
import {
  businessOrderCardAmounts,
  type BusinessCardAmountsOrder,
} from '../../../utils/businessOrderCardAmounts';
import { buildBusinessOrderViewModel } from '../model/buildBusinessOrderViewModel';
import { useOrderViewModelContext } from '../model/useOrderViewModelContext';
import { Countdown, MoneyDisplay, StatusBadge } from '../shared';
import BusinessOrderActions from './BusinessOrderActions';
import { FoodServiceStyleLabel } from '../FoodServiceStyleLabel';
import { OrderArrivedBadge } from '../OrderArrivalSection';

export interface BusinessOrderCardProps {
  order: OrderData | Record<string, unknown>;
  onActionComplete?: () => void;
  /** Defaults to `/orders` — use `/delegate/orders` in delegation shell */
  detailBasePath?: string;
}

const MoneyRow: React.FC<{
  label: string;
  amount: number;
  currency: string;
  testId: string;
}> = ({ label, amount, currency, testId }) => (
  <Stack
    direction="row"
    justifyContent="space-between"
    alignItems="baseline"
    spacing={2}
    data-testid={testId}
  >
    <Typography variant="body2" color="text.secondary">
      {label}
    </Typography>
    <MoneyDisplay amount={amount} currency={currency} variant="body2" />
  </Stack>
);

export const BusinessOrderCard: React.FC<BusinessOrderCardProps> = ({
  order,
  onActionComplete,
  detailBasePath = '/orders',
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const ctx = useOrderViewModelContext();
  const vm = useMemo(
    () => buildBusinessOrderViewModel(order as never, ctx),
    [order, ctx]
  );
  // The money the business sees: its own price, the tax on it and what it earns.
  // Never the client's service fee (Samuel, 2026-12-13).
  const money = useMemo(
    () => businessOrderCardAmounts(order as BusinessCardAmountsOrder),
    [order]
  );
  const currency = String((order as { currency?: string }).currency || 'XAF');
  const kinds = money.taxKinds
    .map((k) => t(`orders.taxLine.${k}`, k.toUpperCase()))
    .join('/');
  const taxLabel = money.taxExempt
    ? t('orders.businessCard.itemTaxExempt', 'Item tax (tax exempt)')
    : kinds
      ? t('orders.businessCard.itemTaxKinds', 'Item tax ({{kinds}})', { kinds })
      : t('orders.businessCard.itemTax', 'Item tax');
  const itemTitle = vm.items.length
    ? `${vm.items[0].name}${vm.items[0].quantity > 1 ? ` ×${vm.items[0].quantity}` : ''}${
        vm.items.length > 1 ? ` +${vm.items.length - 1}` : ''
      }`
    : '';

  return (
    <Card
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderLeft: 4,
        borderColor: 'warning.main',
      }}
    >
      <CardContent sx={{ flex: 1 }}>
        <Box
          sx={{
            display: 'grid',
            gap: 2,
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 320px' },
          }}
        >
          <Stack spacing={1.5} sx={{ minWidth: 0 }}>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
            >
              <Typography variant="subtitle1" fontWeight={800}>
                #{vm.orderNumber}
              </Typography>
              <StatusBadge status={vm.status} label={vm.statusMessage} />
            </Stack>
            <FoodServiceStyleLabel order={order as OrderData} />
            <OrderArrivedBadge order={order as OrderData} />

            <Typography variant="h6" fontWeight={800} color="warning.dark">
              {vm.requiredAction}
            </Typography>

            {vm.slaCountdown?.deadlineAt ? (
              <Countdown
                deadlineAt={vm.slaCountdown.deadlineAt}
                label={vm.slaCountdown.label}
                compact
              />
            ) : null}

            <Stack direction="row" spacing={1} alignItems="center">
              <Person fontSize="small" color="action" />
              <Typography variant="body2" color="text.secondary">
                {t('orders.businessCard.clientLabel', 'Client:')}{' '}
                <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                  {vm.customer?.name ??
                    t('orders.business.unknownCustomer', 'Customer')}
                </Box>
              </Typography>
            </Stack>

            {itemTitle ? (
              <Typography variant="body2" fontWeight={600}>
                {itemTitle}
              </Typography>
            ) : null}

            {vm.deliveryWindowLabel ? (
              <Typography variant="body2" color="text.secondary">
                {vm.deliveryWindowLabel}
              </Typography>
            ) : null}

            <Typography variant="caption" color="text.secondary">
              {vm.items.length}{' '}
              {t('orders.orderCard.items', 'Items')}
              {vm.paymentStatusLabel
                ? ` · ${vm.paymentStatusLabel}`
                : ''}
            </Typography>

            <Box>
              <Button
                size="small"
                endIcon={<ArrowForward />}
                onClick={() => navigate(`${detailBasePath}/${vm.orderId}`)}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('orders.viewDetails', 'View details')}
              </Button>
            </Box>
          </Stack>

          <Stack spacing={1.5} sx={{ minWidth: 0 }}>
            <Box
              data-testid="business-order-card-money"
              sx={{
                border: 1,
                borderColor: 'divider',
                borderRadius: 2,
                p: 1.5,
                bgcolor: 'background.default',
              }}
            >
              <Stack spacing={0.5}>
                <MoneyRow
                  testId="business-order-card-items"
                  label={t('orders.businessCard.itemsYourPrice', 'Items (your price)')}
                  amount={money.itemsAmount}
                  currency={currency}
                />
                {money.showTax ? (
                  <MoneyRow
                    testId="business-order-card-tax"
                    label={taxLabel}
                    amount={money.itemTax}
                    currency={currency}
                  />
                ) : null}
              </Stack>
              {money.showTax && money.youEarn != null ? (
                <Box
                  data-testid="business-order-card-earn"
                  sx={{
                    mt: 1,
                    px: 1.5,
                    py: 1,
                    borderRadius: 1.5,
                    bgcolor: 'rgba(10,79,181,0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
                  }}
                >
                  <Typography variant="subtitle2" fontWeight={700} sx={{ color: 'primary.main' }}>
                    {t('orders.businessCard.youEarn', 'You earn')}
                  </Typography>
                  <MoneyDisplay
                    amount={money.youEarn}
                    currency={currency}
                    variant="h6"
                    color="primary"
                  />
                </Box>
              ) : null}
            </Box>

            <BusinessOrderActions
              order={order as OrderData}
              onActionComplete={onActionComplete}
              onShowNotification={(message, severity) =>
                enqueueSnackbar(message, { variant: severity })
              }
            />
          </Stack>
        </Box>
      </CardContent>
    </Card>
  );
};

export default BusinessOrderCard;
