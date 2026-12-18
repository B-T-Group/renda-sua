import LocationCityIcon from '@mui/icons-material/LocationCity';
import {
  Alert,
  Autocomplete,
  Box,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BOOST_RADIUS_OPTIONS,
  normalizeCitySearch,
  type BoostTargetMode,
} from '../../../utils/businessBoosts';
import { BoostRadiusCircle } from './BoostParts';

export interface BoostAreaSelectorProps {
  mode: BoostTargetMode;
  onModeChange: (mode: BoostTargetMode) => void;
  locationName: string;
  locationCity?: string | null;
  radius: number;
  onRadiusChange: (km: number) => void;
  canBoostLocation: boolean;
  countryCode: string | null;
  cities: string[];
  citiesLoading: boolean;
  selectedCity: string | null;
  onCityChange: (city: string | null) => void;
}

export const BoostAreaSelector: React.FC<BoostAreaSelectorProps> = ({
  mode,
  onModeChange,
  locationName,
  locationCity,
  radius,
  onRadiusChange,
  canBoostLocation,
  countryCode,
  cities,
  citiesLoading,
  selectedCity,
  onCityChange,
}) => {
  const { t } = useTranslation();

  const filterOptions = useMemo(
    () => (options: string[], state: { inputValue: string }) => {
      const q = normalizeCitySearch(state.inputValue);
      if (!q) return options.slice(0, 60);
      return options.filter((c) => normalizeCitySearch(c).includes(q)).slice(0, 60);
    },
    []
  );

  const aroundName = locationCity ? locationName + ', ' + locationCity : locationName;

  return (
    <Stack spacing={2}>
      <ToggleButtonGroup
        exclusive
        fullWidth
        color="primary"
        size="small"
        value={mode}
        onChange={(_e, next: BoostTargetMode | null) => {
          if (next) onModeChange(next);
        }}
        aria-label={t('business.boosts.create.area.title', 'Where your ad shows')}
      >
        <ToggleButton value="area" data-testid="boost-mode-area">
          {t('business.boosts.create.area.modeArea', 'Around your store')}
        </ToggleButton>
        <ToggleButton value="city" data-testid="boost-mode-city">
          {t('business.boosts.create.area.modeCity', 'Whole city')}
        </ToggleButton>
      </ToggleButtonGroup>

      {mode === 'area' ? (
        <>
          <BoostRadiusCircle km={radius} label={locationName} />
          <Typography>
            {t('business.boosts.create.area.around', 'Around {{name}}', { name: aroundName })}
          </Typography>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            {BOOST_RADIUS_OPTIONS.map((km) => (
              <Chip
                key={km}
                data-testid={'boost-radius-' + km}
                label={km + ' km'}
                color={km === radius ? 'primary' : 'default'}
                variant={km === radius ? 'filled' : 'outlined'}
                onClick={() => onRadiusChange(km)}
              />
            ))}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {t('business.boosts.create.area.hint', 'People within this distance of your store can see your ad.')}
          </Typography>
          {!canBoostLocation ? (
            <Alert severity="warning">
              {t('business.boosts.create.area.noAddress', 'Add your store address before boosting it.')}
            </Alert>
          ) : null}
        </>
      ) : (
        <>
          <Paper
            variant="outlined"
            data-testid="boost-city-summary"
            sx={{
              p: 2,
              borderRadius: 3,
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              bgcolor: 'action.hover',
            }}
          >
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <LocationCityIcon />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" fontWeight={600} noWrap>
                {selectedCity
                  ? t('business.boosts.create.area.wholeCitySelected', 'Whole city · {{city}}', { city: selectedCity })
                  : t('business.boosts.create.area.modeCity', 'Whole city')}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {selectedCity
                  ? t('business.boosts.create.area.cityHintSelected', 'People across {{city}} can see your ad.', { city: selectedCity })
                  : t('business.boosts.create.area.cityHint', 'Pick any city in your country to show your ad across the whole city.')}
              </Typography>
            </Box>
          </Paper>

          {!countryCode ? (
            <Alert severity="warning" data-testid="boost-city-no-country">
              {t('business.boosts.create.area.noCountry', 'Add your store country before choosing a city.')}
            </Alert>
          ) : citiesLoading ? (
            <Stack direction="row" spacing={1} alignItems="center">
              <CircularProgress size={18} />
              <Typography variant="body2" color="text.secondary">
                {t('business.boosts.create.area.loadingCities', 'Loading cities…')}
              </Typography>
            </Stack>
          ) : (
            <Autocomplete
              options={cities}
              value={selectedCity}
              onChange={(_e, val) => onCityChange(val)}
              filterOptions={filterOptions}
              noOptionsText={t('business.boosts.create.area.noCityMatch', 'No matching city found')}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={t('business.boosts.create.area.cityLabel', 'City')}
                  placeholder={t('business.boosts.create.area.cityPlaceholder', 'Search a city')}
                  inputProps={{ ...params.inputProps, 'data-testid': 'boost-city-input' }}
                />
              )}
            />
          )}
        </>
      )}
    </Stack>
  );
};
