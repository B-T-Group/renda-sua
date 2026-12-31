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
import { useTranslation } from 'react-i18next';
import { environment } from '../../../config/environment';
import { isAfricanMarketCountry } from '../../../constants/marketCountries';
import { useCountryStateCity } from '../../../hooks/useCountryStateCity';
import { useCurrentLocation } from '../../../hooks/useCurrentLocation';
import { useGooglePlacesAutocomplete } from '../../../hooks/useGooglePlacesAutocomplete';
import { getCountryStateCity } from '../../../utils/countryStateCityLoader';
import {
  findMatchedCityName,
  findMatchedStateNameForCountry,
} from '../../../utils/locationAddressMatch';
import { parseGooglePlaceAddress } from '../../../utils/parseGooglePlaceAddress';
import type { PresignupStoreLocation } from './presignupStorage';

interface Props {
  country: string;
  postalCodeRequired: boolean;
  value: PresignupStoreLocation | null | undefined;
  onChange: (next: PresignupStoreLocation) => void;
  error?: string | null;
}

export const PreSignupAddressStep: React.FC<Props> = ({
  country,
  postalCodeRequired,
  value,
  onChange,
  error,
}) => {
  const { t } = useTranslation();
  const { module: countryStateCity } = useCountryStateCity();
  const {
    getCurrentLocation,
    loading: locationLoading,
    error: locationHookError,
  } = useCurrentLocation();

  const [manualMode, setManualMode] = useState(
    Boolean(value?.street && value?.city && value?.region)
  );
  const [banner, setBanner] = useState<string | null>(null);
  const [streetInputEl, setStreetInputEl] = useState<HTMLInputElement | null>(
    null
  );

  const street = value?.street || '';
  const city = value?.city || '';
  const region = value?.region || '';
  const postalCode = value?.postal_code || '';
  const hidePostal = isAfricanMarketCountry(country);

  const update = useCallback(
    (patch: Partial<PresignupStoreLocation>) => {
      onChange({
        street,
        city,
        region,
        postal_code: postalCode,
        latitude: value?.latitude,
        longitude: value?.longitude,
        ...patch,
      });
    },
    [city, onChange, postalCode, region, street, value?.latitude, value?.longitude]
  );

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
        const stateName = country
          ? await findMatchedStateNameForCountry(country, parsed.state)
          : parsed.state;
        const csc = await getCountryStateCity();
        const stateObj = country
          ? csc.State.getStatesOfCountry(country).find(
              (s) => s.name === stateName
            )
          : undefined;
        const cityName =
          country && stateObj
            ? await findMatchedCityName(country, stateObj.isoCode, parsed.city)
            : parsed.city;

        onChange({
          street: parsed.address_line_1 || street,
          city: cityName || parsed.city || '',
          region: stateName || parsed.state || '',
          postal_code: parsed.postal_code || '',
          latitude: parsed.latitude,
          longitude: parsed.longitude,
        });
        setManualMode(true);
        setBanner(null);
      })();
    },
  });

  const handleUseCurrentLocation = async () => {
    setBanner(null);
    const res = await getCurrentLocation();
    if (!res) return;
    const stateName = country
      ? await findMatchedStateNameForCountry(country, res.state || '')
      : res.state || '';
    onChange({
      street: res.address || street || res.city || '',
      city: res.city || '',
      region: stateName || res.state || '',
      postal_code: res.postalCode || '',
      latitude: res.latitude,
      longitude: res.longitude,
    });
    setManualMode(true);
  };

  return (
    <Stack spacing={2}>
      {(error || banner || locationHookError) && (
        <Alert severity="error" sx={{ borderRadius: 2 }}>
          {error || banner || locationHookError}
        </Alert>
      )}

      <TextField
        fullWidth
        label={t('signupPage.searchStoreAddress', 'Search your store address')}
        placeholder={t('signupPage.enterLocation', 'Enter a location')}
        value={street}
        inputRef={setStreetInputEl}
        onChange={(e) => update({ street: e.target.value })}
        inputProps={{ 'data-testid': 'presignup-store-street' }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" color="action" />
            </InputAdornment>
          ),
        }}
        sx={{ bgcolor: 'background.paper' }}
      />

      <Button
        variant="outlined"
        fullWidth
        disabled={locationLoading}
        startIcon={
          locationLoading ? (
            <CircularProgress size={16} />
          ) : (
            <MyLocationIcon />
          )
        }
        onClick={() => void handleUseCurrentLocation()}
        sx={{ height: 44, borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
      >
        {t('signupPage.useCurrentLocation', 'Use current location')}
      </Button>

      {!manualMode ? (
        <Box>
          <Button
            onClick={() => setManualMode(true)}
            data-testid="presignup-address-manual"
            sx={{ textTransform: 'none', fontWeight: 600, px: 0 }}
          >
            {t('signupPage.enterAddressManually', 'Enter address manually')}
          </Button>
        </Box>
      ) : (
        <Stack spacing={1.5}>
          <Autocomplete
            freeSolo
            options={addressStates.map((s) => s.name)}
            value={region}
            onInputChange={(_, next) => update({ region: next })}
            renderInput={(params) => (
              <TextField
                {...params}
                fullWidth
                required
                label={t('addresses.state', 'Region / Province')}
                inputProps={{
                  ...params.inputProps,
                  'data-testid': 'presignup-store-region',
                }}
                sx={{ bgcolor: 'background.paper' }}
              />
            )}
          />
          <Autocomplete
            freeSolo
            options={addressCities.map((c) => c.name)}
            value={city}
            onInputChange={(_, next) => update({ city: next })}
            renderInput={(params) => (
              <TextField
                {...params}
                fullWidth
                required
                label={t('addresses.city', 'City')}
                inputProps={{
                  ...params.inputProps,
                  'data-testid': 'presignup-store-city',
                }}
                sx={{ bgcolor: 'background.paper' }}
              />
            )}
          />
          {!hidePostal && (
            <TextField
              fullWidth
              required={postalCodeRequired}
              label={
                postalCodeRequired
                  ? t('addresses.addressDialog.postalCode', 'Postal Code')
                  : t(
                      'addresses.addressDialog.postalCodeOptional',
                      'Postal code (optional)'
                    )
              }
              value={postalCode}
              onChange={(e) => update({ postal_code: e.target.value })}
              inputProps={{ 'data-testid': 'presignup-store-postal' }}
              sx={{ bgcolor: 'background.paper' }}
            />
          )}
        </Stack>
      )}

      {postalCodeRequired && (
        <Typography variant="caption" color="text.secondary">
          {t(
            'presignup.postalRequiredNote',
            'Postal code is required in this country.'
          )}
        </Typography>
      )}
    </Stack>
  );
};

export default PreSignupAddressStep;
