import React from 'react';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import { useTranslation } from 'react-i18next';
import {
  deliveryUnavailableCopy,
  type DeliveryAddressCheckStatus,
  type DeliveryUnavailableCategory,
} from '../../utils/deliveryAddressCheck';

export interface DeliveryAddressCheckNoticeProps {
  status: DeliveryAddressCheckStatus;
  category: DeliveryUnavailableCategory | null | undefined;
  pickupAvailable: boolean;
  onChangeAddress: () => void;
  onSwitchToPickup: () => void;
}

/**
 * Result of the delivery check for the address the shopper selected, shown
 * under the address picker: checking, available, or a plain-language reason.
 */
export const DeliveryAddressCheckNotice: React.FC<DeliveryAddressCheckNoticeProps> = ({
  status,
  category,
  pickupAvailable,
  onChangeAddress,
  onSwitchToPickup,
}) => {
  const { t } = useTranslation();

  if (status === 'checking') {
    return (
      <Box
        data-testid="delivery-address-check-checking"
        sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}
      >
        <CircularProgress size={16} />
        <Typography variant="body2" color="text.secondary">
          {t('checkout.deliveryAddressCheck.checking', 'Checking delivery for this address…')}
        </Typography>
      </Box>
    );
  }

  if (status === 'available') {
    return (
      <Box
        data-testid="delivery-address-check-available"
        sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 2 }}
      >
        <CheckCircleOutline color="success" fontSize="small" />
        <Typography variant="body2" color="success.main">
          {t('checkout.deliveryAddressCheck.available', 'Delivery is available to this address.')}
        </Typography>
      </Box>
    );
  }

  if (status !== 'unavailable') return null;

  const copy = deliveryUnavailableCopy(category, pickupAvailable, (key, fallback) =>
    t(key, fallback)
  );
  const changeAddress = copy.action === 'change_address';
  return (
    <Alert
      data-testid="delivery-address-check-unavailable"
      severity="warning"
      sx={{ mb: 2 }}
      action={
        changeAddress ? (
          <Button color="inherit" size="small" onClick={onChangeAddress}>
            {t('checkout.deliveryAddressCheck.changeAddress', 'Change address')}
          </Button>
        ) : copy.action === 'pickup' ? (
          <Button color="inherit" size="small" onClick={onSwitchToPickup}>
            {t('checkout.fulfillmentPickup', 'Store pickup')}
          </Button>
        ) : undefined
      }
    >
      {copy.message}
    </Alert>
  );
};

export default DeliveryAddressCheckNotice;
