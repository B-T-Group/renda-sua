import React from 'react';
import {
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Typography,
} from '@mui/material';
import { MyLocation } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { DeliveryAddressEmptyState } from './DeliveryAddressEmptyState';
import type { CurrentLocationAddressStatus } from '../../hooks/useCurrentLocationAddress';

export interface CheckoutDeliveryAddressOption {
  address: {
    id: string;
    address_line_1: string;
    city?: string | null;
    state?: string | null;
    postal_code?: string | null;
    is_primary?: boolean | null;
  };
}

export interface CheckoutDeliveryAddressPickerProps {
  addresses: CheckoutDeliveryAddressOption[];
  loading: boolean;
  selectedAddressId: string;
  onSelect: (addressId: string) => void;
  onAddAddress: () => void;
  onUseCurrentLocation?: () => void;
  currentLocationStatus?: CurrentLocationAddressStatus;
  /** Lets the "Change address" action focus the picker. */
  selectRef?: React.Ref<HTMLDivElement>;
}

/**
 * Saved delivery addresses plus "add new" and current location. Same controls
 * as the cart checkout address selection, reused by Buy now.
 */
export const CheckoutDeliveryAddressPicker: React.FC<CheckoutDeliveryAddressPickerProps> = ({
  addresses,
  loading,
  selectedAddressId,
  onSelect,
  onAddAddress,
  onUseCurrentLocation,
  currentLocationStatus = 'idle',
  selectRef,
}) => {
  const { t } = useTranslation();
  const value = addresses.some((a) => a.address.id === selectedAddressId)
    ? selectedAddressId
    : '';

  return (
    <Box ref={selectRef} data-testid="checkout-delivery-address-picker">
      <Typography variant="subtitle1" sx={{ mb: 2 }}>
        {t('checkout.deliveryAddress', 'Delivery Address')}
      </Typography>
      {loading ? (
        <Skeleton variant="rectangular" height={56} />
      ) : addresses.length === 0 ? (
        <DeliveryAddressEmptyState
          status={currentLocationStatus}
          onUseCurrentLocation={() => onUseCurrentLocation?.()}
          onAddAddress={onAddAddress}
        />
      ) : (
        <FormControl fullWidth>
          <InputLabel>{t('checkout.selectAddress', 'Select Address')}</InputLabel>
          <Select
            value={value}
            onChange={(e) => onSelect(String(e.target.value))}
            label={t('checkout.selectAddress', 'Select Address')}
          >
            {addresses.map((addr) => (
              <MenuItem key={addr.address.id} value={addr.address.id}>
                <Box>
                  <Typography variant="body2">
                    {addr.address.address_line_1}
                    {addr.address.is_primary
                      ? ` · ${t('checkout.defaultAddress', 'Default')}`
                      : ''}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {[addr.address.city, addr.address.state, addr.address.postal_code]
                      .filter(Boolean)
                      .join(', ')}
                  </Typography>
                </Box>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      )}
      {!loading && addresses.length > 0 ? (
        <>
          {onUseCurrentLocation ? (
            <Button
              variant="outlined"
              startIcon={<MyLocation />}
              onClick={onUseCurrentLocation}
              disabled={currentLocationStatus === 'resolving'}
              sx={{ mt: 1, mr: 1 }}
            >
              {currentLocationStatus === 'resolving'
                ? t('orders.currentLocationResolving', 'Finding your current location…')
                : t('orders.useCurrentLocation', 'Use my current location')}
            </Button>
          ) : null}
          <Button variant="outlined" onClick={onAddAddress} sx={{ mt: 1 }}>
            {t('checkout.addNewAddress', 'Add New Address')}
          </Button>
        </>
      ) : null}
      {!loading && addresses.length > 0 && !value ? (
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
          {t(
            'checkout.deliveryAddressCheck.chooseAddress',
            'Choose a delivery address to check delivery.'
          )}
        </Typography>
      ) : null}
    </Box>
  );
};

export default CheckoutDeliveryAddressPicker;
