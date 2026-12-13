import { Alert, Box, Grid, Stack, Typography } from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderData } from '../../../hooks/useOrderById';
import { buildBusinessOrderViewModel } from '../model/buildBusinessOrderViewModel';
import { useOrderViewModelContext } from '../model/useOrderViewModelContext';
import {
  ContactCard,
  DeliveryWindowCard,
  HeroActionCard,
  MoneyDisplay,
  OrderHeader,
  ProductList,
} from '../shared';
import BusinessOrderActions from './BusinessOrderActions';
import { businessOrderItemsAmount } from '../../../utils/businessOrderAmount';
import { BusinessEarningsCard, hasBusinessEarnings } from './BusinessEarningsCard';

export interface BusinessOrderDetailsProps {
  order: OrderData;
  live?: boolean;
  onRefresh?: () => void;
  alerts?: React.ReactNode;
  messages?: React.ReactNode;
  extras?: React.ReactNode;
  headerTrailing?: React.ReactNode;
  hideActions?: boolean;
  onActionComplete?: () => void;
  onShowNotification?: (
    message: string,
    severity: 'success' | 'error' | 'warning' | 'info'
  ) => void;
}

export const BusinessOrderDetails: React.FC<BusinessOrderDetailsProps> = ({
  order,
  live,
  onRefresh,
  alerts,
  messages,
  extras,
  headerTrailing,
  hideActions = false,
  onActionComplete,
  onShowNotification,
}) => {
  const { t } = useTranslation();
  const ctx = useOrderViewModelContext();
  const vm = useMemo(
    () => buildBusinessOrderViewModel(order, ctx),
    [order, ctx]
  );
  // Businesses never see the client's service fee or the delivery fee in their total.
  const businessTotal = businessOrderItemsAmount(order);
  // Net pricing: the business sees its own price per unit, not what the buyer paid.
  const items = useMemo(
    () =>
      Number(order.pricing_version) >= 2
        ? vm.items.map((it) => {
            const src = (order.order_items ?? []).find((o) => o.id === it.id);
            const own = src?.merchant_unit_price;
            return own == null
              ? it
              : { ...it, unitPrice: Number(own), totalPrice: Number(own) * (it.quantity || 1) };
          })
        : vm.items,
    [order, vm.items]
  );

  return (
    <Box>
      <OrderHeader
        orderNumber={vm.orderNumber}
        status={vm.status}
        statusLabel={vm.statusMessage}
        live={live}
        onRefresh={onRefresh}
        trailing={headerTrailing}
      />

      <HeroActionCard
        title={vm.requiredAction}
        subtitle={vm.nextStepMessage}
        deadlineAt={vm.slaCountdown?.deadlineAt}
        deadlineLabel={vm.slaCountdown?.label}
        accent="warning"
      >
        {!hideActions ? (
          <BusinessOrderActions
            order={order}
            onActionComplete={onActionComplete}
            onShowNotification={onShowNotification}
          />
        ) : null}
      </HeroActionCard>

      <Box sx={{ mb: 2 }}>
        <DeliveryWindowCard order={order} />
      </Box>

      {alerts}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {vm.recipient ? (
          <Grid size={{ xs: 12 }}>
            <ContactCard
              title={t('orders.deliveryContactRecipient', 'Recipient')}
              contact={{
                ...vm.recipient,
                subtitle: t(
                  'orders.recipientReceives',
                  'Receives this order'
                ),
              }}
            />
          </Grid>
        ) : null}
        <Grid size={{ xs: 12, md: 6 }}>
          <ContactCard
            title={t('orders.business.actions.contactCustomer', 'Contact customer')}
            contact={vm.customer}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <ContactCard
            title={t('orders.business.actions.contactAgent', 'Contact agent')}
            contact={vm.assignedAgent}
            emptyLabel={t(
              'orders.business.noAgentAssigned',
              'No agent assigned yet'
            )}
          />
        </Grid>
      </Grid>

      {vm.notes ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          <Typography variant="subtitle2" fontWeight={700}>
            {t('orders.notes', 'Notes')}
          </Typography>
          {vm.notes}
        </Alert>
      ) : null}

      <Stack spacing={2}>
        <ProductList items={items} />
        {vm.paymentStatusLabel ? (
          <Typography variant="body2">
            {t('orders.paymentStatus', 'Payment')}: {vm.paymentStatusLabel}
          </Typography>
        ) : null}
        {hasBusinessEarnings(order) ? null : (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5 }}>
          {vm.summary.depositAmount != null &&
          (vm.summary.depositStatus === 'paid' ||
            vm.summary.depositStatus === 'pending' ||
            vm.summary.depositStatus === 'failed') ? (
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="body2" color="text.secondary">
                {vm.summary.depositStatus === 'paid'
                  ? t('deposit.summaryPaid', 'Deposit paid')
                  : vm.summary.depositStatus === 'failed'
                    ? t('deposit.summaryFailed', 'Deposit failed — retry')
                    : t('deposit.summaryDue', 'Deposit due')}
                :
              </Typography>
              <MoneyDisplay
                amount={vm.summary.depositAmount}
                currency={vm.summary.currency}
                variant="body2"
              />
            </Stack>
          ) : null}
          {vm.summary.amountDue != null &&
          vm.summary.depositStatus === 'paid' &&
          order.payment_status !== 'paid' ? (
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="subtitle1" fontWeight={700}>
                {t('deposit.amountDue', 'Amount due')}:
              </Typography>
              <MoneyDisplay
                amount={vm.summary.amountDue}
                currency={vm.summary.currency}
                variant="h6"
                color="primary"
              />
            </Stack>
          ) : (
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
              <Typography variant="subtitle1" fontWeight={700}>
                {t('orders.total', 'Total')}:
              </Typography>
              <MoneyDisplay
                amount={businessTotal}
                currency={vm.summary.currency}
                variant="h6"
              />
            </Box>
          )}
        </Box>
        )}
        {hasBusinessEarnings(order) ? (
          <BusinessEarningsCard
            order={order}
            onError={onShowNotification ? (m) => onShowNotification(m, 'error') : undefined}
          />
        ) : null}
        {messages}
        {extras}
      </Stack>
    </Box>
  );
};

export default BusinessOrderDetails;
