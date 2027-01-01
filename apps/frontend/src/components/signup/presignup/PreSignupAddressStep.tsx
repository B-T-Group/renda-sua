import {
  MyLocation as MyLocationIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCountryStateCity } from '../../../hooks/useCountryStateCity';
import { useCurrentLocation } from '../../../hooks/useCurrentLocation';
import { getCountryStateCity } from '../../../utils/countryStateCityLoader';
import {
  findCountryCodeFromGeocodeName,
  findMatchedCityName,
  findMatchedStateNameForCountry,
} from '../../../utils/locationAddressMatch';
import {
  fetchSignupPlace,
  fetchSignupPredictions,
  getSignupPostalCountries,
  hideSignupPostalCode,
  type SignupPlaceAddress,
  type SignupPlacePrediction,
  type SignupPostalCountry,
} from './presignupAddressApi';
import type { PresignupStoreLocation } from './presignupStorage';
import {
  addressSearchPaused,
  isAddressRateLimited,
} from '../../../utils/addressRateLimit';

interface Props {
  country: string;
  value: PresignupStoreLocation | null | undefined;
  onChange: (next: PresignupStoreLocation) => void;
  error?: string | null;
}

export const PreSignupAddressStep: React.FC<Props> = ({
  country,
  value,
  onChange,
  error,
}) => {
  const { t, i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const { module: countryStateCity } = useCountryStateCity();
  const { getCurrentLocation } = useCurrentLocation();
  const [manualMode, setManualMode] = useState(
    Boolean(value?.street && value?.city && value?.region)
  );
  const [banner, setBanner] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [predictions, setPredictions] = useState<SignupPlacePrediction[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [countries, setCountries] = useState<SignupPostalCountry[]>([]);
  const revision = useRef(0);
  const [rateLimited, setRateLimited] = useState(false);

  const street = value?.street || '';
  const city = value?.city || '';
  const region = value?.region || '';
  const postalCode = value?.postal_code || '';
  const hidePostal = hideSignupPostalCode(country, countries);

  useEffect(() => {
    let active = true;
    void getSignupPostalCountries()
      .then((list) => {
        if (active) setCountries(list);
      })
      .catch(() => {
        // The bundled country list remains the fallback.
        return undefined;
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      revision.current += 1;
    };
  }, [country]);

  useEffect(() => {
    const query = search.trim();
    if (query.length < 3) {
      setPredictions([]);
      setSearching(false);
      return;
    }
    if (addressSearchPaused()) {
      setPredictions([]);
      setSearching(false);
      setRateLimited(true);
      return;
    }
    setRateLimited(false);
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      void fetchSignupPredictions(query, country, controller.signal)
        .then((rows) => {
          if (!controller.signal.aborted) setPredictions(rows);
        })
        .catch((err: unknown) => {
          if (isAddressRateLimited(err)) {
            setRateLimited(true);
            setManualMode(true);
            setPredictions([]);
          } else if (!controller.signal.aborted) {
            setPredictions([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, country]);

  const cancelLookup = () => {
    revision.current += 1;
    setSearch('');
    setPredictions([]);
    setSearching(false);
    setResolving(false);
  };

  const editField = (
    field: 'street' | 'region' | 'city' | 'postal_code',
    next: string,
    reason?: string
  ) => {
    if (reason === 'reset' || next === (value?.[field] || '')) return;
    cancelLookup();
    setBanner(null);
    onChange({
      street,
      city,
      region,
      postal_code: postalCode,
      latitude: value?.latitude,
      longitude: value?.longitude,
      [field]: next,
      ...(field === 'postal_code'
        ? {}
        : { latitude: undefined, longitude: undefined }),
    });
    if (field === 'street') setSearch(next);
  };

  const addressStates = useMemo(
    () =>
      countryStateCity && country
        ? countryStateCity.State.getStatesOfCountry(country)
        : [],
    [countryStateCity, country]
  );
  const selectedStateCode = useMemo(
    () => addressStates.find((s) => s.name === region)?.isoCode ?? '',
    [addressStates, region]
  );
  const addressCities = useMemo(() => {
    if (!countryStateCity || !country || !selectedStateCode) return [];
    return countryStateCity.City.getCitiesOfState(country, selectedStateCode);
  }, [countryStateCity, country, selectedStateCode]);

  const failed = isFr
    ? 'Impossible de trouver cette adresse. Réessayez ou saisissez votre adresse manuellement.'
    : 'Could not find this address. Try again or enter your address manually.';

  const applyAddress = async (result: SignupPlaceAddress, current: number) => {
    const selected = (country || '').toUpperCase();
    let detected = (result.country_code || '').toUpperCase();
    if (!detected && result.country) {
      detected = await findCountryCodeFromGeocodeName(result.country).catch(
        () => ''
      );
    }
    if (current !== revision.current) return;
    if (selected && detected && selected !== detected) {
      setBanner(
        isFr
          ? 'Cette position se trouve dans un autre pays. Saisissez l’adresse de votre boutique ou revenez en arrière pour changer de pays.'
          : 'This location is in another country. Enter your store address or go back to change the country.'
      );
      setManualMode(true);
      return;
    }
    let stateName = result.state || '';
    let cityName = result.city || '';
    try {
      if (selected) {
        stateName =
          (await findMatchedStateNameForCountry(selected, stateName)) ||
          stateName;
        const csc = await getCountryStateCity();
        const stateObj = csc.State.getStatesOfCountry(selected).find(
          (s) => s.name === stateName
        );
        if (stateObj) {
          cityName =
            (await findMatchedCityName(selected, stateObj.isoCode, cityName)) ||
            cityName;
        }
      }
    } catch {
      // Keep the geocoded address; every field remains editable.
    }
    if (current !== revision.current) return;
    onChange({
      street: (
        result.address_line_1 ||
        result.formatted_address ||
        street
      ).slice(0, 255),
      city: cityName.slice(0, 120),
      region: stateName.slice(0, 120),
      postal_code: (result.postal_code || '').slice(0, 32),
      latitude:
        typeof result.latitude === 'number' ? result.latitude : undefined,
      longitude:
        typeof result.longitude === 'number' ? result.longitude : undefined,
    });
    setManualMode(true);
    setBanner(null);
  };

  const runLookup = async (
    lookup: () => Promise<SignupPlaceAddress | null>
  ) => {
    cancelLookup();
    const current = revision.current;
    setResolving(true);
    setBanner(null);
    try {
      const result = await lookup();
      if (current !== revision.current) return;
      if (!result) throw new Error('No address');
      await applyAddress(result, current);
    } catch (err: unknown) {
      if (current !== revision.current) return;
      const message = err instanceof Error ? err.message : '';
      const denied = /denied|not supported|permission/i.test(message);
      if (isAddressRateLimited(err)) {
        setRateLimited(true);
        setManualMode(true);
        return;
      }
      setBanner(
        denied
          ? isFr
            ? 'L’accès à votre position est désactivé. Vous pouvez saisir votre adresse manuellement.'
            : 'Location access is off. You can enter your address manually.'
          : failed
      );
      setManualMode(true);
    } finally {
      if (current === revision.current) setResolving(false);
    }
  };

  return (
    <Stack spacing={2}>
      {error && (
        <Alert severity="error" sx={{ borderRadius: 2 }}>
          {error}
        </Alert>
      )}
      {banner && (
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          {banner}
        </Alert>
      )}
      {rateLimited && (
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          {isFr
            ? 'Les suggestions d’adresse sont temporairement indisponibles. Vous pouvez saisir votre adresse manuellement.'
            : 'Address suggestions are temporarily unavailable. You can enter your address manually.'}
        </Alert>
      )}

      <Box>
        <TextField
          fullWidth
          label={t(
            'signupPage.searchStoreAddress',
            'Search your store address'
          )}
          placeholder={t('signupPage.enterLocation', 'Enter a location')}
          value={street}
          onChange={(e) => editField('street', e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPredictions([]);
          }}
          inputProps={{
            'data-testid': 'presignup-store-street',
            autoComplete: 'off',
            maxLength: 255,
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" color="action" />
              </InputAdornment>
            ),
            endAdornment: searching ? (
              <InputAdornment position="end">
                <CircularProgress size={18} />
              </InputAdornment>
            ) : undefined,
          }}
          sx={{ bgcolor: 'background.paper' }}
        />
        {predictions.length > 0 && (
          <Box
            component="ul"
            aria-label={isFr ? 'Adresses suggérées' : 'Suggested addresses'}
            sx={{
              listStyle: 'none',
              m: 0,
              mt: 0.5,
              p: 0,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              bgcolor: 'background.paper',
            }}
          >
            {predictions.map((prediction) => (
              <Box component="li" key={prediction.place_id}>
                <ButtonBase
                  onClick={() =>
                    void runLookup(() => fetchSignupPlace(prediction.place_id))
                  }
                  sx={{
                    width: '100%',
                    justifyContent: 'flex-start',
                    textAlign: 'left',
                    px: 1.5,
                    py: 1.25,
                  }}
                >
                  <Typography variant="body2">
                    {prediction.description}
                  </Typography>
                </ButtonBase>
              </Box>
            ))}
          </Box>
        )}
      </Box>

      <Button
        variant="outlined"
        fullWidth
        disabled={resolving}
        startIcon={
          resolving ? <CircularProgress size={16} /> : <MyLocationIcon />
        }
        onClick={() =>
          void runLookup(async () => {
            const res = await getCurrentLocation(true);
            if (
              !res ||
              (!res.street && !res.address && !res.city && !res.state)
            )
              return null;
            return {
              formatted_address: res.address || '',
              address_line_1: res.street || res.address || '',
              city: res.city || '',
              state: res.state || '',
              postal_code: res.postalCode || '',
              country: res.country || '',
              country_code: res.countryCode,
              latitude: res.latitude,
              longitude: res.longitude,
            };
          })
        }
        sx={{
          height: 44,
          borderRadius: 2,
          textTransform: 'none',
          fontWeight: 600,
        }}
      >
        {isFr ? 'Utiliser ma position actuelle' : 'Use my current location'}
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
            onInputChange={(_, next, reason) =>
              editField('region', next, reason)
            }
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
            onInputChange={(_, next, reason) => editField('city', next, reason)}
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
              label={
                isFr ? 'Code postal (facultatif)' : 'Postal code (optional)'
              }
              value={postalCode}
              onChange={(e) => editField('postal_code', e.target.value)}
              inputProps={{ 'data-testid': 'presignup-store-postal' }}
              sx={{ bgcolor: 'background.paper' }}
            />
          )}
        </Stack>
      )}
    </Stack>
  );
};

export default PreSignupAddressStep;
