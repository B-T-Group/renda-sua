import { Box, Grid, Stack, Typography } from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderData } from '../../../hooks/useOrderById';
import { buildClientOrderViewModel } from '../model/buildClientOrderViewModel';
import { useOrderViewModelContext } from '../model/useOrderViewModelContext';
import {
  ContactCard,
  HeroActionCard,
  MoneyDisplay,
  OrderHeader,
  ProductList,
  ProgressIndicator,
  Timeline,
} from '../shared';
import ClientOrderActions from './ClientOrderActions';
import { CashAtPickupClientCard } from './CashAtPickupClientCard';
import { PickupStoreLocator } from './PickupStoreLocator';
import { OrderReceiptActions } from './OrderReceiptActions';
import {
  formatTaxRate,
  orderTaxLines,
  orderTaxTotal,
  orderTotalPaid,
} from '../../../utils/orderTaxLines';

export interface ClientOrderDetailsProps {
  order: OrderData;
  live?: boolean;
  onRefresh?: () => void;
  alerts?: React.ReactNode;
  messages?: React.ReactNode;
  tracking?: React.ReactNode;
  extras?: React.ReactNode;
  headerTrailing?: React.ReactNode;
  hideDeliveryPin?: boolean;
  hideActions?: boolean;
  onActionComplete?: () => void;
  onShowNotification?: (
    message: string,
    severity: 'success' | 'error' | 'warning' | 'info'
  ) => void;
}

export const ClientOrderDetails: React.FC<ClientOrderDetailsProps> = ({
  order,
  live,
  onRefresh,
  alerts,
  messages,
  tracking,
  extras,
  headerTrailing,
  hideDeliveryPin = false,
  hideActions = false,
  onActionComplete,
  onShowNotification,
}) => {
  const { t, i18n } = useTranslation();
  // FR house rule: non-breaking space before the colon.
  const colon = i18n.language?.toLowerCase().startsWith('fr') ? '\u00A0:' : ':';
  const ctx = useOrderViewModelContext();
  const vm = useMemo(
    () => buildClientOrderViewModel(order, ctx),
    [order, ctx]
  );
  const taxTotal = useMemo(() => orderTaxTotal(order), [order]);
  const taxLines = useMemo(() => orderTaxLines(order), [order]);
  const totalShown = orderTotalPaid(order, Number(vm.summary.total) || 0);

  return (
    <Box>
      <OrderHeader
        orderNumber={vm.orderNumber}
        status={vm.status}
        statusLabel={vm.statusMessage}
        live={live}
        onRefresh={onRefresh}
        subtitle={vm.businessName}
        trailing={headerTrailing}
      />

      <HeroActionCard
        title={vm.heroTitle}
        subtitle={vm.nextStepMessage}
        accent="primary"
      >
        {vm.etaText ? (
          <Typography variant="h6" color="primary.main" fontWeight={700}>
            {vm.etaText}
          </Typography>
        ) : null}
        {!hideActions ? (
          <ClientOrderActions
            order={order}
            onActionComplete={onActionComplete}
            onShowNotification={onShowNotification}
            hideDeliveryPin={hideDeliveryPin}
          />
        ) : null}
      </HeroActionCard>

      <CashAtPickupClientCard
        order={order}
        onActionComplete={onActionComplete}
        onShowNotification={onShowNotification}
      />

      {alerts}

      {order.current_status === 'ready_for_pickup' &&
      (order.fulfillment_method === 'pickup' ||
        order.payment_timing === 'pay_at_pickup') ? (
        <PickupStoreLocator
          address={order.business_location?.address}
          storeName={order.business_location?.name}
          contact={vm.contacts.business}
        />
      ) : null}

      <ProgressIndicator
        status={vm.status}
        fulfillmentMethod={order.fulfillment_method}
        activeStep={vm.progress.activeStep}
      />

      {messages}
      {tracking}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {vm.contacts.recipient ? (
          <Grid size={{ xs: 12 }}>
            <ContactCard
              title={t('orders.deliveryContactRecipient', 'Recipient')}
              contact={{
                ...vm.contacts.recipient,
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
            title={t('orders.client.actions.contactBusiness', 'Contact business')}
            contact={vm.contacts.business}
          />
        </Grid>
        {vm.contacts.agent ? (
          <Grid size={{ xs: 12, md: 6 }}>
            <ContactCard
              title={t(
                'orders.client.actions.contactAgent',
                'Contact delivery agent'
              )}
              contact={vm.contacts.agent}
            />
          </Grid>
        ) : null}
      </Grid>

      <Stack spacing={2}>
        <Timeline entries={vm.timeline} />
        <ProductList items={vm.items} />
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
          {(vm.summary.deliveryFee ?? 0) > 0 ? (
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="body2" color="text.secondary">
                {t('orders.deliveryFee', 'Delivery fee')}{colon}
              </Typography>
              <MoneyDisplay
                amount={vm.summary.deliveryFee}
                currency={vm.summary.currency}
                variant="body2"
              />
            </Stack>
          ) : null}
          {(vm.summary.serviceFee ?? 0) > 0 ? (
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="body2" color="text.secondary">
                {t('checkout.serviceFee', 'Service fee')}{colon}
              </Typography>
              <MoneyDisplay
                amount={vm.summary.serviceFee}
                currency={vm.summary.currency}
                variant="body2"
              />
            </Stack>
          ) : null}
          {taxTotal > 0.005 ? (
            <>
              <Stack direction="row" spacing={1} alignItems="baseline">
                <Typography variant="body2" color="text.secondary">
                  {t('orders.taxesLabel', 'Taxes')}{colon}
                </Typography>
                <MoneyDisplay amount={taxTotal} currency={vm.summary.currency} variant="body2" />
              </Stack>
              {taxLines.length > 1
                ? taxLines.map((line) => (
                    <Stack key={line.key} direction="row" spacing={1} alignItems="baseline">
                      <Typography variant="caption" color="text.secondary">
                        {t(`orders.taxLine.${line.key}`, line.key.toUpperCase())} ({formatTaxRate(line.rate, i18n.language)}){colon}
                      </Typography>
                      <MoneyDisplay amount={line.amount} currency={vm.summary.currency} variant="caption" />
                    </Stack>
                  ))
                : null}
            </>
          ) : null}
          {vm.summary.amountDue != null &&
          vm.summary.depositStatus === 'paid' &&
          order.payment_status !== 'paid' ? (
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="subtitle1" fontWeight={700}>
                {t('deposit.amountDue', 'Amount due')}{colon}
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
                {order.payment_status === 'paid'
                  ? t('orders.totalPaid', 'Total paid')
                  : t('orders.total', 'Total')}
                {colon}
              </Typography>
              <MoneyDisplay
                amount={totalShown}
                currency={vm.summary.currency}
                variant="h6"
              />
            </Box>
          )}
        </Box>
        {order.payment_status === 'paid' ? (
          <OrderReceiptActions
            orderId={order.id}
            paymentSource={order.payment_source}
            stripeReceiptUrl={order.stripe_receipt_url}
            onError={onShowNotification ? (m) => onShowNotification(m, 'error') : undefined}
          />
        ) : null}
        {extras}
      </Stack>
    </Box>
  );
};

export default ClientOrderDetails;
