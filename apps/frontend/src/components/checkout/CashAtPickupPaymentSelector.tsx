import {
  CreditCard,
  PaymentsOutlined,
  StorefrontOutlined,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Radio,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  type CashPickupBlockerLike,
  type CheckoutPaymentMethodChoice,
  formatCashPickupBlockerMessage,
} from '../../utils/cashAtPickup';

import { getOnlinePaymentCopy } from '../../utils/onlinePaymentCopy';

export interface CashAtPickupPaymentSelectorProps {
  value: CheckoutPaymentMethodChoice;
  onChange: (next: CheckoutPaymentMethodChoice) => void;
  hasActiveOnlineRail: boolean;
  cashOnlyMarket: boolean;
  cashAtPickupEligible: boolean;
  onlineMethod?: 'STRIPE' | 'MOBILE_MONEY';
  maxCashOrderAmount?: number | null;
  currency?: string;
  formatCurrency?: (amount: number, currency?: string) => string;
  blocker?: CashPickupBlockerLike | null;
  disabled?: boolean;
  onSwitchToPickup?: () => void;
}

export const CashAtPickupPaymentSelector: React.FC<
  CashAtPickupPaymentSelectorProps
> = ({
  value,
  onChange,
  hasActiveOnlineRail,
  cashOnlyMarket,
  cashAtPickupEligible,
  onlineMethod,
  maxCashOrderAmount,
  currency,
  formatCurrency,
  blocker,
  disabled = false,
  onSwitchToPickup,
}) => {
  const { t } = useTranslation();
  const mobileMoneyCopy =
    onlineMethod === 'MOBILE_MONEY'
      ? getOnlinePaymentCopy(onlineMethod, t)
      : null;
  const showOnlineOption = hasActiveOnlineRail && !cashOnlyMarket;
  const showCashOption = cashOnlyMarket || cashAtPickupEligible;

  if (!showCashOption && !blocker) return null;

  const isCashSelected = value === 'cash_at_pickup';
  const formattedCap =
    maxCashOrderAmount != null && maxCashOrderAmount > 0 && formatCurrency
      ? formatCurrency(maxCashOrderAmount, currency)
      : null;

  return (
    <Box sx={{ mb: 3 }} data-testid="cash-at-pickup-payment-selector">
      <Typography variant="subtitle2" sx={{ mb: 1.5, color: 'text.secondary' }}>
        {t('checkout.paymentMethod', 'Payment method')}
      </Typography>

      <Stack spacing={1.5}>
        {showOnlineOption ? (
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
            data-testid="payment-option-online"
          >
            <Radio
              checked={!isCashSelected}
              onChange={() => onChange('online')}
              disabled={disabled}
              inputProps={{
                'aria-label':
                  mobileMoneyCopy?.label ??
                  (onlineMethod === 'STRIPE'
                    ? t('checkout.stripeMethod', 'Credit or Debit Card')
                    : t(
                        'checkout.cashAtPickup.onlineOptionLabel',
                        'Online payment'
                      )),
              }}
            />
            <CreditCard color={!isCashSelected ? 'primary' : 'action'} />
            <Box sx={{ flex: 1 }}>
              <Typography variant="body1" fontWeight={600}>
                {mobileMoneyCopy
                  ? mobileMoneyCopy.label
                  : t('checkout.stripeMethod', 'Credit or Debit Card')}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {mobileMoneyCopy?.description ??
                  t('checkout.cashAtPickup.onlineOptionSub', 'Pay now in the app')}
              </Typography>
            </Box>
          </Card>
        ) : null}

        {showCashOption ? (
          <Card
            variant="outlined"
            onClick={() => {
              if (!disabled) onChange('cash_at_pickup');
            }}
            sx={{
              p: 2,
              cursor: disabled ? 'default' : 'pointer',
              borderColor: isCashSelected ? 'success.main' : 'grey.300',
              borderWidth: isCashSelected ? 2 : 1,
              bgcolor: isCashSelected ? 'rgba(46,125,50,0.05)' : 'background.paper',
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
            }}
            data-testid="payment-option-cash-at-pickup"
          >
            <Radio
              checked={isCashSelected}
              onChange={() => onChange('cash_at_pickup')}
              disabled={disabled}
              color="success"
              inputProps={{
                'aria-label': t(
                  'checkout.cashAtPickup.optionTitle',
                  'Cash at Pickup'
                ),
              }}
            />
            <PaymentsOutlined color={isCashSelected ? 'success' : 'action'} />
            <Box sx={{ flex: 1 }}>
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                flexWrap="wrap"
                useFlexGap
              >
                <Typography variant="body1" fontWeight={600}>
                  {t('checkout.cashAtPickup.optionTitle', 'Cash at Pickup')}
                </Typography>
                <Chip
                  size="small"
                  color="success"
                  label={t(
                    'checkout.cashAtPickup.freeBadge',
                    'Free ($0 fee)'
                  )}
                />
              </Stack>
              <Typography variant="caption" color="text.secondary">
                {cashOnlyMarket
                  ? t(
                      'checkout.cashAtPickup.cashOnlySub',
                      'Pay cash directly at the store · Mobile Money coming soon'
                    )
                  : t(
                      'checkout.cashAtPickup.optionSub',
                      'Pay cash directly at the store · 0% commission & $0 service fee'
                    )}
              </Typography>
              {formattedCap ? (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: 'block', mt: 0.25 }}
                >
                  {t(
                    'checkout.cashAtPickup.maxCapHint',
                    'Store limit: up to {{amount}} per cash order',
                    { amount: formattedCap }
                  )}
                </Typography>
              ) : null}
            </Box>
          </Card>
        ) : null}
      </Stack>

      {isCashSelected && !blocker ? (
        <Alert
          severity="info"
          icon={<StorefrontOutlined fontSize="small" />}
          sx={{ mt: 2 }}
          data-testid="cash-at-pickup-noshow-reminder"
        >
          {t(
            'checkout.cashAtPickup.noShowReminder',
            'Pay the exact cash amount when you collect your order. Please only order what you plan to pick up — repeated no-shows can pause Cash at Pickup on your account.'
          )}
        </Alert>
      ) : null}

      {blocker ? (
        <Alert
          severity="warning"
          sx={{ mt: 2 }}
          data-testid="cash-at-pickup-blocker"
          action={
            blocker.code === 'CASH_ONLY_MARKET_PICKUP_ONLY' && onSwitchToPickup ? (
              <Button color="inherit" size="small" onClick={onSwitchToPickup}>
                {t('checkout.fulfillmentPickup', 'Store pickup')}
              </Button>
            ) : showOnlineOption && isCashSelected ? (
              <Button
                color="inherit"
                size="small"
                onClick={() => onChange('online')}
              >
                {onlineMethod === 'MOBILE_MONEY'
                  ? t(
                      'checkout.cashAtPickup.switchToMobileMoney',
                      'Pay with Mobile Money'
                    )
                  : t('checkout.cashAtPickup.switchToOnline', 'Pay online')}
              </Button>
            ) : undefined
          }
        >
          {formatCashPickupBlockerMessage(blocker, t)}
        </Alert>
      ) : null}
    </Box>
  );
};

export default CashAtPickupPaymentSelector;
