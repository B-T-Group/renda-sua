import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { ListingBuffers } from '../../utils/rentals/rentalBuffers';

/** Pickup window and return grace for a listing; renders nothing when the listing has none. */
export function ListingBufferPolicy({ buffers, hourlyLateFees = false }: { buffers: ListingBuffers | null; hourlyLateFees?: boolean }) {
  const { t } = useTranslation();
  const { colors, typography, spacing } = useTheme();
  if (!buffers) return null;
  const grace = buffers.returnBufferHours;
  const line = { color: colors.text.primary };
  return (
    <View testID="listing-buffer-policy" style={[{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 4 }]}>
      <View style={styles.row}>
        <MaterialCommunityIcons name="clock-outline" size={16} color={colors.primary.main} />
        <Text style={[typography.body2, line]}>
          {t('rentals.buffers.pickupWithin', 'Pick up within {{hours}}h of start time', { hours: buffers.pickupWindowHours })}
        </Text>
      </View>
      {grace > 0 ? (
        <View style={styles.row}>
          <MaterialCommunityIcons name="timer-sand" size={16} color={colors.primary.main} />
          <Text style={[typography.body2, line]}>
            {hourlyLateFees
              ? t('rentals.buffers.returnGrace', '{{hours}}h penalty-free return grace', { hours: grace })
              : t('rentals.buffers.returnGraceNoFee', '{{hours}}h after the end time to return it', { hours: grace })}
          </Text>
        </View>
      ) : null}
      {grace > 0 ? (
        <Text style={[typography.caption, { color: colors.text.secondary }]}>
          {t('rentals.buffers.betweenRentals', 'Times next to another booking include a {{hours}}h return buffer between rentals.', { hours: grace })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
