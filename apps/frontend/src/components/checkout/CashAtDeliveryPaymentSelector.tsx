import { CreditCard, PaymentsOutlined } from '@mui/icons-material';
import { Box, Card, Radio, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { CheckoutPaymentMethodChoice } from '../../utils/cashAtPickup';
import { getCashAtDeliveryCapReason } from '../../utils/cashAtDelivery';
import { getOnlinePaymentCopy } from '../../utils/onlinePaymentCopy';

export interface CashAtDeliveryPaymentSelectorProps {
  value: CheckoutPaymentMethodChoice;
  onChange: (next: CheckoutPaymentMethodChoice) => void;
  eligible: boolean;
  maxExceeded?: boolean;
  maxOrderAmount?: number | null;
  currency?: string;
  hasActiveOnlineRail?: boolean;
  onlineMethod?: 'STRIPE' | 'MOBILE_MONEY';
  disabled?: boolean;
  alwaysShow?: boolean;
  payNowEnabled?: boolean;
  payAfterConfirm?: boolean;
  payAfterDescription?: string;
}

export const CashAtDeliveryPaymentSelector: React.FC<CashAtDeliveryPaymentSelectorProps> = ({
  value,
  onChange,
  eligible,
  maxExceeded = false,
  maxOrderAmount,
  currency = 'XAF',
  hasActiveOnlineRail = true,
  onlineMethod,
  disabled = false,
  alwaysShow = false,
  payNowEnabled = true,
  payAfterConfirm = false,
  payAfterDescription,
}) => {
  const { t, i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');

  const deliveryPaymentAllowed = onlineMethod !== 'STRIPE';
  const showPayOnDelivery = deliveryPaymentAllowed && (eligible || maxExceeded);
  if (!showPayOnDelivery && !alwaysShow) return null;
  const mobileMoneyCopy =
    onlineMethod === 'MOBILE_MONEY'
      ? payAfterConfirm
        ? {
            label: isFr
              ? 'Payer par Mobile Money après confirmation'
              : 'Pay with Mobile Money after confirmation',
            description:
              payAfterDescription ||
              (isFr
                ? 'Le commerce confirme d’abord votre commande. Approuvez ensuite la demande de paiement Mobile Money sur votre téléphone.'
                : 'The store confirms your order first. Then approve the Mobile Money payment request on your phone.'),
          }
        : {
            label: isFr ? 'Payer maintenant par Mobile Money' : 'Pay now with Mobile Money',
            description: isFr
              ? 'Payez dans l’application avant la livraison'
              : 'Pay in the app before delivery',
          }
      : getOnlinePaymentCopy(onlineMethod, t);

  const isCashSelected = value === 'cash_at_delivery' && eligible && deliveryPaymentAllowed;
  const capReason =
    maxExceeded && maxOrderAmount != null && maxOrderAmount > 0
      ? getCashAtDeliveryCapReason(maxOrderAmount, currency, isFr)
      : null;

  return (
    <Box sx={{ mb: 3 }} data-testid="cash-at-delivery-payment-selector">
      <Typography variant="subtitle2" sx={{ mb: 1.5, color: 'text.secondary' }}>
        {isFr ? 'Mode de paiement' : 'Payment method'}
      </Typography>
      <Stack spacing={1.5}>
        {hasActiveOnlineRail && (payNowEnabled || payAfterConfirm) ? (
          <Card
            variant="outlined"
            onClick={() => {
              if (!disabled) onChange('online');
            }}
            sx={{
              p: 2,
              cursor: disabled ? 'default' : 'pointer',
              borderColor: !isCashSelected ? 'primary.main' : 'grey.300',
              borderWidth: !isCashSelected ? 2 : 1,
              bgcolor: !isCashSelected ? 'rgba(10,79,181,0.04)' : 'background.paper',
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
            }}
            data-testid="payment-option-online-delivery"
          >
            <Radio
              checked={!isCashSelected}
              onChange={() => onChange('online')}
              disabled={disabled}
              inputProps={
                mobileMoneyCopy ? { 'aria-label': mobileMoneyCopy.label } : undefined
              }
            />
            <CreditCard color={!isCashSelected ? 'primary' : 'action'} />
            <Box sx={{ flex: 1 }}>
              <Typography variant="body1" fontWeight={600}>
                {mobileMoneyCopy
                  ? mobileMoneyCopy.label
                  : isFr
                    ? 'Carte bancaire'
                    : 'Credit or Debit Card'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {mobileMoneyCopy?.description ??
                  (isFr
                    ? 'Payez directement depuis l’application.'
                    : 'Pay directly in the app.')}
              </Typography>
            </Box>
          </Card>
        ) : null}

        {showPayOnDelivery ? (
        <Card
          variant="outlined"
          onClick={() => {
            if (eligible && !disabled) onChange('cash_at_delivery');
          }}
          sx={{
            p: 2,
            cursor: eligible && !disabled ? 'pointer' : 'not-allowed',
            opacity: eligible ? 1 : 0.65,
            borderColor: isCashSelected ? 'primary.main' : 'grey.300',
            borderWidth: isCashSelected ? 2 : 1,
            bgcolor: isCashSelected ? 'rgba(4,120,87,0.05)' : 'background.paper',
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
          }}
          data-testid="payment-option-cash-at-delivery"
        >
          <Radio
            checked={isCashSelected}
            inputProps={{
              'aria-label': isFr ? 'Paiement à la livraison' : 'Pay on delivery',
            }}
            onChange={() => {
              if (eligible) onChange('cash_at_delivery');
            }}
            disabled={!eligible || disabled}
          />
          <PaymentsOutlined color={eligible ? 'success' : 'disabled'} />
          <Box sx={{ flex: 1 }}>
            <Typography variant="body1" fontWeight={600}>
              {isFr ? 'Paiement à la livraison' : 'Pay on delivery'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {capReason
                ? capReason
                : isFr
                  ? 'Payez le livreur en espèces ou par Mobile Money à la livraison.'
                  : 'Pay the courier in cash or Mobile Money on delivery.'}
            </Typography>
          </Box>
        </Card>
        ) : null}
      </Stack>
    </Box>
  );
};
