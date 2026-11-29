import { Stack, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useRentalBufferSettings } from '../../hooks/useRentalBufferSettings';

interface Props {
  locationId: string;
  pickup: string;
  buffer: string;
  onChange: (next: { pickup: string; buffer: string }) => void;
}

/** Optional per-listing pickup window / return grace; empty inherits the location value (rentals_buffers_enabled). */
export function ListingBufferOverrideFields({ locationId, pickup, buffer, onChange }: Props) {
  const { t } = useTranslation();
  const { settings } = useRentalBufferSettings();
  if (!settings?.enabled) return null;
  const effective = settings.locations.find((loc) => loc.id === locationId)?.effective ?? settings.platform_defaults;
  const hint = t('business.rentals.buffers.listingHint', 'Leave empty to use the location rule.');
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} data-testid="listing-buffer-overrides">
      <TextField
        label={t('business.rentals.buffers.listingPickup', 'Pickup window override (h)')}
        placeholder={t('business.rentals.buffers.defaultHours', 'Default ({{hours}}h)', { hours: effective.pickup_window_hours })}
        value={pickup}
        onChange={(e) => onChange({ pickup: e.target.value, buffer })}
        type="number"
        inputProps={{ min: 1, max: 24, step: 1 }}
        InputLabelProps={{ shrink: true }}
        helperText={hint}
        fullWidth
      />
      <TextField
        label={t('business.rentals.buffers.listingBuffer', 'Return grace override (h)')}
        placeholder={t('business.rentals.buffers.defaultHours', 'Default ({{hours}}h)', { hours: effective.return_buffer_hours })}
        value={buffer}
        onChange={(e) => onChange({ pickup, buffer: e.target.value })}
        type="number"
        inputProps={{ min: 0, max: 24, step: 1 }}
        InputLabelProps={{ shrink: true }}
        helperText={hint}
        fullWidth
      />
    </Stack>
  );
}
