import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput as NativeTextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Text, TextInput } from 'react-native-paper';
import { SignupTextField } from '../signup/SignupTextField';
import type { KeyboardFieldProps } from '../../hooks/useKeyboardFieldNavigation';
import { useTheme } from '../../contexts/ThemeContext';
import {
  fetchPlaceDetails,
  fetchPlacePredictions,
} from '../../services/googleMapsApi';
import type { GeocodeApiResult, PlacePrediction } from '../../types/googleMapsApi';
import {
  addressSearchPaused,
  isAddressRateLimited,
} from '../../services/addressRateLimit';

const MIN_QUERY_LENGTH = 3;
const DEBOUNCE_MS = 350;

export interface AddressAutocompleteInputProps {
  label: string;
  value: string;
  /** ISO2 code used to bias/restrict Google predictions. */
  country?: string;
  disabled?: boolean;
  onChangeText: (text: string) => void;
  /** Fired when the user picks a prediction and details resolve. */
  onSelectPlace: (result: GeocodeApiResult) => void;
  theme?: object;
  /**
   * 'signup' renders the field with the signup form style (label above, matching
   * the phone input). Defaults to the outlined Paper input used elsewhere.
   */
  appearance?: 'default' | 'signup' | 'presignup';
  /** Use public endpoints and search only after the user types. */
  anonymous?: boolean;
  /** Closes suggestions and discards a pending selection when changed. */
  resetSignal?: number;
  onSelectionStart?: () => void;
  /** Optional keyboard chaining props from useKeyboardFieldNavigation. */
  keyboardNavigation?: KeyboardFieldProps;
}

/**
 * Address line input backed by Google Places autocomplete (via the Nest proxy),
 * restricted to `country`. Selecting a prediction resolves place details so the
 * caller can autofill the rest of the address.
 */
