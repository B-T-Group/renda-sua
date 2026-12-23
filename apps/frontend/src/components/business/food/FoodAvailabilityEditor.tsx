import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ServiceHoursEditor } from '../../admin/ServiceHoursEditor';
import type { FoodAvailabilitySlot } from '../../../types/food';
import {
  editorValueToFoodSlots,
  foodSlotsHaveMultipleWindowsPerDay,
  foodSlotsToEditorValue,
} from '../../../utils/foodHoursEditor';
import { formatFoodSlotsSummary } from '../../../utils/foodAvailabilitySummary';

interface FoodAvailabilityEditorProps {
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
const FoodAvailabilityEditor: React.FC<FoodAvailabilityEditorProps> = ({
  slots,
  onChange,
  disabled = false,
  restaurantItem = false,
  locationSlots = [],
  scheduleConflict = false,
}) => {
  const { t } = useTranslation();
  const custom = slots.length > 0;

  return (
    <Box>
      {restaurantItem ? (
        <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
          <Button
            variant={custom ? 'outlined' : 'contained'}
            disabled={disabled}
            onClick={() => onChange([])}
          >
            {t('business.food.useRestaurantHours', 'Use restaurant hours')}
          </Button>
          <Button
            variant={custom ? 'contained' : 'outlined'}
            disabled={disabled}
            onClick={() => onChange(custom ? slots : locationSlots)}
          >
            {t('business.food.customHours', 'Custom hours')}
          </Button>
          {custom ? (
            <Button disabled={disabled} onClick={() => onChange([])}>
              {t('business.food.resetHours', 'Reset to restaurant hours')}
            </Button>
          ) : null}
        </Stack>
      ) : null}
      {restaurantItem ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t(
            'business.food.restaurantHoursLimit',
            'Restaurant hours: {{hours}}',
            { hours: formatFoodSlotsSummary(locationSlots) || t('business.food.hoursNotSet', 'not set') }
          )}
        </Typography>
      ) : null}
      {custom || !restaurantItem ? (
        <ServiceHoursEditor
          value={foodSlotsToEditorValue(slots)}
          onChange={(value) => onChange(editorValueToFoodSlots(value))}
          disabled={disabled}
          title={t('business.food.servingHours', 'Serving hours')}
          description={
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
        <Alert severity="info">
          {t(
            'business.food.followsRestaurantHours',
            'This item follows the restaurant hours. Choose custom hours to serve it for a shorter time.'
          )}
        </Alert>
      )}
      {foodSlotsHaveMultipleWindowsPerDay(slots) ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {t(
            'business.food.extraWindowsWillBeDropped',
            'This dish had more than one serving window on some days. Saving keeps one window per day.'
          )}
        </Alert>
      ) : null}
      {scheduleConflict ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {t(
            'business.food.hoursConflict',
            'Some saved hours sit outside the current restaurant hours. Customers can order only during the overlap.'
          )}
        </Alert>
      ) : null}
      {!restaurantItem && slots.length === 0 ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t(
            'business.food.noHoursSet',
            'No hours set, so this dish can be ordered at any time.'
          )}
        </Alert>
      ) : null}
    </Box>
  );
};

export default FoodAvailabilityEditor;
