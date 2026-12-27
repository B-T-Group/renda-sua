import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { SignupTextField } from '../SignupTextField';
import { useTheme } from '../../../contexts/ThemeContext';
import { isAfricanMarketCountry } from '../../../constants/marketCountries';
import { useAddressFromCurrentLocation } from '../../../hooks/useAddressFromCurrentLocation';
import type { GeocodeApiResult } from '../../../types/googleMapsApi';
import { alignGeocodeToCscFields } from '../../../utils/addressRegionMatch';
import { getCountryStateCity } from '../../../utils/countryStateCityLoader';
import { AddressAutocompleteInput } from '../../forms/AddressAutocompleteInput';
import type { DeliveryAddressFormValue } from '../../forms/DeliveryAddressForm';
import {
  SearchablePickerModal,
  type PickerRow,
} from '../../forms/SearchablePickerModal';
import { useKeyboardFieldNavigation } from '../../../hooks/useKeyboardFieldNavigation';

export interface StoreLocationStepProps {
  value: DeliveryAddressFormValue;
  onChange: (next: DeliveryAddressFormValue) => void;
  disabled?: boolean;
  postalCodeRequired?: boolean;
}

type PickerKind = 'state' | 'city' | null;

export function StoreLocationStep({
  value,
  onChange,
  disabled = false,
  postalCodeRequired = false,
}: StoreLocationStepProps) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const { detect, status: locStatus } = useAddressFromCurrentLocation();
  const [manualMode, setManualMode] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [csc, setCsc] = useState<typeof import('country-state-city') | null>(null);
  const [picker, setPicker] = useState<PickerKind>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!manualMode || csc) return;
    void getCountryStateCity().then(setCsc);
  }, [manualMode, csc]);

  const hidePostal = isAfricanMarketCountry(value.country);
  const hasFilledAddress = Boolean(
    value.address_line_1.trim() && value.city.trim() && value.state.trim()
  );

  const keyboard = useKeyboardFieldNavigation([
    { name: 'address' },
    { name: 'postalCode', available: manualMode && !hidePostal },
    { name: 'requiredPostalCode', available: postalCodeRequired && hasFilledAddress && !value.postal_code.trim() && !manualMode },
  ]);

  const stateRows = useMemo((): PickerRow[] => {
    if (!csc || !value.country) return [];
    return csc.State.getStatesOfCountry(value.country).map((s) => ({
      id: s.isoCode,
      title: s.name,
    }));
  }, [csc, value.country]);

  const cityRows = useMemo((): PickerRow[] => {
    if (!csc || !value.country || !value.state) return [];
    const stateList = csc.State.getStatesOfCountry(value.country);
    const sc =
      stateList.find((s) => s.name === value.state)?.isoCode ||
      stateList.find((s) => s.isoCode.toLowerCase() === value.state.toLowerCase())?.isoCode;
    if (!sc) return [];
    return csc.City.getCitiesOfState(value.country, sc).map((city, idx) => ({
      id: `${city.name}|${city.latitude ?? idx}|${city.longitude ?? idx}`,
      title: city.name,
    }));
  }, [csc, value.country, value.state]);

  const patch = useCallback(
    (partial: Partial<DeliveryAddressFormValue>) => {
      const clearsCoords =
        'address_line_1' in partial || 'state' in partial || 'city' in partial;
      onChange({
        ...valueRef.current,
        ...partial,
        ...(clearsCoords ? { latitude: undefined, longitude: undefined } : {}),
      });
    },
    [onChange]
  );

  const onAutocompletePlace = useCallback(
    async (result: GeocodeApiResult) => {
      setLocationError(null);
      const aligned = await alignGeocodeToCscFields(result);
      const prev = valueRef.current;
      onChange({
        ...prev,
        address_line_1:
          result.address_line_1 || result.formatted_address || prev.address_line_1,
        country: prev.country || aligned.country,
        state: aligned.state || prev.state,
        city: aligned.city || prev.city,
        postal_code: result.postal_code || prev.postal_code,
      });
      setManualMode(false);
    },
    [onChange]
  );

  const handleUseCurrentLocation = useCallback(async () => {
    setLocationError(null);
    const res = await detect();
    if (res.status === 'success' && res.value) {
      const prev = valueRef.current;
      onChange({
        ...prev,
        address_line_1: res.value.address_line_1,
        city: res.value.city,
        state: res.value.state,
        postal_code: res.value.postal_code || prev.postal_code,
        country: prev.country || res.value.country,
        latitude: res.value.latitude,
        longitude: res.value.longitude,
      });
      setManualMode(false);
      return;
    }
    setLocationError(
      res.status === 'denied'
        ? t(
            'addresses.locationDenied',
            'Location permission is required to fill your address from GPS.'
          )
        : t(
            'addresses.locationFailed',
            'Could not read your location. Try again or enter the address manually.'
          )
    );
  }, [detect, onChange, t]);


  return (
    <View style={styles.wrap}>
      <AddressAutocompleteInput
        keyboardNavigation={keyboard('address')}
        label={t('auth.signupFlow.searchStoreAddress', 'Search your store address')}
        value={value.address_line_1}
        country={value.country}
        disabled={disabled}
        onChangeText={(v) => patch({ address_line_1: v })}
        onSelectPlace={onAutocompletePlace}
        appearance="signup"
      />

      <Button
        mode="outlined"
        icon="crosshairs-gps"
        onPress={() => void handleUseCurrentLocation()}
        loading={locStatus === 'detecting'}
        disabled={disabled || locStatus === 'detecting'}
        style={styles.locBtn}
      >
        {t('addresses.capture.autoDetectBtn', 'Use my current location')}
      </Button>

      {locationError ? (
        <Text variant="bodySmall" style={{ color: colors.error.main }}>
          {locationError}
        </Text>
      ) : null}

      {hasFilledAddress && !manualMode ? (
        <View
          style={[
            styles.summaryCard,
            {
              borderRadius: borderRadius.md,
              borderColor: colors.divider,
              backgroundColor: colors.surface,
            },
          ]}
        >
          <View style={styles.summaryText}>
            <Text
              variant="bodyMedium"
              style={{ color: colors.text.primary, fontWeight: '600' }}
              numberOfLines={2}
            >
              {value.address_line_1}
            </Text>
            <Text
              variant="bodySmall"
              style={{ color: colors.text.secondary, marginTop: 2 }}
              numberOfLines={2}
            >
              {[value.city, value.state, value.postal_code].filter(Boolean).join(', ')}
            </Text>
          </View>
          <Button
            mode="text"
            compact
            onPress={() => setManualMode(true)}
            disabled={disabled}
          >
            {t('addresses.capture.editBtn', 'Edit')}
          </Button>
        </View>
      ) : null}

      {!manualMode && !hasFilledAddress ? (
        <Pressable
          onPress={() => setManualMode(true)}
          disabled={disabled}
          accessibilityRole="button"
          style={styles.manualLink}
        >
          <Text
            variant="bodyMedium"
            style={{ color: colors.primary.main, fontWeight: '600' }}
          >
            {t('addresses.capture.enterManuallyLink', 'Enter address manually')}
          </Text>
        </Pressable>
      ) : null}

      {manualMode ? (
        <View style={styles.manualFields}>
          {!csc ? (
            <ActivityIndicator size="small" color={colors.primary.main} />
          ) : (
            <View style={styles.twoCol}>
              <Button
                mode="outlined"
                onPress={() => setPicker('state')}
                disabled={disabled || !value.country}
                style={styles.colBtn}
                contentStyle={styles.colBtnContent}
              >
                {value.state || t('addresses.state', 'State / region')}
              </Button>
              <Button
                mode="outlined"
                onPress={() => setPicker('city')}
                disabled={disabled || !value.country || !value.state}
                style={styles.colBtn}
                contentStyle={styles.colBtnContent}
              >
                {value.city || t('addresses.city', 'City')}
              </Button>
            </View>
          )}

          {!hidePostal ? (
            <SignupTextField
              {...keyboard('postalCode')}
              label={
                postalCodeRequired
                  ? t('addresses.postalCode', 'Postal code')
                  : t('addresses.postalCodeOptional', 'Postal code (optional)')
              }
              value={value.postal_code}
              onChangeText={(v) => patch({ postal_code: v })}
              disabled={disabled}
              autoCapitalize="characters"
              autoComplete="postal-code"
            />
          ) : null}
        </View>
      ) : null}

      {postalCodeRequired && hasFilledAddress && !value.postal_code.trim() && !manualMode ? (
        <SignupTextField
          {...keyboard('requiredPostalCode')}
          label={t('addresses.postalCode', 'Postal code')}
          value={value.postal_code}
          onChangeText={(v) => patch({ postal_code: v })}
          disabled={disabled}
          autoCapitalize="characters"
          autoComplete="postal-code"
        />
      ) : null}

      <SearchablePickerModal
        visible={picker !== null}
        title={
          picker === 'state'
            ? t('addresses.pickState', 'Select state / region')
            : t('addresses.pickCity', 'Select city')
        }
        rows={picker === 'state' ? stateRows : cityRows}
        searchPlaceholder={t('addresses.pickerSearch', 'Search…')}
        onDismiss={() => setPicker(null)}
        onSelect={(row) => {
          if (picker === 'state') {
            patch({ state: row.title, city: '' });
          } else if (picker === 'city') {
            patch({ city: row.title });
          }
          setPicker(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 10 },
  locBtn: { alignSelf: 'stretch' },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 8,
  },
  summaryText: { flex: 1, minWidth: 0 },
  manualLink: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  manualFields: { gap: 10 },
  twoCol: { flexDirection: 'row', gap: 8 },
  colBtn: { flex: 1, minWidth: 0 },
  colBtnContent: { justifyContent: 'flex-start' },
});
