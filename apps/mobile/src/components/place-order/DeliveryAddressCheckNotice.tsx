import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Icon, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { NoticeBanner } from '../common/NoticeBanner';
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
export function DeliveryAddressCheckNotice({
  status,
  category,
  pickupAvailable,
  onChangeAddress,
  onSwitchToPickup,
}: DeliveryAddressCheckNoticeProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();

  if (status === 'checking') {
    return (
      <View
        testID="delivery-address-check-checking"
        style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}
      >
        <ActivityIndicator size="small" color={colors.primary.main} />
        <Text variant="bodySmall" style={{ marginLeft: spacing.sm, color: colors.text.secondary }}>
          {t('checkout.deliveryAddressCheck.checking', 'Checking delivery for this address…')}
        </Text>
      </View>
    );
  }

  if (status === 'available') {
    return (
      <View
        testID="delivery-address-check-available"
        style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}
      >
        <Icon source="check-circle-outline" size={18} color={colors.success.main} />
        <Text variant="bodySmall" style={{ marginLeft: spacing.xs, color: colors.success.dark ?? colors.success.main }}>
          {t('checkout.deliveryAddressCheck.available', 'Delivery is available to this address.')}
        </Text>
      </View>
    );
  }

  if (status !== 'unavailable') return null;

  const copy = deliveryUnavailableCopy(category, pickupAvailable, t);
  const changeAddress = copy.action === 'change_address';
  return (
    <NoticeBanner
      testID="delivery-address-check-unavailable"
      style={{ marginBottom: spacing.sm }}
      tone="warning"
      icon={changeAddress ? 'map-marker-alert-outline' : 'truck-remove-outline'}
      message={copy.message}
      actionLabel={
        changeAddress
          ? t('checkout.deliveryAddressCheck.changeAddress', 'Change address')
          : copy.action === 'pickup'
            ? t('client.placeOrder.switchToPickup', 'Switch to pickup')
            : undefined
      }
      onAction={
        changeAddress ? onChangeAddress : copy.action === 'pickup' ? onSwitchToPickup : undefined
      }
    />
  );
}
