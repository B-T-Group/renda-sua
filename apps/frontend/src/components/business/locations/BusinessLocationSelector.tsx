import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Box,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';

export interface SelectableLocation {
  id: string;
  name?: string | null;
  is_restaurant?: boolean | null;
}

export function LocationTypeChip({
  isRestaurant,
}: {
  isRestaurant?: boolean | null;
}) {
  const { t } = useTranslation();
  return (
    <Chip
      size="small"
      color={isRestaurant ? 'warning' : 'primary'}
      variant="outlined"
      sx={{ flexShrink: 0 }}
      label={
        isRestaurant
          ? t('locationPicker.restaurant', 'Restaurant')
          : t('locationPicker.store', 'Store')
      }
    />
  );
}

/** Location dropdown, using the same Select control as the inventory location picker. */
export default function BusinessLocationSelector({
  locations,
  value,
  onChange,
  disabled = false,
  details,
  testId = 'business-location-selector',
}: {
  locations: SelectableLocation[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  details?: Record<string, string>;
  testId?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  if (!locations.length) return null;
  const nameOf = (l: SelectableLocation) =>
    l.name?.trim() || t('locationPicker.unnamed', 'Location');

  return (
    <FormControl
      fullWidth
      size="small"
      disabled={disabled || locations.length < 2}
      sx={{ mb: 2 }}
    >
      <InputLabel id={id + '-label'} shrink>
        {locations.length > 1
          ? t('locationPicker.change', 'Switch location')
          : t('locationPicker.label', 'Location')}
      </InputLabel>
      <Select
        labelId={id + '-label'}
        id={id}
        value={locations.some((l) => l.id === value) ? value : ''}
        notched
        label={
          locations.length > 1
            ? t('locationPicker.change', 'Switch location')
            : t('locationPicker.label', 'Location')
        }
        IconComponent={ExpandMoreIcon}
        onChange={(e) => {
          if (e.target.value && e.target.value !== value)
            onChange(e.target.value);
        }}
        data-testid={testId}
        inputProps={{ 'data-testid': testId + '-input' }}
        sx={{ bgcolor: 'background.paper', borderRadius: 2 }}
        renderValue={(selected) => {
          const l = locations.find((item) => item.id === selected);
          if (!l) return null;
          return (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                minWidth: 0,
              }}
            >
              <Typography noWrap fontWeight={700} sx={{ flex: 1, minWidth: 0 }}>
                {nameOf(l)}
              </Typography>
              <LocationTypeChip isRestaurant={l.is_restaurant} />
            </Box>
          );
        }}
      >
        {locations.map((l) => (
          <MenuItem
            key={l.id}
            value={l.id}
            data-testid={testId + '-option-' + l.id}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                width: '100%',
                minWidth: 0,
              }}
            >
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography
                  fontWeight={l.id === value ? 700 : 500}
                  sx={{ whiteSpace: 'normal' }}
                >
                  {nameOf(l)}
                </Typography>
                {details?.[l.id] ? (
                  <Typography variant="caption" color="text.secondary">
                    {details[l.id]}
                  </Typography>
                ) : null}
              </Box>
              <LocationTypeChip isRestaurant={l.is_restaurant} />
            </Box>
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
