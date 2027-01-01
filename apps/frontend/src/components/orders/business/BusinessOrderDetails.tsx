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
import { CashAtPickupMerchantCard } from './CashAtPickupMerchantCard';
import { CashAtDeliveryOrderCard } from '../CashAtDeliveryOrderCard';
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
      <CashAtDeliveryOrderCard order={order as any} role="business" onUpdated={onRefresh} />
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

      <CashAtPickupMerchantCard order={order} />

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
        {!order.assigned_agent_id &&
        order.fulfillment_method === 'delivery' &&
        ['pending_payment', 'pending', 'confirmed', 'preparing', 'ready_for_pickup'].includes(order.current_status) ? (
          <Grid size={{ xs: 12, md: 6 }}>
            <ContactCard
              title={t('orders.business.actions.contactAgent', 'Contact agent')}
              contact={null}
              emptyLabel={t(
                'orders.business.noAgentAssigned',
                'No agent assigned yet'
              )}
            />
          </Grid>
        ) : null}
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
          {/* Businesses never see the client's deposit or amount due (client totals
              that include the service fee); they see the items amount only. */}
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
