import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { isoToFlagEmoji } from '../../utils/countryFlagEmoji';
import {
  identifierCountry,
  identifierDialCode,
  identifierError,
  type IdentifierEntry,
  type IdentifierMethod,
} from '../../utils/identifierEntry';

export function IdentifierEntryField({
  entry,
  disabled,
  onChange,
  onSubmit,
}: {
  entry: IdentifierEntry;
  disabled?: boolean;
  onChange: () => void;
  onSubmit: () => void;
}) {
  const { i18n } = useTranslation();
  const fr = !!i18n?.language?.toLowerCase().startsWith('fr');
  const { colors } = useTheme();
  const isPhone = entry.method === 'phone';
  const country = identifierCountry(entry.country);
  const dial = identifierDialCode(country);
  const error = entry.showError
    ? identifierError(entry.method, entry.value, country, fr)
    : null;
  const label = isPhone
    ? fr
      ? 'Numéro de téléphone'
      : 'Phone number'
    : fr
    ? 'Adresse e-mail'
    : 'Email address';
  const methods: { value: IdentifierMethod; label: string }[] = [
    { value: 'email', label: 'Email' },
    { value: 'phone', label: fr ? 'Téléphone' : 'Phone' },
  ];

  const input = (
    <TextInput
      key={entry.method}
      value={entry.displayValue}
      onChangeText={(v) => {
        entry.change(v);
        onChange();
      }}
      onBlur={entry.blur}
      onSubmitEditing={() => {
        entry.markSubmitted();
        if (entry.isValid && !disabled) onSubmit();
      }}
      editable={!disabled}
      autoFocus
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType={isPhone ? 'number-pad' : 'email-address'}
      textContentType={isPhone ? 'telephoneNumber' : 'emailAddress'}
      autoComplete={isPhone ? 'tel-national' : 'email'}
      accessibilityLabel={
        isPhone
          ? fr
            ? 'Numéro de téléphone, indicatif +' + dial
            : 'Phone number, country code +' + dial
          : label
      }
      placeholder={
        isPhone
          ? country === 'CM'
            ? '6 98 70 00 00'
            : fr
            ? 'Numéro de téléphone'
            : 'Phone number'
          : fr
          ? 'vous@exemple.com'
          : 'you@example.com'
      }
      placeholderTextColor={colors.text.secondary}
      testID="presignup-manual-identifier"
      style={
        isPhone
          ? [styles.phoneInput, { color: colors.text.primary }]
          : [
              styles.input,
              {
                backgroundColor: colors.surface,
                borderColor: error ? colors.error.main : colors.divider,
                color: colors.text.primary,
              },
            ]
      }
    />
  );

  return (
    <View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={fr ? 'Recevoir le code par' : 'Receive the code by'}
        style={[
          styles.segments,
          { backgroundColor: colors.surfaceInput, borderColor: colors.divider },
        ]}
      >
        {methods.map((m) => {
          const selected = entry.method === m.value;
          return (
            <Pressable
              key={m.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: !!disabled }}
              disabled={disabled}
              onPress={() => {
                if (!selected) {
                  entry.choose(m.value);
                  onChange();
                }
              }}
              testID={'presignup-method-' + m.value}
              style={[
                styles.segment,
                selected && { backgroundColor: '#0A4FB5' },
              ]}
            >
              <Text
                style={{
                  fontWeight: '600',
                  color: selected ? '#FFFFFF' : colors.text.primary,
                }}
              >
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, { color: colors.text.primary }]}>
        {label}
      </Text>
      {isPhone ? (
        <View
          style={[
            styles.phoneRow,
            {
              backgroundColor: colors.surface,
              borderColor: error ? colors.error.main : colors.divider,
            },
          ]}
        >
          <View
            accessible
            accessibilityLabel={
              (fr ? 'Indicatif ' : 'Country code ') + '+' + dial
            }
            testID="presignup-phone-prefix"
            style={[styles.prefix, { borderRightColor: colors.divider }]}
          >
            <Text style={{ fontSize: 20 }}>{isoToFlagEmoji(country)}</Text>
            <Text
              style={{
                fontSize: 16,
                fontWeight: '600',
                color: colors.text.primary,
              }}
            >
              +{dial}
            </Text>
          </View>
          {input}
        </View>
      ) : (
        input
      )}
      {error ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: colors.error.main }]}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  segments: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
    marginBottom: 16,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    minHeight: 52,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 52,
    overflow: 'hidden',
  },
  prefix: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRightWidth: 1,
  },
  phoneInput: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
  },
  error: { marginTop: 6, fontSize: 13, lineHeight: 18, fontWeight: '600' },
});
