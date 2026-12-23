import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import type { FoodAvailabilitySlot } from '../../../types/food';
import {
  editorRowsToFoodSlots,
  foodSlotsHaveMultipleWindowsPerDay,
  foodSlotsToEditorRows,
} from '../../../utils/foodHoursEditor';
import { formatFoodSlotsSummary } from '../../../utils/foodAvailabilitySummary';
import { OperatingHoursEditor } from '../OperatingHoursEditor';

export interface FoodAvailabilityEditorProps {
  slots: FoodAvailabilitySlot[];
  onChange: (slots: FoodAvailabilitySlot[]) => void;
  disabled?: boolean;
  restaurantItem?: boolean;
  locationSlots?: FoodAvailabilitySlot[];
  scheduleConflict?: boolean;
}

/**
 * Weekly serving hours. Restaurant items start on the restaurant hours.
 * Custom hours replace that weekly schedule and must stay inside it.
 */
export function FoodAvailabilityEditor({
  slots,
  onChange,
  disabled = false,
  restaurantItem = false,
  locationSlots = [],
  scheduleConflict = false,
}: FoodAvailabilityEditorProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const custom = slots.length > 0;

  return (
    <View>
      {restaurantItem ? (
        <View style={styles.modes}>
          <Button
            mode={custom ? 'outlined' : 'contained'}
            disabled={disabled}
            onPress={() => onChange([])}
          >
            {t('business.food.useRestaurantHours', 'Use restaurant hours')}
          </Button>
          <Button
            mode={custom ? 'contained' : 'outlined'}
            disabled={disabled}
            onPress={() => onChange(custom ? slots : locationSlots)}
          >
            {t('business.food.customHours', 'Custom hours')}
          </Button>
          {custom ? (
            <Button disabled={disabled} onPress={() => onChange([])}>
              {t('business.food.resetHours', 'Reset to restaurant hours')}
            </Button>
          ) : null}
        </View>
      ) : null}
      {restaurantItem ? (
        <Text variant="bodySmall" style={[styles.info, { color: colors.text.secondary }]}>
          {t('business.food.restaurantHoursLimit', 'Restaurant hours: {{hours}}', {
            hours:
              formatFoodSlotsSummary(locationSlots) ||
              t('business.food.hoursNotSet', 'not set'),
          })}
        </Text>
      ) : null}
      {custom || !restaurantItem ? (
        <OperatingHoursEditor
          value={foodSlotsToEditorRows(slots)}
          onChange={(rows) => onChange(editorRowsToFoodSlots(rows))}
          disabled={disabled}
          title={t('business.food.servingHours', 'Serving hours')}
          hint={
            restaurantItem
              ? t(
                  'business.food.customHoursHelp',
                  'Custom hours are the full weekly schedule. A day left off is unavailable. Keep every window inside the restaurant hours.'
                )
              : t(
                  'business.food.servingHoursHelp',
                  'Set the times this dish is served. Leave every day empty to keep it on the menu at all times.'
                )
          }
          offDayLabel={t('business.food.notAvailable', 'Not available')}
        />
      ) : (
        <Text variant="bodySmall" style={[styles.info, { color: colors.text.secondary }]}>
          {t(
            'business.food.followsRestaurantHours',
            'This item follows the restaurant hours. Choose custom hours to serve it for a shorter time.'
          )}
        </Text>
      )}
      {foodSlotsHaveMultipleWindowsPerDay(slots) ? (
        <Text variant="bodySmall" style={[styles.warning, { color: colors.warning.main }]}>
          {t(
            'business.food.extraWindowsWillBeDropped',
            'This dish had more than one serving window on some days. Saving keeps one window per day.'
          )}
        </Text>
      ) : null}
      {scheduleConflict ? (
        <Text variant="bodySmall" style={[styles.warning, { color: colors.warning.main }]}>
          {t(
            'business.food.hoursConflict',
            'Some saved hours sit outside the current restaurant hours. Customers can order only during the overlap.'
          )}
        </Text>
      ) : null}
      {!restaurantItem && slots.length === 0 ? (
        <Text variant="bodySmall" style={[styles.info, { color: colors.text.secondary }]}>
          {t(
            'business.food.noHoursSet',
            'No hours set, so this dish can be ordered at any time.'
          )}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  info: { fontStyle: 'italic', marginTop: 8 },
  warning: { marginTop: 8 },
});
