import {
  MyLocation as MyLocationIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useMemo, useState } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { environment } from '../../../config/environment';
import { isAfricanMarketCountry } from '../../../constants/marketCountries';
import { useCountryStateCity } from '../../../hooks/useCountryStateCity';
import { useCurrentLocation } from '../../../hooks/useCurrentLocation';
import { useGooglePlacesAutocomplete } from '../../../hooks/useGooglePlacesAutocomplete';
import { getCountryStateCity } from '../../../utils/countryStateCityLoader';
import {
  findCountryCodeFromGeocodeName,
  findMatchedCityName,
  findMatchedStateNameForCountry,
} from '../../../utils/locationAddressMatch';
import { parseGooglePlaceAddress } from '../../../utils/parseGooglePlaceAddress';
import { useSignupWizardUi } from '../wizard/SignupWizardUiContext';
import type { SignupFormValues } from '../wizard/types';

export const StoreLocationStep: React.FC = () => {
  const { t } = useTranslation();
  const { postalCodeRequired, signupCountryCodes } = useSignupWizardUi();
  const { module: countryStateCity } = useCountryStateCity();
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<SignupFormValues>();

  const country = useWatch({ control, name: 'country' }) || '';
  const street = useWatch({ control, name: 'storeLocation.street' }) || '';
  const region = useWatch({ control, name: 'storeLocation.region' }) || '';
  const city = useWatch({ control, name: 'storeLocation.city' }) || '';
  const postalCode = useWatch({ control, name: 'storeLocation.postalCode' }) || '';

  const {
    getCurrentLocation,
    loading: locationLoading,
    error: locationHookError,
  } = useCurrentLocation();
  const [locationBanner, setLocationBanner] = useState<string | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [streetInputEl, setStreetInputEl] = useState<HTMLInputElement | null>(null);

  const hidePostal = isAfricanMarketCountry(country);
  const hasFilledAddress = Boolean(street.trim() && city.trim() && region.trim());

  const addressStates = useMemo(
    () =>
      countryStateCity && country
        ? countryStateCity.State.getStatesOfCountry(country)
        : [],
    [countryStateCity, country]
  );

  const selectedStateCode = useMemo(() => {
    if (!region) return '';
    return addressStates.find((s) => s.name === region)?.isoCode ?? '';
  }, [addressStates, region]);

  const addressCities = useMemo(() => {
    if (!countryStateCity || !country || !selectedStateCode) return [];
    return countryStateCity.City.getCitiesOfState(country, selectedStateCode);
  }, [countryStateCity, country, selectedStateCode]);

  const placesApiKey = environment.googleMapsBrowserApiKey;

  useGooglePlacesAutocomplete(streetInputEl, {
    apiKey: placesApiKey,
    countryRestriction: country || null,
    enabled: Boolean(placesApiKey),
    onPlaceSelected: (place) => {
      void (async () => {
        const parsed = parseGooglePlaceAddress(place);
        const targetCountry = country || parsed.country || '';
        const stateName = targetCountry
          ? await findMatchedStateNameForCountry(parsed.state, targetCountry)
          : parsed.state;
        const { State } = await getCountryStateCity();
        const stateIso =
          targetCountry && stateName
            ? State.getStatesOfCountry(targetCountry).find(
                (s) => s.name === stateName
              )?.isoCode || ''
            : '';
        const cityName =
          targetCountry && stateIso
            ? await findMatchedCityName(parsed.city, targetCountry, stateIso)
            : (parsed.city || '').trim();

        setValue('storeLocation.street', parsed.address_line_1 || '', {
          shouldDirty: true,
        });
        setValue('storeLocation.region', stateName || '', { shouldDirty: true });
        setValue('storeLocation.city', cityName || '', { shouldDirty: true });
        if (parsed.postal_code) {
          setValue('storeLocation.postalCode', parsed.postal_code, {
            shouldDirty: true,
          });
        }
        if (parsed.latitude != null) {
          setValue('storeLocation.latitude', parsed.latitude);
        }
        if (parsed.longitude != null) {
          setValue('storeLocation.longitude', parsed.longitude);
        }
        setManualMode(false);
      })();
    },
  });

  const handleUseCurrentLocation = useCallback(async () => {
    setLocationBanner(null);
    try {
      const loc = await getCurrentLocation();
      if (!loc.address) {
        setLocationBanner(
          t(
            'signupPage.locationUnavailable',
            'Could not resolve address from your location.'
          )
        );
        return;
      }
      const countryCode = await findCountryCodeFromGeocodeName(loc.country || '');
      const allowed =
        countryCode &&
        signupCountryCodes.includes(countryCode) &&
        (!country || country === countryCode)
          ? countryCode
          : country || '';
      if (!allowed) {
        setLocationBanner(
          t(
            'signupPage.countryNotSupported',
            'We could not match your country to a supported region. Please enter your address manually.'
          )
        );
        return;
      }
      const stateName = await findMatchedStateNameForCountry(loc.state, allowed);
      const { State } = await getCountryStateCity();
      const stateIso =
        State.getStatesOfCountry(allowed).find((s) => s.name === stateName)
          ?.isoCode || '';
      const cityName =
        allowed && stateIso
          ? await findMatchedCityName(loc.city, allowed, stateIso)
          : (loc.city || '').trim();

      setValue('storeLocation.street', loc.address || '', { shouldDirty: true });
      if (!country) setValue('country', allowed, { shouldDirty: true });
      setValue('storeLocation.region', stateName || '', { shouldDirty: true });
      setValue('storeLocation.city', cityName || '', { shouldDirty: true });
      if (loc.latitude != null) setValue('storeLocation.latitude', loc.latitude);
      if (loc.longitude != null) setValue('storeLocation.longitude', loc.longitude);
      setManualMode(false);
    } catch (e: unknown) {
      setLocationBanner(
        (e instanceof Error ? e.message : '') ||
          t(
            'signupPage.locationFailed',
            'Unable to get your location. Check permissions and try again.'
          )
      );
    }
  }, [country, getCurrentLocation, setValue, signupCountryCodes, t]);

  return (
    <Stack spacing={1.5}>
      {locationHookError && (
        <Alert severity="warning" sx={{ py: 0.5, borderRadius: 0 }}>
          {locationHookError}
        </Alert>
      )}
      {locationBanner && (
        <Alert
          severity="info"
          onClose={() => setLocationBanner(null)}
          sx={{ py: 0.5, borderRadius: 0 }}
        >
          {locationBanner}
        </Alert>
      )}

      <Controller
        name="storeLocation.street"
        control={control}
        render={({ field }) => (
          <TextField
            {...field}
            inputRef={setStreetInputEl}
            fullWidth
            size="small"
            label={t('signupPage.searchStoreAddress', 'Search your store address')}
            required
            error={Boolean(errors.storeLocation?.street)}
            helperText={
              errors.storeLocation?.street?.message === 'storeAddressNotFound'
                ? t(
                    'signupPage.storeAddressNotFound',
                    'We could not find this address. Pick one from the suggestions, or tap "Enter address manually".'
                  )
                : errors.storeLocation?.street?.message === 'storeAddressRequired'
                  ? t('signupPage.storeAddressRequired', 'Enter your store address.')
                  : errors.storeLocation?.street?.message
            }
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" color="action" />
                </InputAdornment>
              ),
            }}
          />
        )}
      />

      <Button
        fullWidth
        variant="outlined"
        size="medium"
        sx={{ py: 1, borderRadius: 0 }}
        startIcon={
          locationLoading ? (
            <CircularProgress size={18} color="inherit" />
          ) : (
            <MyLocationIcon />
          )
        }
        onClick={handleUseCurrentLocation}
        disabled={locationLoading}
      >
        {t('signupPage.useCurrentLocation', 'Use current location')}
      </Button>

      {hasFilledAddress && !manualMode ? (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            p: 1.5,
            border: 1,
            borderColor: 'divider',
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" fontWeight={600}>
              {street}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {[city, region, postalCode].filter(Boolean).join(', ')}
            </Typography>
          </Box>
          <Button
            type="button"
            size="small"
            onClick={() => setManualMode(true)}
            sx={{ textTransform: 'none', fontWeight: 600, flexShrink: 0 }}
          >
            {t('common.edit', 'Edit')}
          </Button>
        </Box>
      ) : null}

      {!manualMode && !hasFilledAddress ? (
        <Box>
          <Button
            type="button"
            size="small"
            onClick={() => setManualMode(true)}
            sx={{ textTransform: 'none', fontWeight: 600, px: 0 }}
          >
            {t('signupPage.enterAddressManually', 'Enter address manually')}
          </Button>
        </Box>
      ) : null}

      {manualMode ? (
        <Stack spacing={1.5}>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
            <Controller
              name="storeLocation.region"
              control={control}
              render={({ field }) => (
                <Autocomplete
                  freeSolo
                  options={addressStates.map((s) => s.name)}
                  value={field.value || ''}
                  onInputChange={(_, value) => field.onChange(value)}
                  onChange={(_, value) => {
                    field.onChange(value || '');
                    setValue('storeLocation.city', '');
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      size="small"
                      label={t('completeProfile.state', 'State / Region')}
                      required
                      error={Boolean(errors.storeLocation?.region)}
                      helperText={errors.storeLocation?.region?.message}
                    />
                  )}
                />
              )}
            />
            <Controller
              name="storeLocation.city"
              control={control}
              render={({ field }) => (
                <Autocomplete
                  freeSolo
                  options={addressCities.map((c) => c.name)}
                  value={field.value || ''}
                  onInputChange={(_, value) => field.onChange(value)}
                  onChange={(_, value) => field.onChange(value || '')}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      size="small"
                      label={t('completeProfile.city', 'City')}
                      required
                      error={Boolean(errors.storeLocation?.city)}
                      helperText={errors.storeLocation?.city?.message}
                    />
                  )}
                />
              )}
            />
          </Box>

          {!hidePostal ? (
            <Controller
              name="storeLocation.postalCode"
              control={control}
              render={({ field }) => (
                <TextField
                  {...field}
                  fullWidth
                  size="small"
                  label={t('completeProfile.postalCode', 'Postal code')}
                  required={postalCodeRequired}
                  error={Boolean(errors.storeLocation?.postalCode)}
                  helperText={errors.storeLocation?.postalCode?.message}
                />
              )}
            />
          ) : null}
        </Stack>
      ) : null}

      {postalCodeRequired && hasFilledAddress && !postalCode.trim() && !manualMode ? (
        <Controller
          name="storeLocation.postalCode"
          control={control}
          render={({ field }) => (
            <TextField
              {...field}
              fullWidth
              size="small"
              label={t('completeProfile.postalCode', 'Postal code')}
              required
              error={Boolean(errors.storeLocation?.postalCode)}
              helperText={errors.storeLocation?.postalCode?.message}
            />
          )}
        />
      ) : null}
    </Stack>
  );
};
