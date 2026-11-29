import { ExpandMore, Schedule } from '@mui/icons-material';
import { Accordion, AccordionDetails, AccordionSummary, Box, Button, Divider, Stack, TextField, Typography } from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type RentalBufferColumns,
  type RentalBufferLocationSettings,
  useRentalBufferSettings,
} from '../../hooks/useRentalBufferSettings';
import { parseBufferHours } from '../../utils/rentals/rentalBufferInputs';
import { RentalBufferTimelineIllustration } from './RentalBufferTimelineIllustration';

interface PairProps {
  value: { pickup: string; buffer: string };
  defaults: { pickup: number; buffer: number };
  onChange: (next: { pickup: string; buffer: string }) => void;
}

function HoursPair({ value, defaults, onChange }: PairProps) {
  const { t } = useTranslation();
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
      <TextField
        label={t('business.rentals.buffers.pickupLabel', 'Pickup window (hours after start)')}
        placeholder={t('business.rentals.buffers.defaultHours', 'Default ({{hours}}h)', { hours: defaults.pickup })}
        value={value.pickup}
        onChange={(e) => onChange({ ...value, pickup: e.target.value })}
        type="number"
        inputProps={{ min: 1, max: 24, step: 1 }}
        InputLabelProps={{ shrink: true }}
        fullWidth
      />
      <TextField
        label={t('business.rentals.buffers.bufferLabel', 'Return grace (hours after end)')}
        placeholder={t('business.rentals.buffers.defaultHours', 'Default ({{hours}}h)', { hours: defaults.buffer })}
        value={value.buffer}
        onChange={(e) => onChange({ ...value, buffer: e.target.value })}
        type="number"
        inputProps={{ min: 0, max: 24, step: 1 }}
        InputLabelProps={{ shrink: true }}
        fullWidth
      />
    </Stack>
  );
}

function pairFrom(columns: RentalBufferColumns): { pickup: string; buffer: string } {
  return {
    pickup: columns.rental_pickup_window_hours == null ? '' : String(columns.rental_pickup_window_hours),
    buffer: columns.rental_return_buffer_hours == null ? '' : String(columns.rental_return_buffer_hours),
  };
}

function columnsFrom(pair: { pickup: string; buffer: string }): RentalBufferColumns | null {
  const pickup = parseBufferHours(pair.pickup, 1);
  const buffer = parseBufferHours(pair.buffer, 0);
  if (pickup === undefined || buffer === undefined) return null;
  return { rental_pickup_window_hours: pickup, rental_return_buffer_hours: buffer };
}

interface SectionProps {
  title: string;
  hint: string;
  initial: RentalBufferColumns;
  defaults: { pickup: number; buffer: number };
  onSave: (columns: RentalBufferColumns) => Promise<void>;
  testId: string;
}

function HoursSection({ title, hint, initial, defaults, onSave, testId }: SectionProps) {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const [pair, setPair] = useState(pairFrom(initial));
  const [saving, setSaving] = useState(false);
  useEffect(() => setPair(pairFrom(initial)), [initial]);
  const save = async () => {
    const columns = columnsFrom(pair);
    if (!columns) {
      enqueueSnackbar(t('business.rentals.buffers.invalid', 'Pickup window is 1–24 hours and return grace is 0–24 hours.'), { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      await onSave(columns);
      enqueueSnackbar(t('business.rentals.buffers.saved', 'Rental rules saved'), { variant: 'success' });
    } catch (error: any) {
      enqueueSnackbar(error?.response?.data?.message || t('business.rentals.saveFailed', 'Save failed'), { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Box data-testid={testId}>
      <Typography variant="subtitle2">{title}</Typography>
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>{hint}</Typography>
      <HoursPair value={pair} defaults={defaults} onChange={setPair} />
      <Button variant="outlined" size="small" sx={{ mt: 1 }} disabled={saving} onClick={() => void save()}>
        {t('common.save', 'Save')}
      </Button>
    </Box>
  );
}

function locationDefaults(loc: RentalBufferLocationSettings, fallback: { pickup: number; buffer: number }) {
  const inherits = loc.rental_pickup_window_hours == null && loc.rental_return_buffer_hours == null;
  if (!inherits) return fallback;
  return { pickup: loc.effective.pickup_window_hours, buffer: loc.effective.return_buffer_hours };
}

/** Business defaults and location overrides for the pickup window and return grace. */
export function RentalBufferSettingsCard() {
  const { t } = useTranslation();
  const { settings, saveBusiness, saveLocation } = useRentalBufferSettings();
  if (!settings) return null;
  const platform = {
    pickup: settings.platform_defaults.pickup_window_hours,
    buffer: settings.platform_defaults.return_buffer_hours,
  };
  const business = {
    pickup: settings.business.rental_pickup_window_hours ?? platform.pickup,
    buffer: settings.business.rental_return_buffer_hours ?? platform.buffer,
  };
  return (
    <Accordion disableGutters sx={{ mb: 2, borderRadius: 2, '&:before': { display: 'none' } }} data-testid="rental-buffer-settings">
      <AccordionSummary expandIcon={<ExpandMore />}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Schedule color="primary" fontSize="small" />
          <Typography variant="subtitle1">{t('business.rentals.buffers.title', 'Pickup & return rules')}</Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <RentalBufferTimelineIllustration
            pickupHours={business.pickup}
            bufferHours={business.buffer}
            label={t('business.rentals.buffers.illustration', 'Timeline: the renter picks up within {{pickup}} hours of the start, and the item is free again {{buffer}} hours after the return is due.', { pickup: business.pickup, buffer: business.buffer })}
            pickupCaption={t('business.rentals.buffers.pickupCaption', 'Pickup window')}
            rentalCaption={t('business.rentals.buffers.rentalCaption', 'Rental')}
            bufferCaption={t('business.rentals.buffers.bufferCaption', 'Grace & turnaround')}
          />
          <Typography variant="body2" color="text.secondary">
            {t('business.rentals.buffers.body', 'A booking not picked up in the pickup window is cancelled; a paid reservation fee stays with you. Late fees apply to hourly listings only, after the return grace. Between two rentals the item stays unavailable for the return grace, so you can receive and check it. If an earlier rental comes back late, the next pickup window starts when the item is back.')}
          </Typography>
          <HoursSection
            testId="rental-buffer-business"
            title={t('business.rentals.buffers.businessTitle', 'All locations')}
            hint={t('business.rentals.buffers.businessHint', 'Leave empty to use the platform default ({{pickup}}h pickup, {{buffer}}h grace).', { pickup: platform.pickup, buffer: platform.buffer })}
            initial={settings.business}
            defaults={platform}
            onSave={saveBusiness}
          />
          {settings.locations.map((loc) => (
            <React.Fragment key={loc.id}>
              <Divider />
              <HoursSection
                testId={`rental-buffer-location-${loc.id}`}
                title={loc.name}
                hint={t('business.rentals.buffers.locationHint', 'Overrides the business default for this location. A listing can override it again.')}
                initial={loc}
                defaults={locationDefaults(loc, business)}
                onSave={(columns) => saveLocation(loc.id, columns)}
              />
            </React.Fragment>
          ))}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
