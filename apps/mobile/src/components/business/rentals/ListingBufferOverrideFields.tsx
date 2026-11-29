import { StyleSheet, View } from 'react-native';
import { Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { useRentalBufferSettings } from '../../../hooks/useRentalBufferSettings';

interface Props {
  locationId: string;
  pickup: string;
  buffer: string;
  onChange: (next: { pickup: string; buffer: string }) => void;
}

/** Optional per-listing pickup window / return grace; empty inherits the location value (rentals_buffers_enabled). */
export function ListingBufferOverrideFields({ locationId, pickup, buffer, onChange }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { settings } = useRentalBufferSettings();
  if (!settings?.enabled) return null;
  const effective = settings.locations.find((loc) => loc.id === locationId)?.effective ?? settings.platform_defaults;
  return (
    <View testID="listing-buffer-overrides" style={styles.wrap}>
      <TextInput
        mode="outlined"
        keyboardType="number-pad"
        label={t('business.rentals.buffers.listingPickup', 'Pickup window override (h)')}
        placeholder={t('business.rentals.buffers.defaultHours', 'Default ({{hours}}h)', { hours: effective.pickup_window_hours })}
        value={pickup}
        onChangeText={(v) => onChange({ pickup: v, buffer })}
      />
      <TextInput
        mode="outlined"
        keyboardType="number-pad"
        label={t('business.rentals.buffers.listingBuffer', 'Return grace override (h)')}
        placeholder={t('business.rentals.buffers.defaultHours', 'Default ({{hours}}h)', { hours: effective.return_buffer_hours })}
        value={buffer}
        onChangeText={(v) => onChange({ pickup, buffer: v })}
      />
      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
        {t('business.rentals.buffers.listingHint', 'Leave empty to use the location rule.')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, marginBottom: 12 },
});