export function AddressAutocompleteInput({
  label,
  value,
  country,
  disabled = false,
  onChangeText,
  onSelectPlace,
  theme,
  appearance = 'default',
  keyboardNavigation,
  anonymous = false,
  resetSignal = 0,
  onSelectionStart,
}: AddressAutocompleteInputProps) {
  const { t, i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const [rateLimited, setRateLimited] = useState(false);
  const { colors, borderRadius } = useTheme();
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [resolving, setResolving] = useState(false);
  // Suppress the next predictions fetch right after a selection.
  const skipNextRef = useRef(false);
  const typedRef = useRef(false);
  const selectionRef = useRef(0);
  const [typedInput, setTypedInput] = useState(0);

  useEffect(() => {
    if (!anonymous) return;
    selectionRef.current += 1;
    typedRef.current = false;
    setPredictions([]);
    setOpen(false);
    setLoading(false);
    setResolving(false);
  }, [resetSignal, anonymous]);

  useEffect(() => {
    if (disabled) return;
    if (anonymous) {
      if (!typedRef.current) {
        setPredictions([]);
        setOpen(false);
        setLoading(false);
        return;
      }
    } else if (skipNextRef.current) {
      skipNextRef.current = false;
      return;
    }
    const query = value.trim();
    if (query.length < MIN_QUERY_LENGTH) {
      setPredictions([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    if (addressSearchPaused()) {
      setPredictions([]);
      setOpen(false);
      setLoading(false);
      setRateLimited(true);
      return;
    }
    setRateLimited(false);
    let active = true;
    setLoading(true);
    const handle = setTimeout(() => {
      void (anonymous
        ? fetchPlacePredictions(query.slice(0, 255), country, true)
        : fetchPlacePredictions(query, country))
        .then((rows) => {
          if (!active) return;
          setPredictions(rows);
          setOpen(rows.length > 0);
        })
        .catch((error: unknown) => {
          if (active) {
            setPredictions([]);
            if (isAddressRateLimited(error)) {
              setOpen(false);
              setRateLimited(true);
            }
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [value, country, disabled, anonymous, typedInput]);

  useEffect(() => {
    if (!anonymous) return;
    return () => {
      selectionRef.current += 1;
    };
  }, [anonymous, country]);

  const handleChangeText = (text: string) => {
    if (anonymous) {
      typedRef.current = true;
      selectionRef.current += 1;
      setResolving(false);
      setTypedInput((n) => n + 1);
    }
    onChangeText(text);
  };

  const handleSelect = useCallback(
    async (prediction: PlacePrediction) => {
      skipNextRef.current = true;
      setOpen(false);
      setPredictions([]);
      setResolving(true);
      const selection = ++selectionRef.current;
      onSelectionStart?.();
      if (anonymous) {
        typedRef.current = false;
        // Cancel any debounced search still waiting for the previous keystrokes.
        setTypedInput((n) => n + 1);
      }
      const isCurrent = () => !anonymous || selection === selectionRef.current;
      try {
        const details = anonymous
          ? await fetchPlaceDetails(prediction.place_id, true)
          : await fetchPlaceDetails(prediction.place_id);
        if (!isCurrent()) return;
        if (details) {
          onSelectPlace(details);
        } else {
          onChangeText(prediction.description);
        }
      } catch (error: unknown) {
        if (isCurrent()) {
          onChangeText(prediction.description);
          if (isAddressRateLimited(error)) setRateLimited(true);
        }
      } finally {
        if (isCurrent()) setResolving(false);
      }
    },
    [onChangeText, onSelectPlace, anonymous, onSelectionStart]
  );

  const keyboardProps = keyboardNavigation
    ? {
        ...keyboardNavigation,
        onSubmitEditing: () => {
          setOpen(false);
          keyboardNavigation.onSubmitEditing?.();
        },
      }
    : undefined;

  const busy = loading || resolving;
  return (
    <View style={styles.wrap}>
      {appearance === 'presignup' ? (
        <View
          style={[
            styles.presignupInput,
            { backgroundColor: colors.surface, borderColor: colors.divider },
          ]}
        >
          <NativeTextInput
            {...keyboardProps}
            value={value}
            onChangeText={handleChangeText}
            editable={!disabled}
            placeholder={label}
            accessibilityLabel={label}
            placeholderTextColor={colors.text.secondary}
            autoCorrect={false}
            maxLength={255}
            testID="presignup-store-street"
            style={{ flex: 1, fontSize: 16, color: colors.text.primary, padding: 0 }}
          />
          {busy ? <ActivityIndicator size={18} color={colors.primary.main} /> : null}
        </View>
      ) : appearance === 'signup' ? (
        <SignupTextField
          {...keyboardProps}
          label={label}
          value={value}
          onChangeText={handleChangeText}
          disabled={disabled}
          autoCorrect={false}
          right={
            busy ? <ActivityIndicator size={18} color={colors.primary.main} /> : undefined
          }
        />
      ) : (
        <TextInput
          {...keyboardProps}
          mode="outlined"
          label={label}
          value={value}
          onChangeText={handleChangeText}
          disabled={disabled}
          theme={theme}
          autoCorrect={false}
          right={
            busy ? (
              <TextInput.Icon icon={() => <ActivityIndicator size={18} color={colors.primary.main} />} />
            ) : undefined
          }
        />
      )}
      {open && predictions.length > 0 ? (
        <View
          style={[
            styles.dropdown,
            { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.sm },
          ]}
        >
          {predictions.map((p, idx) => (
            <Pressable
              key={p.place_id}
              onPress={() => void handleSelect(p)}
              style={({ pressed }) => [
                styles.row,
                {
                  borderBottomColor: colors.divider,
                  borderBottomWidth: idx === predictions.length - 1 ? 0 : StyleSheet.hairlineWidth,
                  backgroundColor: pressed ? colors.pageBackground : 'transparent',
                },
              ]}
            >
              <MaterialCommunityIcons name="map-marker-outline" size={18} color={colors.text.secondary} />
              <Text variant="bodyMedium" style={[styles.rowText, { color: colors.text.primary }]} numberOfLines={2}>
                {p.description}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {rateLimited ? (
        <Text
          variant="bodySmall"
          accessibilityLiveRegion="polite"
          style={{ color: colors.text.secondary, marginTop: 4 }}
        >
          {isFr
            ? 'Les suggestions d’adresse sont temporairement indisponibles. Vous pouvez saisir votre adresse manuellement.'
            : 'Address suggestions are temporarily unavailable. You can enter your address manually.'}
        </Text>
      ) : null}
      {open && !loading && predictions.length === 0 && value.trim().length >= MIN_QUERY_LENGTH ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 4 }}>
          {t('addresses.autocompleteEmpty', 'No address suggestions found.')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  presignupInput: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  wrap: { width: '100%' },
  dropdown: {
    borderWidth: 1,
    marginTop: 4,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  rowText: { flex: 1, minWidth: 0 },
});
